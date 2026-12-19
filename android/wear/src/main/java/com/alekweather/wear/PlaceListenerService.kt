package com.alekweather.wear

import android.content.Context
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataItem
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.WearableListenerService

/** Takes the place the phone app sends (WearSync.kt there) and fetches its forecast. */
class PlaceListenerService : WearableListenerService() {

    override fun onDataChanged(dataEvents: DataEventBuffer) {
        for (event in dataEvents) {
            if (event.type == DataEvent.TYPE_CHANGED) takePlace(applicationContext, event.dataItem)
        }
    }

    companion object {
        /** Keep in step with WearSync in the phone app. */
        const val PATH = "/alek/place"

        /** Stores the place in [item] and refreshes if it changed anything. */
        fun takePlace(context: Context, item: DataItem) {
            if (item.uri.path != PATH) return
            val map = DataMapItem.fromDataItem(item).dataMap
            val next = WearStore.Place(
                map.getDouble("lat"),
                map.getDouble("lon"),
                map.getString("name") ?: "",
                map.getString("unit") ?: "F",
            )
            val store = WearStore(context)
            if (store.place == next) return
            val sameSpot = store.place?.let { it.latitude == next.latitude && it.longitude == next.longitude } == true
            store.place = next
            RefreshWorker.schedule(context)
            // A new unit or name only needs a redraw; a new spot needs a new forecast.
            if (sameSpot) RefreshWorker.redraw(context) else RefreshWorker.refreshNow(context)
        }
    }
}
