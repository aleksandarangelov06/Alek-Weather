package com.alekweather.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.media.AudioAttributes
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.annotation.RawRes
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject

object WeatherNotifier {
    /** Severe and extreme alerts: heads-up, at any hour. */
    const val CHANNEL_SEVERE = "weather_severe_2"
    /** Advisories, watches and other lesser alerts. */
    const val CHANNEL_ALERTS = "weather_alerts_3"
    /** Thunderstorms, freezing rain and violent downpours on the way: heads-up, at any hour. */
    const val CHANNEL_STORM = "weather_storm"
    /** Milder precipitation on the way. */
    const val CHANNEL_RAIN = "weather_rain_2"
    /** Rain or snow starting where you are within the hour, from the 15-minute nowcast. */
    const val CHANNEL_SOON = "weather_soon_2"
    /** The evening summary of tomorrow: no sound by default. */
    const val CHANNEL_DAILY = "weather_daily"

    /** First freeze, extreme heat, high wind and poor air quality. */
    const val CHANNEL_CONDITIONS = "weather_conditions_2"

    /** The one channel every weather notification shared before they were split. */
    private const val LEGACY_CHANNEL = "weather"

    /**
     * The channels each one replaced, newest first. Which sound a channel plays is fixed once it
     * exists, so it took new ones to give the app its own sounds, and later to give alerts theirs.
     */
    private val REPLACED = mapOf(
        CHANNEL_SEVERE to listOf("weather_severe"),
        CHANNEL_ALERTS to listOf("weather_alerts_2", "weather_alerts"),
        CHANNEL_RAIN to listOf("weather_rain"),
        CHANNEL_SOON to listOf("weather_soon"),
        CHANNEL_CONDITIONS to listOf("weather_conditions"),
    )

    /** JSON describing what a tap should open; MainActivity hands it to the page. */
    const val EXTRA_OPEN = "com.alekweather.app.OPEN"

    /** Tag of the test notification from Settings. */
    private const val TEST_TAG = "notify-test"

    /** The test clears itself from the tray. */
    private const val TEST_SHOWN_MS = 30_000L

    fun ensureChannels(context: Context) {
        val nm = context.getSystemService(NotificationManager::class.java) ?: return
        // Importance and sound can't change once a channel exists, so each kind gets its own.
        val channels = listOf(
            channel(
                CHANNEL_SEVERE, "Severe weather alerts", NotificationManager.IMPORTANCE_HIGH,
                "Warnings for severe or extreme weather, at any hour",
                soundUri(context, R.raw.notify_severe),
            ),
            channel(
                CHANNEL_ALERTS, "Weather alerts", NotificationManager.IMPORTANCE_DEFAULT,
                "Advisories, watches and other alerts for your area",
                soundUri(context, R.raw.notify_alerts),
            ),
            channel(
                CHANNEL_STORM, "Incoming storms", stormImportance(nm),
                "Thunderstorms, freezing rain and violent downpours, about 2 hours ahead",
                soundUri(context, R.raw.notify_storm),
            ),
            channel(
                CHANNEL_RAIN, "Rain & snow", NotificationManager.IMPORTANCE_DEFAULT,
                "When rain or snow is on the way, about 2 hours ahead",
                soundUri(context, R.raw.notify_soon),
            ),
            channel(
                CHANNEL_SOON, "Rain starting soon", NotificationManager.IMPORTANCE_DEFAULT,
                "When rain or snow is about to start where you are",
                soundUri(context, R.raw.notify_soon),
            ),
            channel(
                CHANNEL_CONDITIONS, "Freeze, heat, wind & air", NotificationManager.IMPORTANCE_DEFAULT,
                "The first freeze, extreme heat, high wind and poor air quality",
                soundUri(context, R.raw.notify_small),
            ),
            channel(
                CHANNEL_DAILY, "Weather tomorrow", NotificationManager.IMPORTANCE_LOW,
                "An evening summary of tomorrow's forecast",
            ),
        )
        nm.createNotificationChannels(channels.map { carryOver(context, nm, it) })
        REPLACED.values.flatten().forEach(nm::deleteNotificationChannel)
        nm.deleteNotificationChannel(LEGACY_CHANNEL)
    }

    /** Storms used to come on the rain channel: if that was turned off, they start out off too. */
    private fun stormImportance(nm: NotificationManager): Int {
        val rain = (listOf(CHANNEL_RAIN) + REPLACED[CHANNEL_RAIN].orEmpty()).firstNotNullOfOrNull(nm::getNotificationChannel)
        val off = nm.getNotificationChannel(CHANNEL_STORM) == null && rain?.importance == NotificationManager.IMPORTANCE_NONE
        return if (off) NotificationManager.IMPORTANCE_NONE else NotificationManager.IMPORTANCE_HIGH
    }

    /** @param sound null for the phone's own notification sound (silent at low importance). */
    private fun channel(id: String, name: String, importance: Int, description: String, sound: Uri? = null) =
        NotificationChannel(id, name, importance).apply {
            this.description = description
            if (sound != null) setSound(sound, SOUND_ATTRIBUTES)
        }

