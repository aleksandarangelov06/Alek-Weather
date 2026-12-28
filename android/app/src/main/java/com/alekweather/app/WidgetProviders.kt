package com.alekweather.app

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle

/** The home-screen widgets, and the size each is designed at (dp). */
enum class WidgetKind(
    val layout: Int,
    val provider: Class<out AppWidgetProvider>,
    val designWidth: Int,
    val designHeight: Int,
) {
    COMPACT(R.layout.widget_compact, CompactWidget::class.java, 168, 168),
    NOW3(R.layout.widget_now3, NowWidget::class.java, 344, 176),
    HOURLY(R.layout.widget_hourly, HourlyWidget::class.java, 344, 176),
    DETAILS(R.layout.widget_details, DetailsWidget::class.java, 344, 264),
    COMBO(R.layout.widget_combo, ComboWidget::class.java, 344, 360),
    /** 1x1, an app icon with the weather on it. No setup screen (see WidgetRenderer.buildIcon). */
    ICON(R.layout.widget_icon, IconWidget::class.java, 56, 56);

    fun ids(context: Context): IntArray =
        AppWidgetManager.getInstance(context).getAppWidgetIds(ComponentName(context, provider))

    companion object {
        fun anyPlaced(context: Context): Boolean = values().any { it.ids(context).isNotEmpty() }

        /** Which kind a placed widget is, from the provider it was added under. */
        fun of(context: Context, widgetId: Int): WidgetKind? {
            val provider = AppWidgetManager.getInstance(context).getAppWidgetInfo(widgetId)?.provider ?: return null
            return values().firstOrNull { it.provider.name == provider.className }
        }
    }
}

/** The app's own look, or its Android (Material You) one: the names in the app's App Style setting. */
enum class WidgetLook { DEFAULT, ANDROID }

/** What's behind the weather: the sky, the look's own colors (see [WidgetTheme]), or dark glass. */
enum class WidgetStyle { SKY, COLOR, FROST }

/** [WidgetStyle.COLOR] only: follow the system, or stay light or dark. */
enum class WidgetTheme { SYSTEM, LIGHT, DARK }

/** What a Details tile can show. Four are picked on the setup screen. */
enum class WidgetReading(val label: String) {
    WIND("Wind"),
    HUMIDITY("Humidity"),
    UV("UV index"),
    AIR("Air quality"),
    RAIN("Chance of rain"),
    PRESSURE("Pressure"),
    DEW("Dew point");

    companion object {
        const val COUNT = 4
        val DEFAULT = listOf(WIND, HUMIDITY, UV, AIR)
    }
}

/** Each placed widget's look and style, chosen on the setup screen. Default and Sky until set. */
object WidgetPrefs {
    private const val PREFS = "alek_widgets"

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun has(context: Context, id: Int): Boolean = prefs(context).contains("style_$id")

    fun look(context: Context, id: Int): WidgetLook =
        prefs(context).getString("look_$id", null)
            ?.let { runCatching { WidgetLook.valueOf(it) }.getOrNull() }
            // Saved before looks were a choice, when Material You was a style.
            ?: if (prefs(context).getString("style_$id", null) == "MATERIAL") WidgetLook.ANDROID else WidgetLook.DEFAULT

    fun style(context: Context, id: Int): WidgetStyle =
        when (val saved = prefs(context).getString("style_$id", null)) {
            null -> WidgetStyle.SKY
            "NAVY", "MATERIAL" -> WidgetStyle.COLOR // their names before looks were a choice
            else -> runCatching { WidgetStyle.valueOf(saved) }.getOrDefault(WidgetStyle.SKY)
        }

    fun theme(context: Context, id: Int): WidgetTheme =
        prefs(context).getString("theme_$id", null)
            ?.let { runCatching { WidgetTheme.valueOf(it) }.getOrNull() } ?: WidgetTheme.SYSTEM

    /** The Details widget's four tiles. */
    fun readings(context: Context, id: Int): List<WidgetReading> =
        prefs(context).getString("readings_$id", null)
            ?.split(',')?.mapNotNull { name -> WidgetReading.values().firstOrNull { it.name == name } }
            ?.takeIf { it.size == WidgetReading.COUNT } ?: WidgetReading.DEFAULT

