package com.alekweather.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** "Mute this alert" on a lesser weather alert (see WeatherNotifier.muteAction). */
class NotifyActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION_MUTE) return
        val tag = intent.getStringExtra(EXTRA_TAG) ?: return
        NotifyStore(context).muteAlert(tag)
        WeatherNotifier.cancel(context, tag)
    }

    companion object {
        const val ACTION_MUTE = "com.alekweather.app.MUTE_ALERT"
        const val EXTRA_TAG = "tag"
    }
}
