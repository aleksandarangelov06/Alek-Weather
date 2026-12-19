package com.alekweather.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject

object WeatherNotifier {
    /** Severe and extreme alerts: heads-up, at any hour. */
    const val CHANNEL_SEVERE = "weather_severe"
    /** Advisories, watches and other lesser alerts. */
    const val CHANNEL_ALERTS = "weather_alerts"
    /** Precipitation on the way. */
    const val CHANNEL_RAIN = "weather_rain"
    /** Rain or snow starting where you are within the hour, from the 15-minute nowcast. */
    const val CHANNEL_SOON = "weather_soon"
    /** The evening summary of tomorrow: no sound by default. */
    const val CHANNEL_DAILY = "weather_daily"

    /** The one channel every weather notification shared before they were split. */
    private const val LEGACY_CHANNEL = "weather"

    /** JSON describing what a tap should open; MainActivity hands it to the page. */
    const val EXTRA_OPEN = "com.alekweather.app.OPEN"

    /** Tag of the test notification from Settings. */
    private const val TEST_TAG = "notify-test"

    fun ensureChannels(context: Context) {
        val nm = context.getSystemService(NotificationManager::class.java) ?: return
        // Importance can't change once a channel exists, so each kind gets its own.
        nm.createNotificationChannels(
            listOf(
                channel(
                    CHANNEL_SEVERE, "Severe weather alerts", NotificationManager.IMPORTANCE_HIGH,
                    "Warnings for severe or extreme weather, at any hour",
                ),
                channel(
                    CHANNEL_ALERTS, "Weather alerts", NotificationManager.IMPORTANCE_DEFAULT,
                    "Advisories, watches and other alerts for your area",
                ),
                channel(
                    CHANNEL_RAIN, "Rain, snow & storms", NotificationManager.IMPORTANCE_DEFAULT,
                    "When precipitation is on the way",
                ),
                channel(
                    CHANNEL_SOON, "Rain starting soon", NotificationManager.IMPORTANCE_DEFAULT,
                    "When rain or snow is about to start where you are",
                ),
                channel(
                    CHANNEL_DAILY, "Weather tomorrow", NotificationManager.IMPORTANCE_LOW,
                    "An evening summary of tomorrow's forecast",
                ),
            ),
        )
        nm.deleteNotificationChannel(LEGACY_CHANNEL)
    }

    private fun channel(id: String, name: String, importance: Int, description: String) =
        NotificationChannel(id, name, importance).apply { this.description = description }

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
    ) {
        if (!canPost(context)) return
        ensureChannels(context)

        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            if (open != null) putExtra(EXTRA_OPEN, open.toString())
        }
        val pending = PendingIntent.getActivity(
            context,
            tag.hashCode(),
            intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val builder = NotificationCompat.Builder(context, channel)
            .setSmallIcon(icon)
            .setColor(ContextCompat.getColor(context, R.color.icon_bg))
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(pending)
            .setAutoCancel(true)
            .setSilent(silent)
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

    fun cancel(context: Context, tag: String) {
        NotificationManagerCompat.from(context).cancel(tag, tag.hashCode())
    }

    /** From Settings: shows what a weather notification looks and sounds like. */
    fun postTest(context: Context): Boolean {
        if (!canPost(context)) return false
        post(
            context,
            TEST_TAG,
            CHANNEL_RAIN,
            "Test notification",
            "Rain, snow and storm notices from Alek Weather will look and sound like this.",
            R.drawable.ic_notify_rain,
        )
        return true
    }
}
