package com.alekweather.app

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.PowerManager
import java.util.Locale

object WidgetBattery {
    /** Makers whose own battery saving puts apps to sleep, which Android gives no way to ask about. */
    private val PUT_APPS_TO_SLEEP = setOf("samsung", "xiaomi", "redmi", "oppo", "vivo", "realme", "oneplus", "huawei", "honor")

    /** Whether there are widgets and the phone may stop their updates. False once the app's battery use is Unrestricted. */
    fun mayStopThem(context: Context): Boolean {
        if (!WidgetKind.anyPlaced(context)) return false
        val activity = context.getSystemService(ActivityManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && activity?.isBackgroundRestricted == true) return true
        val power = context.getSystemService(PowerManager::class.java)
        return Build.MANUFACTURER.lowercase(Locale.US) in PUT_APPS_TO_SLEEP &&
            power?.isIgnoringBatteryOptimizations(context.packageName) == false
    }
}
