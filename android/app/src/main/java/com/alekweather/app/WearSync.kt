package com.alekweather.app

import android.content.Context
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable

/**
 * Hands the watch app (the :wear module) the place the widgets and notifications follow,
 * through the Wear OS Data Layer. The watch fetches its own forecast for it.
 *
 * Needs Google Play services and a paired watch with the watch app installed, signed with
 * the same key. Without them the put fails quietly and nothing else changes.
 */
object WearSync {
    /** Keep in step with PlaceListenerService in the :wear module. */
    private const val PATH = "/alek/place"

    fun push(context: Context, latitude: Double?, longitude: Double?, name: String?, unit: String) {
        if (latitude == null || longitude == null) return
        try {
            val request = PutDataMapRequest.create(PATH).apply {
                dataMap.putDouble("lat", latitude)
                dataMap.putDouble("lon", longitude)
                dataMap.putString("name", name ?: "")
                dataMap.putString("unit", unit)
            }.asPutDataRequest().setUrgent()
            // The Data Layer only tells the watch when the contents differ.
            Wearable.getDataClient(context).putDataItem(request).addOnFailureListener { }
        } catch (e: Exception) {
            // No Play services on this phone.
        }
    }
}
