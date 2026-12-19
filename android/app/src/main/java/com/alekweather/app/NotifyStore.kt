package com.alekweather.app

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

class NotifyStore(context: Context) {
    private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    companion object {
        const val PREFS = "alek_notif"

        private const val KEY_ENABLED = "enabled"
        private const val KEY_TYPES = "types"
        private const val KEY_LAT = "lat"
        private const val KEY_LON = "lon"
        private const val KEY_UNIT = "unit"
        private const val KEY_PLACE = "place"
        private const val KEY_WIND_UNIT = "unit_wind"
        private const val KEY_PRESSURE_UNIT = "unit_pressure"
        private const val KEY_SEEN_ALERTS = "seen_alerts"
        private const val KEY_NOTIFIED_DATES = "notified_dates"
        private const val KEY_SUMMARY_AT = "summary_at"
        private const val KEY_ALERT_THREADS = "alert_threads"
        private const val KEY_RAIN_EVENT = "rain_event"
        private const val KEY_SOON_START = "soon_start"

        /** Matches the web side's cap on remembered alert ids. */
        private const val SEEN_ALERTS_CAP = 200
    }

    val enabled: Boolean get() = prefs.getBoolean(KEY_ENABLED, false)

    /** "rain", "soon", "alerts", "tomorrow": the per-type toggles from Settings. */
    val types: Set<String>
        get() = prefs.getStringSet(KEY_TYPES, emptySet()) ?: emptySet()

    /** Null until the page has synced a location at least once. */
    val latitude: Double? get() = prefs.getString(KEY_LAT, null)?.toDoubleOrNull()
    val longitude: Double? get() = prefs.getString(KEY_LON, null)?.toDoubleOrNull()

    /** When tomorrow's summary goes out, in minutes after midnight on the phone's clock. */
    val summaryAt: Int
        get() = NotifyLogic.clampSummaryAt(prefs.getInt(KEY_SUMMARY_AT, NotifyLogic.DEFAULT_SUMMARY_AT))

    /** "F" or "C"; forecasts are always fetched in F and converted for display. */
    val unit: String get() = prefs.getString(KEY_UNIT, "F") ?: "F"

    /** The notification place's name, for the widgets' place line. */
    val placeName: String? get() = prefs.getString(KEY_PLACE, null)

    class Units(val temp: String, val wind: String, val pressure: String)

    val units: Units
        get() {
            val temp = unit
            val metric = temp == "C"
            return Units(
                temp,
                prefs.getString(KEY_WIND_UNIT, null) ?: if (metric) "kmh" else "mph",
                prefs.getString(KEY_PRESSURE_UNIT, null) ?: if (metric) "hPa" else "inHg",
            )
        }

    fun saveSettings(
        enabled: Boolean,
        types: Set<String>,
        latitude: Double?,
        longitude: Double?,
        unit: String,
        placeName: String? = this.placeName,
        windUnit: String? = null,
        pressureUnit: String? = null,
        summaryAt: Int = this.summaryAt,
    ) {
        prefs.edit()
            .putBoolean(KEY_ENABLED, enabled)
            .putStringSet(KEY_TYPES, types)
            .putString(KEY_LAT, latitude?.toString())
            .putString(KEY_LON, longitude?.toString())
            .putString(KEY_UNIT, unit)
            .putString(KEY_PLACE, placeName)
            .putString(KEY_WIND_UNIT, windUnit)
            .putString(KEY_PRESSURE_UNIT, pressureUnit)
            .putInt(KEY_SUMMARY_AT, NotifyLogic.clampSummaryAt(summaryAt))
            .apply()
    }

    fun seenAlertIds(): Set<String> {
        val raw = prefs.getString(KEY_SEEN_ALERTS, null) ?: return emptySet()
        return try {
            val arr = JSONArray(raw)
            (0 until arr.length()).mapNotNull { arr.optString(it).ifEmpty { null } }.toSet()
        } catch (e: org.json.JSONException) {
            emptySet()
        }
    }

    fun markAlertsSeen(ids: Collection<String>) {
        if (ids.isEmpty()) return
        val merged = (seenAlertIds() + ids).toList().takeLast(SEEN_ALERTS_CAP)
        prefs.edit().putString(KEY_SEEN_ALERTS, JSONArray(merged).toString()).apply()
    }

    /**
     * The notification an alert was posted under. Updates and cancellations reference the
     * alert they replace, and take over its [tag] so the tray holds one notification per thread.
     */
    class AlertThread(val id: String, val tag: String, val event: String, val rank: Int)

    fun alertThread(id: String): AlertThread? = alertThreads().firstOrNull { it.id == id }

    fun rememberAlertThreads(threads: Collection<AlertThread>) {
        if (threads.isEmpty()) return
        val ids = threads.map { it.id }.toSet()
        val merged = (alertThreads().filter { it.id !in ids } + threads).takeLast(SEEN_ALERTS_CAP)
        val arr = JSONArray()
        for (t in merged) {
            arr.put(JSONObject().put("id", t.id).put("tag", t.tag).put("event", t.event).put("rank", t.rank))
        }
        prefs.edit().putString(KEY_ALERT_THREADS, arr.toString()).apply()
    }

    private fun alertThreads(): List<AlertThread> {
        val raw = prefs.getString(KEY_ALERT_THREADS, null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            (0 until arr.length()).mapNotNull { i ->
                val o = arr.optJSONObject(i) ?: return@mapNotNull null
                val id = o.optString("id").ifEmpty { return@mapNotNull null }
                AlertThread(id, o.optString("tag").ifEmpty { id }, o.optString("event"), o.optInt("rank"))
            }
        } catch (e: org.json.JSONException) {
            emptyList()
        }
    }

    /** The wet spell last notified about (see [NotifyLogic.rainDecision]). */
    var rainEvent: NotifyLogic.RainEvent?
        get() = NotifyLogic.decodeRain(prefs.getString(KEY_RAIN_EVENT, null))
        set(value) {
            prefs.edit().putString(KEY_RAIN_EVENT, value?.encode()).apply()
        }

    /** The start of the rain last notified as starting soon, in the place's local time. */
    var soonStart: java.time.LocalDateTime?
        get() = prefs.getString(KEY_SOON_START, null)?.let {
            try {
                java.time.LocalDateTime.parse(it)
            } catch (e: java.time.format.DateTimeParseException) {
                null
            }
        }
        set(value) {
            prefs.edit().putString(KEY_SOON_START, value?.toString()).apply()
        }

    /** The local date ("YYYY-MM-DD") this type last fired on, or null. */
    fun notifiedDate(type: String): String? = notifiedDates().optString(type).ifEmpty { null }

    fun markNotifiedDate(type: String, date: String) {
        val dates = notifiedDates().put(type, date)
        prefs.edit().putString(KEY_NOTIFIED_DATES, dates.toString()).apply()
    }

    private fun notifiedDates(): JSONObject {
        val raw = prefs.getString(KEY_NOTIFIED_DATES, null) ?: return JSONObject()
        return try {
            JSONObject(raw)
        } catch (e: org.json.JSONException) {
            JSONObject()
        }
    }
}
