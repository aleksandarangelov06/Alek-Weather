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

enum class WidgetStyle { SKY, MATERIAL, FROST }

/** Material You only: follow the system, or stay light or dark. */
enum class WidgetTheme { SYSTEM, LIGHT, DARK }

/** Each placed widget's style, chosen on the setup screen. Sky until set. */
object WidgetPrefs {
    private const val PREFS = "alek_widgets"

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun has(context: Context, id: Int): Boolean = prefs(context).contains("style_$id")

    fun style(context: Context, id: Int): WidgetStyle =
        prefs(context).getString("style_$id", null)
            ?.let { runCatching { WidgetStyle.valueOf(it) }.getOrNull() } ?: WidgetStyle.SKY

    fun theme(context: Context, id: Int): WidgetTheme =
        prefs(context).getString("theme_$id", null)
            ?.let { runCatching { WidgetTheme.valueOf(it) }.getOrNull() } ?: WidgetTheme.SYSTEM

    fun save(context: Context, id: Int, style: WidgetStyle, theme: WidgetTheme) {
        prefs(context).edit().putString("style_$id", style.name).putString("theme_$id", theme.name).apply()
    }

    fun remove(context: Context, ids: IntArray) {
        val edit = prefs(context).edit()
        for (id in ids) edit.remove("style_$id").remove("theme_$id")
        edit.apply()
    }
}

abstract class AlekWidgetProvider(private val kind: WidgetKind) : AppWidgetProvider() {

    /** The refresh button on the place line (see [WidgetRenderer.refreshIntent]). */
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == ACTION_REFRESH) {
            WidgetRefresh.request(context)
            return
        }
        super.onReceive(context, intent)
    }

    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        for (id in ids) WidgetRenderer.update(context, kind, id)
        WidgetRefreshWorker.schedule(context)
        val cache = WidgetData.cache(context)
        val age = System.currentTimeMillis() - (cache?.optLong("fetchedAt") ?: 0L)
        if (cache == null || age > STALE_MS) WidgetRefreshWorker.refreshNow(context)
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
        private const val STALE_MS = 30 * 60 * 1000L
        const val ACTION_REFRESH = "com.alekweather.app.action.WIDGET_REFRESH"
    }
}

object WidgetRefresh {
    private const val PREFS = "alek_widgets"
    private const val KEY = "refresh_requested_at"
    private const val MIN_AGE_MS = 60 * 1000L
    /** How long the button stays dimmed at most, should the fetch never report back. */
    private const val PENDING_MS = 90 * 1000L

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun request(context: Context) {
        val now = System.currentTimeMillis()
        val age = now - (WidgetData.cache(context)?.optLong("fetchedAt") ?: 0L)
        if (age >= MIN_AGE_MS) {
            prefs(context).edit().putLong(KEY, now).apply()
            WidgetRefreshWorker.refreshFromTap(context)
        }
        WidgetRenderer.updateAll(context)
    }

    /** Whether a tap's fetch is still out, so the button draws dimmed. */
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
