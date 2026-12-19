package com.alekweather.app

import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.json.JSONObject

/**
 * Self-update from GitHub Releases, shared by the in-app Update button ([MainActivity.Updater])
 * and automatic updates ([UpdateWorker]).
 *
 * Automatic updates download in the background and install through a [PackageInstaller] session.
 * On Android 12+ an app updating itself may skip the confirmation screen, so the install happens
 * silently, but only while the app isn't on screen (installing kills the process). When Android
 * still wants a confirmation (older versions, installs not allowed yet), it becomes a notification.
 */
object AppUpdater {
    /** GitHub Releases API for the latest release. */
    private const val LATEST_RELEASE_URL =
        "https://api.github.com/repos/aleksandarangelov06/Alek-Weather/releases/latest"

    /** Every release APK is served from under here; nothing else is installed. */
    const val RELEASE_DOWNLOAD_PREFIX =
        "https://github.com/aleksandarangelov06/Alek-Weather/releases/download/"

    private const val PREFS = "app-updates"
    private const val KEY_AUTO = "auto"
    private const val KEY_LAST_CHECK = "lastCheck"
    /** Version of the verified APK sitting in [autoApk]. */
    private const val KEY_DOWNLOADED = "downloaded"
    /** Version handed to the installer by an automatic update, for the "updated" notification. */
    private const val KEY_INSTALLING = "installing"
    /** Version the installer rejected; automatic updates leave it alone (the button still works). */
    private const val KEY_FAILED = "failed"
    private const val KEY_PROMPTED = "prompted"
    private const val KEY_PROMPTED_AT = "promptedAt"

    const val CHECK_EVERY_HOURS = 6L
    /** After asking to confirm a version, wait this long before asking again. */
    private const val REPROMPT_MS = 24 * 60 * 60 * 1000L

    const val CHANNEL_ID = "updates"
    private const val NOTIFY_TAG = "app-update"

    /** True between MainActivity's onStart and onStop: never install over the open app. */
    @Volatile var foreground = false

    /** Background thread for installs started from the main thread. */
    private val io = Executors.newSingleThreadExecutor()

    data class Release(val version: String, val apkUrl: String?)

    private fun prefs(context: Context): SharedPreferences =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** Always off in the Play build, which Play keeps up to date. */
    fun autoEnabled(context: Context): Boolean =
        BuildConfig.SELF_UPDATE && prefs(context).getBoolean(KEY_AUTO, true)

    fun setAutoEnabled(context: Context, on: Boolean) {
        prefs(context).edit().putBoolean(KEY_AUTO, on).apply()
        if (on) UpdateWorker.schedule(context) else UpdateWorker.cancel(context)
    }

    /** Whether Android lets this app update itself without a confirmation screen. */
    fun canInstallSilently(): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S

    fun lastCheck(context: Context): Long = prefs(context).getLong(KEY_LAST_CHECK, 0L)

    /** Installed versionName, e.g. "2.4"; "" if it can't be read. */
    fun installedVersion(context: Context): String = try {
        context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: ""
    } catch (e: PackageManager.NameNotFoundException) {
        ""
    }

    /** The latest release: its tag without the "v", and its APK if it's one of ours. */
    fun fetchLatest(): Release {
        val release = JSONObject(httpGet(LATEST_RELEASE_URL))
        val version = release.optString("tag_name").removePrefix("v").trim()
        val apkUrl = apkAssetUrl(release)?.takeIf { it.startsWith(RELEASE_DOWNLOAD_PREFIX) }
        return Release(version, apkUrl)
    }

    /** Dotted numeric compare ("0.10" > "0.9"), tolerant of unequal segment counts. */
    fun isNewer(latest: String, current: String): Boolean {
        if (latest.isEmpty()) return false
        if (current.isEmpty()) return true
        val a = latest.split(".")
        val b = current.split(".")
        for (i in 0 until maxOf(a.size, b.size)) {
            val x = a.getOrNull(i)?.toIntOrNull() ?: 0
            val y = b.getOrNull(i)?.toIntOrNull() ?: 0
            if (x != y) return x > y
        }
        return false
    }

