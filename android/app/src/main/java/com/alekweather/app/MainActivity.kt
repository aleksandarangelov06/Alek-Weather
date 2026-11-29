package com.alekweather.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.HapticFeedbackConstants
import android.view.ViewGroup
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.activity.BackEventCompat
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.graphics.ColorUtils
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.ServiceWorkerClientCompat
import androidx.webkit.ServiceWorkerControllerCompat
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat
import androidx.webkit.WebViewFeature
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import org.json.JSONObject

class MainActivity : AppCompatActivity() {
    private lateinit var web: WebView

    /** Held while the system location prompt is up; see [onRequestPermissionsResult]. */
    private var pendingGeoOrigin: String? = null
    private var pendingGeoCallback: GeolocationPermissions.Callback? = null

    @Volatile private var insetTopCss = 0f
    @Volatile private var insetRightCss = 0f
    @Volatile private var insetBottomCss = 0f
    @Volatile private var insetLeftCss = 0f
    private var pageReady = false

    @Volatile private var boot: BootOverlay? = null

    private val backCallback = object : OnBackPressedCallback(false) {
        override fun handleOnBackStarted(backEvent: BackEventCompat) {
            val edge = if (backEvent.swipeEdge == BackEventCompat.EDGE_LEFT) "left" else "right"
            emitBack("""{"type":"start","edge":"$edge","progress":0}""")
        }

        override fun handleOnBackProgressed(backEvent: BackEventCompat) {
            val edge = if (backEvent.swipeEdge == BackEventCompat.EDGE_LEFT) "left" else "right"
            emitBack("""{"type":"progress","edge":"$edge","progress":${backEvent.progress}}""")
        }

        override fun handleOnBackCancelled() {
            emitBack("""{"type":"cancel"}""")
        }

        override fun handleOnBackPressed() {
            emitBack("""{"type":"commit"}""")
            if (web.canGoBack()) web.goBack() else finish()
        }
    }

    private fun emitBack(detailJson: String) {
        if (!pageReady) return
        web.evaluateJavascript(
            "window.dispatchEvent(new CustomEvent('alekback', { detail: $detailJson }))",
            null,
        )
    }

    /** Single worker for the update check/download so they never touch the UI thread. */
    private val updateIo = Executors.newSingleThreadExecutor()

    private var notifAsked = false

    companion object {
        const val DOMAIN = "appassets.androidplatform.net"
        const val START_URL = "https://$DOMAIN/index.html"
        const val REQ_LOCATION = 1
        const val REQ_NOTIF = 2

        /** Opening the app refreshes the widgets unless their forecast is younger than this. */
        const val WIDGET_FRESH_MS = 10 * 60 * 1000L

        const val BOOT_FALLBACK_MS = 10_000L

        /** Below this relative luminance a background needs light (white) icons. */
        const val LIGHT_ICON_THRESHOLD = 0.5

        /** GitHub Releases API for the sideload self-update (see [Updater]). */
        const val LATEST_RELEASE_URL =
            "https://api.github.com/repos/aleksandarangelov06/Alek-Weather/releases/latest"

        /** Every release APK is served from under here; nothing else is installed. */
        const val RELEASE_DOWNLOAD_PREFIX =
            "https://github.com/aleksandarangelov06/Alek-Weather/releases/download/"
    }

    @Volatile private var offeredApkUrl: String? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        applyEdgeToEdge()
        val bootLook = BootLook.load(this)
        val bootDark = bootLook.dark(this)
        val bootArt = BootArt.renderAsync(resources.displayMetrics.density, bootDark)
        WeatherNotifier.ensureChannel(this)
        notifAsked = getSharedPreferences(NotifyStore.PREFS, MODE_PRIVATE).getBoolean("asked", false)

        val loader = WebViewAssetLoader.Builder()
            .setDomain(DOMAIN)
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        web = WebView(this)
        val root = FrameLayout(this)
        root.addView(web, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        boot = try {
            bootArt.get()?.let { BootOverlay(this, bootLook, bootDark, it) }
        } catch (e: Exception) {
            null
        }
        boot?.let { root.addView(it, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)) }
        setContentView(root)

        web.isVerticalScrollBarEnabled = false
        web.isHorizontalScrollBarEnabled = false

