package com.alekweather.wear

import android.content.Context
import com.alekweather.app.ForecastSource
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.abs

/** The place from the phone and the last reading, in SharedPreferences. */
class WearStore(context: Context) {
    private val prefs = context.getSharedPreferences("alek_wear", Context.MODE_PRIVATE)

    data class Place(val latitude: Double, val longitude: Double, val name: String, val unit: String, val source: String)

    var place: Place?
        get() {
            val lat = prefs.getString("lat", null)?.toDoubleOrNull() ?: return null
            val lon = prefs.getString("lon", null)?.toDoubleOrNull() ?: return null
            return Place(lat, lon, prefs.getString("name", "") ?: "", prefs.getString("unit", "F") ?: "F",
                ForecastSource.valid(prefs.getString("source", null)))
        }
        set(value) {
            val moved = value == null || place?.let { it.latitude != value.latitude || it.longitude != value.longitude } != false
            prefs.edit().apply {
                putString("lat", value?.latitude?.toString())
                putString("lon", value?.longitude?.toString())
                putString("name", value?.name)
                putString("unit", value?.unit)
                putString("source", value?.source)
                // A reading for the old place mustn't show under the new name.
                if (moved) remove("weather")
            }.apply()
        }

    var weather: WearWeather?
        get() = prefs.getString("weather", null)?.let { decode(it) }
        set(value) {
            prefs.edit().putString("weather", value?.let { encode(it) }).apply()
        }

    private fun encode(w: WearWeather): String = JSONObject()
        .put("t", w.tempF).put("c", w.code).put("d", w.isDay)
        .put("hi", if (w.highF.isNaN()) JSONObject.NULL else w.highF)
        .put("lo", if (w.lowF.isNaN()) JSONObject.NULL else w.lowF)
        .put("at", w.fetchedAt).put("src", w.source).put("phone", w.fromPhone).put("app", w.fromApp)
        .put(
            "h",
            JSONArray().apply {
                for (h in w.hours) {
                    put(
                        JSONObject().put("h", h.hour).put("t", h.tempF).put("c", h.code).put("d", h.isDay)
                            .put("p", h.pop ?: JSONObject.NULL),
                    )
                }
            },
        )
        .toString()

    /** Takes a reading the phone sent (WearSync.kt there). False if it isn't for this place, or is no newer. */
    fun takeReading(lat: Double, lon: Double, source: String, raw: String): Boolean {
        val place = place ?: return false
        if (abs(place.latitude - lat) > 1e-3 || abs(place.longitude - lon) > 1e-3 || place.source != source) return false
        val next = decode(raw)?.copy(source = source, fromPhone = true) ?: return false
        val held = weather
        if (held != null && held.source == source && (held.fetchedAt > next.fetchedAt || held == next)) return false
        weather = next
        return true
    }

    private fun decode(raw: String): WearWeather? = try {
        val o = JSONObject(raw)
        val hours = o.optJSONArray("h")
        WearWeather(
            o.getDouble("t"), o.optInt("c", -1), o.optBoolean("d", true),
            o.optDouble("hi"), o.optDouble("lo"),
            (0 until (hours?.length() ?: 0)).mapNotNull { i ->
                val h = hours!!.optJSONObject(i) ?: return@mapNotNull null
                Hour(
                    h.optInt("h"), h.optDouble("t"), h.optInt("c", -1), h.optBoolean("d", true),
                    if (h.isNull("p")) null else h.optInt("p"),
                )
            },
            o.optLong("at"),
            ForecastSource.valid(o.optString("src")),
            o.optBoolean("phone"),
            o.optBoolean("app"),
        )
    } catch (e: Exception) {
        null
    }
}