    /**
     * Keeps what the person chose for the channel [fresh] replaces: off or quieter, vibration,
     * and a sound of their own (or none). Only the phone's default sound and the app's earlier
     * one give way to the app's.
     */
    private fun carryOver(context: Context, nm: NotificationManager, fresh: NotificationChannel): NotificationChannel {
        val old = REPLACED[fresh.id]?.firstNotNullOfOrNull(nm::getNotificationChannel) ?: return fresh
        return NotificationChannel(fresh.id, fresh.name, old.importance).apply {
            description = fresh.description
            val ownSound = old.sound != Settings.System.DEFAULT_NOTIFICATION_URI &&
                old.sound != soundUri(context, R.raw.notify_soon)
            if (ownSound) setSound(old.sound, old.audioAttributes) else setSound(fresh.sound, fresh.audioAttributes)
            vibrationPattern = old.vibrationPattern
            enableVibration(old.shouldVibrate())
            enableLights(old.shouldShowLights())
            setShowBadge(old.canShowBadge())
            lockscreenVisibility = old.lockscreenVisibility
        }
    }

    private val SOUND_ATTRIBUTES: AudioAttributes = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_NOTIFICATION)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()

    /** By name, not number: the numbers change from build to build, and the channel keeps this. */
    private fun soundUri(context: Context, @RawRes id: Int): Uri = Uri.Builder()
        .scheme(ContentResolver.SCHEME_ANDROID_RESOURCE)
        .authority(context.packageName)
        .appendPath("raw")
        .appendPath(context.resources.getResourceEntryName(id))
        .build()

    /** The channel behind a row of Settings > Notifications > Sounds, or null. */
    fun channelFor(kind: String): String? = when (kind) {
        "severe" -> CHANNEL_SEVERE
        "alerts" -> CHANNEL_ALERTS
        "storm" -> CHANNEL_STORM
        "rain" -> CHANNEL_RAIN
        "soon" -> CHANNEL_SOON
        "conditions" -> CHANNEL_CONDITIONS
        "tomorrow" -> CHANNEL_DAILY
        else -> null
    }

    fun canPost(context: Context): Boolean {
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return false
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true
        return ContextCompat.checkSelfPermission(
            context, Manifest.permission.POST_NOTIFICATIONS,
        ) == PackageManager.PERMISSION_GRANTED
    }

    /**
     * @param open what a tap opens in the page (see useNotificationOpen); null opens the app as is.
     * @param endsAt epoch millis after which the notification is stale and leaves the tray.
     * @param silent replace an earlier notification without a sound or a heads-up.
     * @param place the place it is about, named beside the app's name.
     * @param expanded the text when expanded, if there is more to say than [body].
     * @param countdownTo epoch millis to count down to beside the app's name, in place of the time it
     *   was posted. It runs on past zero, so whoever sets it books [endCountdown].
     * @param picture shown when expanded, above [body]; replaces [expanded].
     */
    @SuppressLint("MissingPermission")
    fun post(
        context: Context,
        tag: String,
        channel: String,
        title: String,
        body: String,
        icon: Int = R.mipmap.ic_launcher,
        open: JSONObject? = null,
        endsAt: Long? = null,
        silent: Boolean = false,
        place: String? = null,
        expanded: String? = null,
        picture: Bitmap? = null,
        countdownTo: Long? = null,
        actions: List<NotificationCompat.Action> = emptyList(),
    ) {
        if (!canPost(context)) return
        ensureChannels(context)

        val builder = NotificationCompat.Builder(context, channel)
            .setSmallIcon(icon)
            .setColor(ContextCompat.getColor(context, R.color.icon_bg))
            .setContentTitle(title)
            .setContentText(body)
            .setSubText(place)
            .setStyle(
                if (picture != null) {
                    NotificationCompat.BigPictureStyle().bigPicture(picture).setSummaryText(body)
                } else {
                    NotificationCompat.BigTextStyle().bigText(expanded ?: body)
                },
            )
            .setContentIntent(openIntent(context, tag, open))
            .setAutoCancel(true)
            .setSilent(silent)
        actions.forEach { builder.addAction(it) }
        if (countdownTo != null && countdownTo > System.currentTimeMillis()) {
            builder.setWhen(countdownTo).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true)
        }
        if (endsAt != null) {
            val left = endsAt - System.currentTimeMillis()
            if (left <= 0) {
                cancel(context, tag)
                return
            }
            builder.setTimeoutAfter(left)
        }
        NotificationManagerCompat.from(context).notify(tag, tag.hashCode(), builder.build())
    }

    /**
     * Stops the countdown on a notification still in the tray, without a sound; the rest of it stays.
     * @param early stop it even with time left.
     * @param keepMin minutes past the time it counted to before it leaves the tray.
     */
    @SuppressLint("MissingPermission")
    fun endCountdown(context: Context, tag: String, early: Boolean, keepMin: Long) {
        val old = shown(context, tag) ?: return
        if (!old.extras.getBoolean(Notification.EXTRA_CHRONOMETER_COUNT_DOWN)) return
        val now = System.currentTimeMillis()
        if (!early && old.`when` > now) return
        val left = old.`when` + keepMin * 60_000L - now
        if (left <= 0) {
            cancel(context, tag)
            return
        }
        if (!canPost(context)) return
        val still = Notification.Builder.recoverBuilder(context, old)
            .setUsesChronometer(false)
            .setChronometerCountDown(false)
            .setWhen(minOf(old.`when`, now))
            .setOnlyAlertOnce(true)
            .setTimeoutAfter(left)
            .build()
        NotificationManagerCompat.from(context).notify(tag, tag.hashCode(), still)
    }

    /** Opens the app at [open]. Intents differ only by [key], since extras don't count. */
    private fun openIntent(context: Context, key: String, open: JSONObject?): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            if (open != null) putExtra(EXTRA_OPEN, open.toString())
        }
        return PendingIntent.getActivity(
            context,
            key.hashCode(),
            intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }

    /** @param open a target of kind "radar". */
    fun radarAction(context: Context, tag: String, open: JSONObject): NotificationCompat.Action =
        NotificationCompat.Action.Builder(0, "Open radar", openIntent(context, "radar:$tag", open)).build()

    /** Drops this alert and its later updates, unless one turns it into something worse. */
    fun muteAction(context: Context, tag: String): NotificationCompat.Action {
        val intent = Intent(context, NotifyActionReceiver::class.java)
            .setAction(NotifyActionReceiver.ACTION_MUTE)
            .putExtra(NotifyActionReceiver.EXTRA_TAG, tag)
        val pending = PendingIntent.getBroadcast(
            context,
            "mute:$tag".hashCode(),
            intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        return NotificationCompat.Action.Builder(0, "Mute this alert", pending).build()
    }

    /** Still in the tray: not dismissed, timed out or cancelled. */
    fun isShowing(context: Context, tag: String): Boolean = shown(context, tag) != null

    /** Whether the one in the tray already says this. */
    fun shows(context: Context, tag: String, title: String, body: String): Boolean {
        val extras = shown(context, tag)?.extras ?: return false
        return extras.getCharSequence(NotificationCompat.EXTRA_TITLE)?.toString() == title &&
            extras.getCharSequence(NotificationCompat.EXTRA_TEXT)?.toString() == body
    }

    private fun shown(context: Context, tag: String) =
        context.getSystemService(NotificationManager::class.java)?.activeNotifications
            ?.firstOrNull { it.tag == tag && it.id == tag.hashCode() }?.notification

    fun cancel(context: Context, tag: String) {
        NotificationManagerCompat.from(context).cancel(tag, tag.hashCode())
    }

    /**
     * From Settings: posts a sample on the channel behind [kind] (see [channelFor]), so it
     * sounds exactly as a real one would. Returns "ok", or what will keep it from being heard:
     * "blocked" (nothing was posted), "channel" (that kind is off), "silent" (that kind makes no
     * sound), "ringer" (the phone is on silent or vibrate), "volume" (turned all the way down),
     * "dnd" (Do Not Disturb).
     */
    fun testSound(context: Context, kind: String): String {
        val id = channelFor(kind) ?: return "blocked"
        if (!canPost(context)) return "blocked"
        ensureChannels(context)
        val nm = context.getSystemService(NotificationManager::class.java) ?: return "blocked"
        val channel = nm.getNotificationChannel(id) ?: return "blocked"
        // A fresh one each time: updating one still in the tray may not sound again.
        cancel(context, TEST_TAG)
        post(
            context,
            TEST_TAG,
            id,
            "Test: ${channel.name}",
            "This is how these notifications look and sound.",
            when (kind) {
                "severe", "storm" -> R.drawable.ic_note_storm
                "alerts" -> R.drawable.ic_note_alert
                "soon" -> R.drawable.ic_note_soon
                "conditions" -> R.drawable.ic_note_wind
                "tomorrow" -> R.drawable.ic_note_tomorrow
                else -> R.drawable.ic_note_rain
            },
            endsAt = System.currentTimeMillis() + TEST_SHOWN_MS,
        )
        val audio = context.getSystemService(AudioManager::class.java)
        return when {
            channel.importance == NotificationManager.IMPORTANCE_NONE -> "channel"
            channel.importance < NotificationManager.IMPORTANCE_DEFAULT || channel.sound == null -> "silent"
            audio != null && audio.ringerMode != AudioManager.RINGER_MODE_NORMAL -> "ringer"
            audio != null && audio.getStreamVolume(AudioManager.STREAM_NOTIFICATION) == 0 -> "volume"
            nm.currentInterruptionFilter > NotificationManager.INTERRUPTION_FILTER_ALL && !channel.canBypassDnd() -> "dnd"
            else -> "ok"
        }
    }
}