        web.settings.apply {
            javaScriptEnabled = true
            // localStorage: theme choice, saved locations, unit preferences.
            domStorageEnabled = true
            setGeolocationEnabled(true)
            loadWithOverviewMode = false
            useWideViewPort = false
        }

        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
            WebSettingsCompat.setAlgorithmicDarkeningAllowed(web.settings, true)
        }

        web.addJavascriptInterface(BarsBridge(), "AndroidBars")
        web.addJavascriptInterface(Updater(), "AndroidUpdate")
        web.addJavascriptInterface(NotifyBridge(), "AndroidNotify")
        web.addJavascriptInterface(ThemeBridge(), "AndroidTheme")
        web.addJavascriptInterface(HapticBridge(), "AndroidHaptics")
        web.addJavascriptInterface(IconBridge(), "AndroidIcon")
        web.addJavascriptInterface(QuotaBridge(), "AndroidQuota")
        if (boot != null) {
            web.addJavascriptInterface(BootBridge(), "AndroidBoot")
            root.postDelayed({ liftBoot() }, BOOT_FALLBACK_MS)
        }

        ViewCompat.setOnApplyWindowInsetsListener(web) { _, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
            )
            val density = resources.displayMetrics.density
            insetTopCss = bars.top / density
            insetRightCss = bars.right / density
            insetBottomCss = bars.bottom / density
            insetLeftCss = bars.left / density
            pushInsets()
            insets
        }

        web.webViewClient = object : WebViewClientCompat() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest,
            ): WebResourceResponse? = loader.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest,
            ): Boolean {
                if (request.url.host == DOMAIN) return false
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, request.url))
                } catch (e: android.content.ActivityNotFoundException) {
                    // Nothing to open it with.
                }
                return true
            }

            override fun onPageCommitVisible(view: WebView, url: String) {
                onPageUp()
            }

            override fun onPageFinished(view: WebView, url: String) {
                onPageUp()
            }

            override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
                backCallback.isEnabled = view.canGoBack()
            }
        }

        if (WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_BASIC_USAGE) &&
            WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_SHOULD_INTERCEPT_REQUEST)
        ) {
            ServiceWorkerControllerCompat.getInstance().setServiceWorkerClient(
                object : ServiceWorkerClientCompat() {
                    override fun shouldInterceptRequest(
                        request: WebResourceRequest,
                    ): WebResourceResponse? = loader.shouldInterceptRequest(request.url)
                },
            )
        }

        web.webChromeClient = object : WebChromeClient() {
            override fun onGeolocationPermissionsShowPrompt(
                origin: String,
                callback: GeolocationPermissions.Callback,
            ) {
                grantGeolocation(origin, callback)
            }
        }

        onBackPressedDispatcher.addCallback(this, backCallback)

        if (savedInstanceState != null) web.restoreState(savedInstanceState)
        else web.loadUrl(START_URL)
        backCallback.isEnabled = web.canGoBack()
    }

    private fun onPageUp() {
        pageReady = true
        pushInsets()
        watchBarColors()
    }

    /** Fades the launch screen out and drops it once it has gone. Only the first call does anything. */
    private fun liftBoot() {
        val overlay = boot ?: return
        boot = null
        overlay.lift { (overlay.parent as? ViewGroup)?.removeView(overlay) }
    }

    inner class HapticBridge {
        /** A press landing: the light tick of a key. */
        @JavascriptInterface
        fun tap() {
            runOnUiThread { web.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP) }
        }

        /** A hold that completed: the long-press buzz. */
        @JavascriptInterface
        fun heavy() {
            runOnUiThread { web.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS) }
        }
    }

    inner class BootBridge {
        @JavascriptInterface
        fun active(): Boolean = boot != null

        @JavascriptInterface
        fun look(theme: String, sky: String) {
            val look = BootLook(theme, sky)
            look.save(this@MainActivity)
            runOnUiThread { boot?.setLook(look) }
        }

        /** The page is ready (App.jsx lifting #boot): fade the screen out. */
        @JavascriptInterface
        fun lift() {
            runOnUiThread { liftBoot() }
        }
    }

    private fun applyEdgeToEdge() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isNavigationBarContrastEnforced = false
            window.isStatusBarContrastEnforced = false
        }
    }

    private fun pushInsets() {
        if (!pageReady) return
        val js = """
            (function (top, right, bottom, left) {
              var s = document.documentElement.style;
              s.setProperty('--android-inset-top', top + 'px');
              s.setProperty('--android-inset-right', right + 'px');
              s.setProperty('--android-inset-bottom', bottom + 'px');
              s.setProperty('--android-inset-left', left + 'px');
            })($insetTopCss, $insetRightCss, $insetBottomCss, $insetLeftCss);
        """.trimIndent()
        web.evaluateJavascript(js, null)
    }

    private fun watchBarColors() {
        val js = """
            (function () {
              if (window.__alekBarsWatch) { window.__alekBarsWatch(); return; }
              // Too early (first paint can land before <body> is parsed): leave
              // the install to the next call, from onPageFinished.
              if (!document.body) return;
              function report() {
                var metas = document.querySelectorAll('meta[name="theme-color"]');
                var meta = null;
                for (var i = 0; i < metas.length; i++) {
                  // Prefer the one whose media query currently applies; the app
                  // sets them all to the same value once it has a forecast.
                  if (!metas[i].media || window.matchMedia(metas[i].media).matches) {
                    meta = metas[i];
                    break;
                  }
                }
                var status = meta ? meta.content : '';
                var nav = window.getComputedStyle(document.body).backgroundColor;
                try { AndroidBars.setBarAppearance(status, nav); } catch (e) {}
              }
              window.__alekBarsWatch = report;
              new MutationObserver(report).observe(document.head,
                { subtree: true, attributes: true, attributeFilter: ['content'] });
              new MutationObserver(report).observe(document.body,
                { attributes: true, attributeFilter: ['style', 'class'] });
              new MutationObserver(report).observe(document.documentElement,
                { attributes: true, attributeFilter: ['data-theme', 'style'] });
              report();
            })();
        """.trimIndent()
        web.evaluateJavascript(js, null)
    }

    inner class ThemeBridge {
        @JavascriptInterface
        fun systemSeed(): String {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return ""
            return try {
                val c = ContextCompat.getColor(this@MainActivity, android.R.color.system_accent1_500)
                String.format("#%06x", c and 0xFFFFFF)
            } catch (e: Exception) {
                ""
            }
        }
    }

    inner class QuotaBridge {
        @JavascriptInterface
        fun blockedUntil(): String = OpenMeteoQuota.blockedUntil(this@MainActivity).toString()

        @JavascriptInterface
        fun extend(until: String) {
            until.toLongOrNull()?.let { OpenMeteoQuota.extend(this@MainActivity, it) }
        }

        @JavascriptInterface
        fun clear() = OpenMeteoQuota.clear(this@MainActivity)
    }

    /** The launcher icon, for the Theme page's picker. See [AppIcon]. */
    inner class IconBridge {
        @JavascriptInterface
        fun current(): String = AppIcon.current(this@MainActivity)

        @JavascriptInterface
        fun set(id: String): Boolean = AppIcon.set(this@MainActivity, id)
    }

    inner class BarsBridge {
        @JavascriptInterface
        fun insets(): String =
            """{"top":$insetTopCss,"right":$insetRightCss,"bottom":$insetBottomCss,"left":$insetLeftCss}"""

        @JavascriptInterface
        fun setBarAppearance(statusColor: String, navColor: String) {
            val status = parseCssColor(statusColor)
            val nav = parseCssColor(navColor)
            runOnUiThread {
                val controller = WindowCompat.getInsetsController(window, web)
                status?.let {
                    controller.isAppearanceLightStatusBars =
                        ColorUtils.calculateLuminance(it) > LIGHT_ICON_THRESHOLD
                }
                nav?.let {
                    controller.isAppearanceLightNavigationBars =
                        ColorUtils.calculateLuminance(it) > LIGHT_ICON_THRESHOLD
                }
            }
        }
    }

    /** Reports a POST_NOTIFICATIONS outcome to the page as an aleknotifpermission event. */
    private fun emitNotifPermission(state: String) {
        emitUpdate("aleknotifpermission", JSONObject.quote(state))
    }

    inner class NotifyBridge {
        /** 'granted' | 'denied' | 'default', mirroring web Notification.permission. */
        @JavascriptInterface
        fun permission(): String {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                val granted = ContextCompat.checkSelfPermission(
                    this@MainActivity, Manifest.permission.POST_NOTIFICATIONS,
                ) == PackageManager.PERMISSION_GRANTED
                if (granted) return "granted"
                return if (notifAsked) "denied" else "default"
            }
            return if (NotificationManagerCompat.from(this@MainActivity).areNotificationsEnabled()) {
                "granted"
            } else {
                "denied"
            }
        }

        /** Opens the OS prompt when needed; the result returns via emitNotifPermission. */
        @JavascriptInterface
        fun requestPermission() {
            runOnUiThread {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
                    emitNotifPermission(
                        if (NotificationManagerCompat.from(this@MainActivity).areNotificationsEnabled()) "granted" else "denied",
                    )
                    return@runOnUiThread
                }
                if (ContextCompat.checkSelfPermission(
                        this@MainActivity, Manifest.permission.POST_NOTIFICATIONS,
                    ) == PackageManager.PERMISSION_GRANTED
                ) {
                    emitNotifPermission("granted")
                    return@runOnUiThread
                }
                notifAsked = true
                getSharedPreferences(NotifyStore.PREFS, MODE_PRIVATE).edit().putBoolean("asked", true).apply()
                ActivityCompat.requestPermissions(
                    this@MainActivity,
                    arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                    REQ_NOTIF,
                )
            }
        }

        @JavascriptInterface
        fun syncSettings(json: String) {
            val obj = try {
                JSONObject(json)
            } catch (e: org.json.JSONException) {
                return
            }
            val enabled = obj.optBoolean("enabled", false)
            val typesArray = obj.optJSONArray("types")
            val types = buildSet {
                if (typesArray != null) {
                    for (i in 0 until typesArray.length()) add(typesArray.optString(i))
                }
            }
            val store = NotifyStore(applicationContext)
            val lat = obj.optDouble("latitude").takeIf { !it.isNaN() } ?: store.latitude
            val lon = obj.optDouble("longitude").takeIf { !it.isNaN() } ?: store.longitude

            val before = listOf(store.latitude, store.longitude, store.placeName, store.unit, store.units.wind, store.units.pressure)
            val units = obj.optJSONObject("units")
            store.saveSettings(
                enabled, types, lat, lon, obj.optString("unit", "F"),
                // Like the coordinates, a missing name keeps the one stored.
                placeName = obj.optString("name").takeIf { it.isNotEmpty() && it != "null" } ?: store.placeName,
                windUnit = units?.optString("wind")?.ifEmpty { null },
                pressureUnit = units?.optString("pressure")?.ifEmpty { null },
            )
            val after = listOf(store.latitude, store.longitude, store.placeName, store.unit, store.units.wind, store.units.pressure)
            if (before != after) {
                WidgetRenderer.updateAll(applicationContext)
                WidgetRefreshWorker.refreshNow(applicationContext)
            }

            if (enabled && lat != null && lon != null) {
                WeatherCheckWorker.schedule(applicationContext)
                WeatherCheckWorker.checkNow(applicationContext)
            } else {
                WeatherCheckWorker.cancel(applicationContext)
            }
        }
    }

    /** Handles the `#rrggbb` and `rgb()`/`rgba()` forms the page produces. */
    private fun parseCssColor(value: String?): Int? {
        val raw = value?.trim().orEmpty()
        if (raw.isEmpty()) return null
        return try {
            when {
                raw.startsWith("#") -> Color.parseColor(raw)
                raw.startsWith("rgb") -> {
                    val parts = raw.substringAfter('(').substringBefore(')')
                        .split(',')
                        .map { it.trim() }
                    if (parts.size < 3) return null
                    if (parts.size >= 4 && parts[3].toFloat() == 0f) return null
                    Color.rgb(parts[0].toInt(), parts[1].toInt(), parts[2].toInt())
                }
                else -> null
            }
        } catch (e: IllegalArgumentException) {
            null
        } catch (e: NumberFormatException) {
            null
        }
    }

    private fun grantGeolocation(origin: String, callback: GeolocationPermissions.Callback) {
        val granted = ContextCompat.checkSelfPermission(
            this, Manifest.permission.ACCESS_FINE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED

        if (granted) {
            callback.invoke(origin, true, false)
            return
        }

        pendingGeoOrigin = origin
        pendingGeoCallback = callback
        ActivityCompat.requestPermissions(
            this,
            arrayOf(
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION,
            ),
            REQ_LOCATION,
        )
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)

        if (requestCode == REQ_NOTIF) {
            val ok = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
            emitNotifPermission(if (ok) "granted" else "denied")
            return
        }

        if (requestCode != REQ_LOCATION) return

        val callback = pendingGeoCallback ?: return
        val origin = pendingGeoOrigin
        pendingGeoCallback = null
        pendingGeoOrigin = null

        val ok = grantResults.isNotEmpty() &&
            grantResults.any { it == PackageManager.PERMISSION_GRANTED }
        callback.invoke(origin, ok, false)
    }

    override fun onPause() {
        web.onPause()
        web.pauseTimers()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        web.resumeTimers()
        web.onResume()
        if (NotifyStore(this).enabled) WeatherCheckWorker.checkNow(this)
        // Same for the widgets, unless their forecast is only a few minutes old.
        val fetchedAt = WidgetData.cache(this)?.optLong("fetchedAt") ?: 0L
        if (System.currentTimeMillis() - fetchedAt > WIDGET_FRESH_MS) WidgetRefreshWorker.refreshNow(this)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onDestroy() {
        updateIo.shutdownNow()
        super.onDestroy()
    }

    /** Installed versionName, e.g. "0.2"; "" if it can't be read. */
    private fun installedVersion(): String = try {
        packageManager.getPackageInfo(packageName, 0).versionName ?: ""
    } catch (e: PackageManager.NameNotFoundException) {
        ""
    }

    private fun emitUpdate(event: String, detailJson: String) {
        runOnUiThread {
            web.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('$event', { detail: $detailJson }))",
                null,
            )
        }
    }

    inner class Updater {
        @JavascriptInterface
        fun currentVersion(): String = installedVersion()

        /** Compare the latest release tag with the installed version; report back. */
        @JavascriptInterface
        fun check() {
            updateIo.execute {
                try {
                    val release = JSONObject(httpGet(LATEST_RELEASE_URL))
                    val latest = release.optString("tag_name").removePrefix("v").trim()
                    val current = installedVersion()
                    val apkUrl = apkAssetUrl(release)
                        ?.takeIf { it.startsWith(RELEASE_DOWNLOAD_PREFIX) }
                    offeredApkUrl = apkUrl
                    val out = JSONObject()
                        .put("current", current)
                        .put("latest", latest)
                    if (apkUrl != null && isNewer(latest, current)) {
                        out.put("status", "available").put("url", apkUrl)
                    } else {
                        out.put("status", "current")
                    }
                    emitUpdate("alekupdate", out.toString())
                } catch (e: Exception) {
                    emitUpdate("alekupdate", errorJson(e))
                }
            }
        }

        /** Download the given release APK and launch the system installer. */
        @JavascriptInterface
        fun install(url: String) {
            updateIo.execute {
                try {
                    if (url != offeredApkUrl || !url.startsWith(RELEASE_DOWNLOAD_PREFIX)) {
                        throw java.io.IOException("Update URL not recognised; check for updates again")
                    }
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                        !packageManager.canRequestPackageInstalls()
                    ) {
                        runOnUiThread {
                            startActivity(
                                Intent(
                                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                    Uri.parse("package:$packageName"),
                                ),
                            )
                        }
                        emitUpdate("alekupdate", JSONObject().put("status", "permission").toString())
                        return@execute
                    }
                    val apk = downloadApk(url)
                    launchInstaller(apk)
                } catch (e: Exception) {
                    emitUpdate("alekupdate", errorJson(e))
                }
            }
        }
    }

    private fun errorJson(e: Exception): String =
        JSONObject().put("status", "error").put("error", e.message ?: "Network error").toString()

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

    /** Dotted numeric compare ("0.10" > "0.9"), tolerant of unequal segment counts. */
    private fun isNewer(latest: String, current: String): Boolean {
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
            if (conn.responseCode !in 200..299) throw java.io.IOException("HTTP ${conn.responseCode}")
            return conn.inputStream.bufferedReader().use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }

    /** Streams the release APK into cacheDir, emitting percent progress as it goes. */
    private fun downloadApk(url: String): File {
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15000
            readTimeout = 30000
            instanceFollowRedirects = true
            setRequestProperty("User-Agent", "AlekWeather-Android")
        }
        try {
            if (conn.responseCode !in 200..299) throw java.io.IOException("HTTP ${conn.responseCode}")
            val total = conn.contentLength.toLong()
            val out = File(cacheDir, "update.apk")
            var lastPct = -1
            conn.inputStream.use { input ->
                out.outputStream().use { sink ->
                    val buf = ByteArray(64 * 1024)
                    var read = input.read(buf)
                    var done = 0L
                    while (read >= 0) {
                        sink.write(buf, 0, read)
                        done += read
                        if (total > 0) {
                            val pct = (done * 100 / total).toInt()
                            if (pct != lastPct) {
                                lastPct = pct
                                emitUpdate("alekupdateprogress", pct.toString())
                            }
                        }
                        read = input.read(buf)
                    }
                }
            }
            return out
        } finally {
            conn.disconnect()
        }
    }

    private fun launchInstaller(apk: File) {
        val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", apk)
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        runOnUiThread { startActivity(intent) }
    }
}
