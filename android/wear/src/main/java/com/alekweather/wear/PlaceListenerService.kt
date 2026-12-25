package com.alekweather.wear

import android.content.Context
import android.net.Uri
import com.alekweather.app.ForecastSource
import com.google.android.gms.tasks.Tasks
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataItem
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.Wearable
import com.google.android.gms.wearable.WearableListenerService
import java.util.concurrent.TimeUnit

/** Takes the place and the reading the phone app sends (WearSync.kt there). */
class PlaceListenerService : WearableListenerService() {

    override fun onDataChanged(dataEvents: DataEventBuffer) {
        val items = dataEvents.filter { it.type == DataEvent.TYPE_CHANGED }.map { it.dataItem }
        if (items.any { takePlace(applicationContext, it) }) {
            // Its reading may have come first, and been turned away.
            try {
                val held = Tasks.await(Wearable.getDataClient(this).getDataItems(Uri.parse("wear://*$READING_PATH")), 5, TimeUnit.SECONDS)
                held.forEach { takeReading(applicationContext, it) }
                held.release()
            } catch (e: Exception) {
                // The watch fetches its own.
            }
        }
        items.forEach { takeReading(applicationContext, it) }
    }

    companion object {
        /** Keep both in step with WearSync in the phone app. */
        const val PATH = "/alek/place"
        const val READING_PATH = "/alek/reading"

        /** Shows the reading in [item] if it is for the place here and newer. */
        fun takeReading(context: Context, item: DataItem) {
            if (item.uri.path != READING_PATH) return
            val map = DataMapItem.fromDataItem(item).dataMap
            val taken = WearStore(context).takeReading(
                map.getDouble("lat"), map.getDouble("lon"), map.getString("source") ?: "", map.getString("reading") ?: return,
            )
            if (taken) RefreshWorker.redraw(context)
        }

        /** Stores the place in [item] and refreshes if it needs to. True if it changed anything. */
        fun takePlace(context: Context, item: DataItem): Boolean {
            if (item.uri.path != PATH) return false
            val map = DataMapItem.fromDataItem(item).dataMap
            val next = WearStore.Place(
                map.getDouble("lat"),
                map.getDouble("lon"),
                map.getString("name") ?: "",
                map.getString("unit") ?: "F",
                ForecastSource.valid(map.getString("source")),
            )
            val store = WearStore(context)
            if (store.place == next) return false
            val sameForecast = store.place?.let {
                it.latitude == next.latitude && it.longitude == next.longitude && it.source == next.source
            } == true
            store.place = next
            RefreshWorker.schedule(context)
            // A new unit or name only needs a redraw; a new spot or source needs a new forecast.
            if (sameForecast) RefreshWorker.redraw(context) else RefreshWorker.refreshNow(context)
            return true
        }
    }
}
