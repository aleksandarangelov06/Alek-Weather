package com.alekweather.app

import android.content.Context
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import org.json.JSONArray
import org.json.JSONObject

/**
 * Hands the watch app (the :wear module) the place the widgets and notifications follow,
 * through the Wear OS Data Layer, and the reading the widgets show. The watch only fetches for
 * itself once that has grown old.
 *
 * Needs Google Play services and a paired watch with the watch app installed, signed with
 * the same key. Without them the put fails quietly and nothing else changes.
 */
object WearSync {
    /** Keep both in step with PlaceListenerService in the :wear module. */
    private const val PATH = "/alek/place"
    private const val READING_PATH = "/alek/reading"

    fun push(context: Context, latitude: Double?, longitude: Double?, name: String?, unit: String, source: String) {
        if (latitude == null || longitude == null) return
        try {
            val request = PutDataMapRequest.create(PATH).apply {
                dataMap.putDouble("lat", latitude)
                dataMap.putDouble("lon", longitude)
                dataMap.putString("name", name ?: "")
                dataMap.putString("unit", unit)
                dataMap.putString("source", source)
            }.asPutDataRequest().setUrgent()
            // The Data Layer only tells the watch when the contents differ.
            Wearable.getDataClient(context).putDataItem(request).addOnFailureListener { }
        } catch (e: Exception) {
            // No Play services on this phone.
        }
    }

    /** What the widgets show now, in the form WearStore keeps it. */
    fun pushReading(context: Context) {
        try {
            val held = WidgetData.cache(context) ?: return
            val now = WidgetSnapshot.from(held)?.takeIf { it.age == null } ?: return
            val request = PutDataMapRequest.create(READING_PATH).apply {
                dataMap.putDouble("lat", held.getDouble("lat"))
                dataMap.putDouble("lon", held.getDouble("lon"))
                dataMap.putString("source", held.optString("source"))
                dataMap.putString("reading", encode(now, held.getLong("fetchedAt"), held.optBoolean("app")).toString())
            }.asPutDataRequest().setUrgent()
            Wearable.getDataClient(context).putDataItem(request).addOnFailureListener { }
        } catch (e: Exception) {
            // No Play services on this phone.
        }
    }

    internal fun encode(now: WidgetSnapshot, fetchedAt: Long, app: Boolean): JSONObject {
        val hours = JSONArray()
        // The first is now.
        for (h in now.hours.drop(1).take(WATCH_HOURS)) {
            hours.put(
                JSONObject().put("h", h.time?.hour ?: continue).put("t", h.tempF).put("c", h.code).put("d", h.isDay)
                    .put("p", h.pop ?: JSONObject.NULL),
            )
        }
        return JSONObject()
            .put("t", now.tempF).put("c", now.code).put("d", now.isDay)
            .put("hi", now.hiF ?: JSONObject.NULL).put("lo", now.loF ?: JSONObject.NULL)
            .put("at", fetchedAt).put("app", app).put("h", hours)
    }

    /** As many as the watch's tile has room for (Forecast.HOURS_AHEAD there). */
    private const val WATCH_HOURS = 4
}