    /** Streams [url] into [out], reporting whole-percent progress when the size is known. */
    fun download(url: String, out: File, onProgress: ((Int) -> Unit)? = null) {
        if (!url.startsWith(RELEASE_DOWNLOAD_PREFIX)) throw IOException("Update URL not recognised")
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15000
            readTimeout = 30000
            instanceFollowRedirects = true
            setRequestProperty("User-Agent", "AlekWeather-Android")
        }
        try {
            if (conn.responseCode !in 200..299) throw IOException("HTTP ${conn.responseCode}")
            val total = conn.contentLength.toLong()
            var lastPct = -1
            conn.inputStream.use { input ->
                out.outputStream().use { sink ->
                    val buf = ByteArray(64 * 1024)
                    var done = 0L
                    var read = input.read(buf)
                    while (read >= 0) {
                        sink.write(buf, 0, read)
                        done += read
                        if (onProgress != null && total > 0) {
                            val pct = (done * 100 / total).toInt()
                            if (pct != lastPct) {
                                lastPct = pct
                                onProgress(pct)
                            }
                        }
                        read = input.read(buf)
                    }
                }
            }
        } finally {
            conn.disconnect()
        }
    }

    /** The file is an APK of this app with a higher versionCode than the installed one. */
    fun isNewerBuildOfUs(context: Context, apk: File): Boolean {
        val pm = context.packageManager
        val archive = pm.getPackageArchiveInfo(apk.path, 0) ?: return false
        if (archive.packageName != context.packageName) return false
        val installed = try {
            pm.getPackageInfo(context.packageName, 0)
        } catch (e: PackageManager.NameNotFoundException) {
            return false
        }
        return versionCode(archive) > versionCode(installed)
    }

    @Suppress("DEPRECATION")
    private fun versionCode(info: PackageInfo): Long =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode else info.versionCode.toLong()

    // ── Automatic updates ──

    private fun autoApk(context: Context) = File(context.cacheDir, "auto-update.apk")

    /**
     * Checks for a newer release and, if there is one, downloads and verifies it.
     * Returns true when a verified APK is ready for [installDownloaded].
     */
    fun prepare(context: Context): Boolean {
        val p = prefs(context)
        val release = fetchLatest()
        p.edit().putLong(KEY_LAST_CHECK, System.currentTimeMillis()).apply()
        val url = release.apkUrl
        if (url == null || !isNewer(release.version, installedVersion(context))) {
            clearDownload(context)
            return false
        }
        if (release.version == p.getString(KEY_FAILED, null)) return false

        val apk = autoApk(context)
        if (p.getString(KEY_DOWNLOADED, null) == release.version && apk.exists() &&
            isNewerBuildOfUs(context, apk)
        ) {
            return true
        }
        p.edit().remove(KEY_DOWNLOADED).apply()
        download(url, apk)
        if (!isNewerBuildOfUs(context, apk)) {
            // Not something to retry every few hours: the release itself is off.
            apk.delete()
            p.edit().putString(KEY_FAILED, release.version).apply()
            return false
        }
        p.edit().putString(KEY_DOWNLOADED, release.version).apply()
        return true
    }

    /** Hands a downloaded update to the installer, off the main thread. */
    fun installDownloadedSoon(context: Context) {
        val app = context.applicationContext
        io.execute {
            try {
                installDownloaded(app)
            } catch (e: Exception) {
                // Left for the next background check.
            }
        }
    }

    /** Installs the APK [prepare] downloaded, unless the app is open or it was already tried. */
    @Synchronized
    fun installDownloaded(context: Context) {
        if (foreground || !autoEnabled(context)) return
        val p = prefs(context)
        val version = p.getString(KEY_DOWNLOADED, null) ?: return
        val apk = autoApk(context)
        if (!apk.exists() || !isNewer(version, installedVersion(context)) || !isNewerBuildOfUs(context, apk)) {
            clearDownload(context)
            return
        }
        if (version == p.getString(KEY_FAILED, null)) return
        // Already waiting on the person to confirm this one: don't stack up prompts.
        if (version == p.getString(KEY_PROMPTED, null) &&
            System.currentTimeMillis() - p.getLong(KEY_PROMPTED_AT, 0L) < REPROMPT_MS
        ) {
            return
        }
        p.edit().putString(KEY_INSTALLING, version).apply()
        commitSession(context, apk, version)
    }

    private fun commitSession(context: Context, apk: File, version: String) {
        val installer = context.packageManager.packageInstaller
        // Drop any session an earlier attempt left waiting for confirmation.
        for (old in installer.mySessions) {
            try {
                installer.abandonSession(old.sessionId)
            } catch (e: Exception) {
                // Already gone.
            }
        }
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(context.packageName)
            setSize(apk.length())
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
            }
        }
        val id = installer.createSession(params)
        try {
            installer.openSession(id).use { session ->
                apk.inputStream().use { input ->
                    session.openWrite("base.apk", 0, apk.length()).use { out ->
                        input.copyTo(out)
                        session.fsync(out)
                    }
                }
                val result = Intent(context, UpdateInstallReceiver::class.java)
                    .putExtra(UpdateInstallReceiver.EXTRA_VERSION, version)
                // Mutable: the installer adds the status and confirmation intent as extras.
                val flags = PendingIntent.FLAG_UPDATE_CURRENT or
                    (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
                val pending = PendingIntent.getBroadcast(context, id, result, flags)
                session.commit(pending.intentSender)
            }
        } catch (e: Exception) {
            installer.abandonSession(id)
            throw e
        }
    }

    /** Android wants the person to confirm: offer it as a notification. */
    fun onNeedsConfirmation(context: Context, version: String, confirm: Intent) {
        prefs(context).edit()
            .putString(KEY_PROMPTED, version)
            .putLong(KEY_PROMPTED_AT, System.currentTimeMillis())
            .apply()
        val pending = PendingIntent.getActivity(
            context,
            NOTIFY_TAG.hashCode(),
            confirm,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        postNotice(context, "Update ready", "Tap to install Alek Weather $version.", pending)
    }

    fun onInstallFailed(context: Context, version: String, cancelled: Boolean) {
        val p = prefs(context).edit().remove(KEY_INSTALLING)
        // A cancelled confirmation can be offered again later; anything else would fail again.
        if (!cancelled && version.isNotEmpty()) {
            p.putString(KEY_FAILED, version)
            autoApk(context).delete()
            p.remove(KEY_DOWNLOADED)
        }
        p.apply()
    }

    /** Runs in the new version, right after any update. */
    fun onUpdated(context: Context) {
        val p = prefs(context)
        val auto = p.getString(KEY_INSTALLING, null)
        val now = installedVersion(context)
        clearDownload(context)
        p.edit().remove(KEY_INSTALLING).remove(KEY_FAILED).remove(KEY_PROMPTED).remove(KEY_PROMPTED_AT).apply()
        File(context.cacheDir, "update.apk").delete()
        NotificationManagerCompat.from(context).cancel(NOTIFY_TAG, NOTIFY_TAG.hashCode())
        if (auto != null && auto == now) {
            val open = PendingIntent.getActivity(
                context,
                NOTIFY_TAG.hashCode(),
                Intent(context, MainActivity::class.java),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
            postNotice(context, "Alek Weather updated", "You're now on version $now.", open)
        }
        if (autoEnabled(context)) UpdateWorker.schedule(context)
    }

    private fun clearDownload(context: Context) {
        autoApk(context).delete()
        prefs(context).edit().remove(KEY_DOWNLOADED).apply()
    }

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val channel = NotificationChannel(CHANNEL_ID, "App updates", NotificationManager.IMPORTANCE_LOW)
            .apply { description = "When a new version is ready or has been installed" }
        (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
            .createNotificationChannel(channel)
    }

    @SuppressLint("MissingPermission")
    private fun postNotice(context: Context, title: String, body: String, tap: PendingIntent) {
        if (!WeatherNotifier.canPost(context)) return
        ensureChannel(context)
        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setColor(ContextCompat.getColor(context, R.color.icon_bg))
            .setContentTitle(title)
            .setContentText(body)
            .setContentIntent(tap)
            .setAutoCancel(true)
            .build()
        NotificationManagerCompat.from(context).notify(NOTIFY_TAG, NOTIFY_TAG.hashCode(), notification)
    }

    /** First .apk asset's browser_download_url, or null if the release has none. */
    private fun apkAssetUrl(release: JSONObject): String? {
        val assets = release.optJSONArray("assets") ?: return null
        for (i in 0 until assets.length()) {
            val asset = assets.optJSONObject(i) ?: continue
            if (asset.optString("name").endsWith(".apk", ignoreCase = true)) {
                return asset.optString("browser_download_url").ifEmpty { null }
            }
        }
        return null
    }

    private fun httpGet(url: String): String {
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 15000
            readTimeout = 15000
            // GitHub rejects requests without a User-Agent; the Accept pins the API version.
            setRequestProperty("User-Agent", "AlekWeather-Android")
            setRequestProperty("Accept", "application/vnd.github+json")
        }
        try {
            if (conn.responseCode !in 200..299) throw IOException("HTTP ${conn.responseCode}")
            return conn.inputStream.bufferedReader().use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }
}

/** Background check and download every few hours, including while the app is closed. */
class UpdateWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val context = applicationContext
        if (!AppUpdater.autoEnabled(context)) return Result.success()
        return try {
            if (AppUpdater.prepare(context)) AppUpdater.installDownloaded(context)
            Result.success()
        } catch (e: IOException) {
            if (runAttemptCount < 3) Result.retry() else Result.success()
        } catch (e: Exception) {
            Result.success()
        }
    }

    companion object {
        private const val PERIODIC_WORK = "app-update"
        private const val ONE_SHOT_WORK = "app-update-now"

        private fun network() =
            Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

        fun schedule(context: Context) {
            val request = PeriodicWorkRequestBuilder<UpdateWorker>(AppUpdater.CHECK_EVERY_HOURS, TimeUnit.HOURS)
                .setConstraints(network())
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                PERIODIC_WORK,
                ExistingPeriodicWorkPolicy.KEEP,
                request,
            )
        }

        fun cancel(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(PERIODIC_WORK)
            WorkManager.getInstance(context).cancelUniqueWork(ONE_SHOT_WORK)
        }

        /** A check now, on opening the app, unless one ran within the last few hours. */
        fun checkSoon(context: Context) {
            val age = System.currentTimeMillis() - AppUpdater.lastCheck(context)
            if (age < TimeUnit.HOURS.toMillis(AppUpdater.CHECK_EVERY_HOURS)) return
            val request = OneTimeWorkRequestBuilder<UpdateWorker>().setConstraints(network()).build()
            WorkManager.getInstance(context).enqueueUniqueWork(ONE_SHOT_WORK, ExistingWorkPolicy.KEEP, request)
        }
    }
}

/** The installer's answer to an automatic update's session. */
class UpdateInstallReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val version = intent.getStringExtra(EXTRA_VERSION) ?: ""
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                val confirm: Intent = (
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
                    } else {
                        @Suppress("DEPRECATION")
                        intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                    }
                    ) ?: return
                AppUpdater.onNeedsConfirmation(context, version, confirm)
            }
            // The update replaces this process; PackageReplacedReceiver takes it from there.
            PackageInstaller.STATUS_SUCCESS -> Unit
            PackageInstaller.STATUS_FAILURE_ABORTED -> AppUpdater.onInstallFailed(context, version, cancelled = true)
            else -> AppUpdater.onInstallFailed(context, version, cancelled = false)
        }
    }

    companion object {
        const val EXTRA_VERSION = "com.alekweather.app.UPDATE_VERSION"
    }
}

/** Delivered to the new version after any update of this app. */
class PackageReplacedReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        AppUpdater.onUpdated(context)
    }
}