    fun save(
        context: Context, id: Int, look: WidgetLook, style: WidgetStyle, theme: WidgetTheme, readings: List<WidgetReading>,
    ) {
        prefs(context).edit()
            .putString("look_$id", look.name).putString("style_$id", style.name).putString("theme_$id", theme.name)
            .putString("readings_$id", readings.joinToString(",") { it.name })
            .apply()
    }

    fun remove(context: Context, ids: IntArray) {
        val edit = prefs(context).edit()
        for (id in ids) edit.remove("look_$id").remove("style_$id").remove("theme_$id").remove("readings_$id")
        edit.apply()
    }
}

abstract class AlekWidgetProvider(private val kind: WidgetKind) : AppWidgetProvider() {

    /** The refresh button (see [WidgetRenderer.refreshIntent]). */
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == ACTION_REFRESH) {
            WidgetRefresh.request(context)
            return
        }
        super.onReceive(context, intent)
    }

    /**
     * Also runs every half hour on the system's own widget timer (updatePeriodMillis). Samsung and
     * others hold back the periodic work of an app that hasn't been opened lately; this still comes.
     */
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        for (id in ids) WidgetRenderer.update(context, kind, id)
        WidgetRefreshWorker.schedule(context)
        val cache = WidgetData.cache(context)
        val age = System.currentTimeMillis() - (cache?.optLong("fetchedAt") ?: 0L)
        if ((cache == null || age > STALE_MS) && WidgetRefresh.claim(context)) WidgetRefreshWorker.refreshNow(context)
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
        WidgetRenderer.update(context, kind, id)
    }

    override fun onDeleted(context: Context, ids: IntArray) {
        WidgetPrefs.remove(context, ids)
    }

    override fun onDisabled(context: Context) {
        // Fires when the last widget of *this* kind goes; the others may remain.
        if (!WidgetKind.anyPlaced(context)) WidgetRefreshWorker.cancel(context)
    }

    companion object {
        private const val STALE_MS = 25 * 60 * 1000L // under the timer's half hour, so no turn is missed by seconds
        const val ACTION_REFRESH = "com.alekweather.app.action.WIDGET_REFRESH"
    }
}

object WidgetRefresh {
    private const val PREFS = "alek_widgets"
    private const val KEY = "refresh_requested_at"
    /** How long the button spins at most, should the fetch never report back. */
    private const val PENDING_MS = 90 * 1000L

    private const val CLAIMED = "refresh_claimed_at"
    private const val CLAIM_MS = 2 * 60 * 1000L

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** True once per couple of minutes: each kind of widget is updated apart, and one fetch serves them all. */
    fun claim(context: Context): Boolean {
        val now = System.currentTimeMillis()
        if (now - prefs(context).getLong(CLAIMED, 0L) in 0 until CLAIM_MS) return false
        prefs(context).edit().putLong(CLAIMED, now).apply()
        return true
    }

    fun request(context: Context) {
        // Every tap fetches, except while the last one's fetch is still out.
        if (!pending(context)) {
            prefs(context).edit().putLong(KEY, System.currentTimeMillis()).apply()
            WidgetRefreshWorker.refreshFromTap(context)
        }
        WidgetRenderer.updateAll(context)
    }

    /** Whether a tap's fetch is still out, so the button draws its spinner. */
    fun pending(context: Context): Boolean =
        System.currentTimeMillis() - prefs(context).getLong(KEY, 0L) < PENDING_MS

    fun done(context: Context) {
        prefs(context).edit().remove(KEY).apply()
    }
}

class CompactWidget : AlekWidgetProvider(WidgetKind.COMPACT)
class NowWidget : AlekWidgetProvider(WidgetKind.NOW3)
class HourlyWidget : AlekWidgetProvider(WidgetKind.HOURLY)
class DetailsWidget : AlekWidgetProvider(WidgetKind.DETAILS)
class ComboWidget : AlekWidgetProvider(WidgetKind.COMBO)
class IconWidget : AlekWidgetProvider(WidgetKind.ICON)
