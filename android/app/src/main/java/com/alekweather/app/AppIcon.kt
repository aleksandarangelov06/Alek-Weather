package com.alekweather.app

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.drawable.Drawable

object AppIcon {
    /** Icon id (as the page names it) -> alias class name. The first is the default. */
    private val IDS = linkedMapOf(
        "sky" to ".IconSky",
        "night" to ".IconNight",
        "dark" to ".IconDark",
    )

    /** The weather icon widget's plate for the chosen icon (see WidgetRenderer.buildIcon). */
    fun plate(ctx: Context): Int = when (current(ctx)) {
        "night" -> R.drawable.widget_plate_night
        "dark" -> R.drawable.widget_plate_dark
        else -> R.drawable.widget_plate_sky
    }

    /** The chosen icon itself, in the phone's icon shape. */
    fun drawable(ctx: Context): Drawable? = ctx.getDrawable(
        when (current(ctx)) {
            "night" -> R.mipmap.ic_launcher_night
            "dark" -> R.mipmap.ic_launcher_dark
            else -> R.mipmap.ic_launcher
        },
    )

    private fun component(ctx: Context, alias: String) =
        ComponentName(ctx.packageName, ctx.packageName + alias)

    /** The id of the enabled alias. */
    fun current(ctx: Context): String {
        val pm = ctx.packageManager
        val default = IDS.keys.first()
        IDS.entries.firstOrNull { (id, alias) ->
            id != default && pm.getComponentEnabledSetting(component(ctx, alias)) ==
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED
        }?.let { return it.key }
        return default
    }

    fun set(ctx: Context, id: String): Boolean {
        val target = IDS[id] ?: return false
        val pm = ctx.packageManager
        pm.setComponentEnabledSetting(
            component(ctx, target),
            PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
            PackageManager.DONT_KILL_APP,
        )
        for ((other, alias) in IDS) {
            if (other == id) continue
            pm.setComponentEnabledSetting(
                component(ctx, alias),
                PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                PackageManager.DONT_KILL_APP,
            )
        }
        // The weather icon widgets wear the same plate, so they change with it.
        for (widgetId in WidgetKind.ICON.ids(ctx)) WidgetRenderer.update(ctx, WidgetKind.ICON, widgetId)
        return true
    }
}
