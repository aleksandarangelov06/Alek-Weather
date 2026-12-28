package com.alekweather.app

import java.time.OffsetDateTime
import org.json.JSONObject

/**
 * The weather the nearest NWS stations see right now: rain, snow, fog, or nothing falling.
 * Mirrors walkReports, obsToWmoCode and classifyObs in useWeather.js.
 */
object StationWeather {
    /** [code]: what is there, as a WMO code. [dry]: a station says nothing is. */
    class Seen(val code: Int?, val dry: Boolean)

    class Weather(val kind: String, val intensity: String?)

    private const val MAX_TRIES = 3
    private const val HAIL_MIN = 15L
    private const val THUNDER_MIN = 25L
    private const val PRECIP_MIN = 45L
    private const val SLOW_MIN = 75L // snow, fog, and a dry report

    /** Null when no station near [lat], [lon] has a say. */
    fun near(stationsUrl: String, lat: Double, lon: Double, get: (String) -> String): Seen? {
        var dry = false
        var dryNow = false
        for (id in StationReading.ids(stationsUrl, lat, lon, get).take(MAX_TRIES)) {
            val obs = try {
                JSONObject(get(StationReading.reportUrl(id))).optJSONObject("properties")
            } catch (e: Exception) {
                null // try the next one
            } ?: continue
            val age = try {
                (System.currentTimeMillis() - OffsetDateTime.parse(obs.optString("timestamp")).toInstant().toEpochMilli()) / 60000
            } catch (e: Exception) {
                continue
            }
            val list = obs.optJSONArray("presentWeather")
            val weather = (0 until (list?.length() ?: 0)).mapNotNull { list?.optJSONObject(it) }
                .map { Weather(if (it.isNull("weather")) "" else it.optString("weather"), if (it.isNull("intensity")) null else it.optString("intensity")) }
            val text = if (obs.isNull("textDescription")) "" else obs.optString("textDescription")
            // Rain at a farther station isn't rain here when a nearer one is dry.
            if (!dryNow) codeAt(age, weather, text)?.let { return Seen(it, dry) }
            if (isDry(age, weather, text)) {
                dry = true
                dryNow = dryNow || age <= PRECIP_MIN
            }
        }
        return if (dry) Seen(null, true) else null
    }

    fun codeAt(ageMin: Long, weather: List<Weather>, text: String): Int? {
        if (ageMin < 0) return null
        val code = classify(weather, text, thunder = ageMin <= THUNDER_MIN, hail = ageMin <= HAIL_MIN) ?: return null
        val limit = if (code == 45 || code == 68 || code in 71..77) SLOW_MIN else PRECIP_MIN
        return code.takeIf { ageMin <= limit }
    }

    fun isDry(ageMin: Long, weather: List<Weather>, text: String): Boolean =
        ageMin in 0..SLOW_MIN && (text.isNotEmpty() || weather.isNotEmpty()) && classify(weather, text, thunder = true) == null

    private fun classify(weather: List<Weather>, description: String, thunder: Boolean, hail: Boolean = thunder): Int? {
        fun find(kind: String) = weather.firstOrNull { kind in it.kind }
        fun grade(intensity: String?, light: Int, moderate: Int, heavy: Int) =
            when (intensity) { "heavy" -> heavy; "light" -> light; else -> moderate }
        if (hail && find("hail") != null) return 97
        if (thunder && find("thunder") != null) return 95
        if (find("freezing_rain") != null || find("freezing_drizzle") != null) return 67
        if (find("ice_pellets") != null) return 77
        if (find("snow") != null && find("rain") != null) return 68
        find("snow")?.let { return grade(it.intensity, 71, 73, 75) }
        find("rain")?.let { return grade(it.intensity, 61, 63, 65) }
        if (find("drizzle") != null) return 53
        if (find("fog") != null) return 45
        // The list is often empty; the summary says the same in words.
        val text = description.lowercase()
        val intensity = if ("heavy" in text) "heavy" else if ("light" in text) "light" else null
        return when {
            hail && Regex("\\bhail\\b") in text -> 97
            thunder && "thunderstorm" in text -> 95
            "freezing" in text -> 67
            "ice pellets" in text || "sleet" in text -> 77
            "snow" in text && "rain" in text -> 68
            "snow" in text -> grade(intensity, 71, 73, 75)
            "rain" in text || "shower" in text -> grade(intensity, 61, 63, 65)
            "drizzle" in text -> 53
            "fog" in text || "mist" in text -> 45
            else -> null
        }
    }
}
