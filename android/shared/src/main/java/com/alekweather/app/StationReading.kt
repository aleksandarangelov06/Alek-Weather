package com.alekweather.app

import java.time.OffsetDateTime
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import org.json.JSONObject

/**
 * What the nearest NWS station measured, in °F. Mirrors readingStation and
 * stampStationReading in useWeather.js.
 */
data class StationReading(val tempF: Double, val feelsF: Double, val dewF: Double?, val humidity: Double?) {
    companion object {
        const val MAX_KM = 16.0
        private const val MAX_CLIMB_M = 150.0
        private const val MAX_AGE_MS = 75 * 60 * 1000L
        const val MAX_TRIES = 3
        private val BAD_QC = setOf("X", "Q", "B") // rejected, questioned, bad

        /** Null when no station near [lat], [lon] has a current reading. [elevation] is the place's, in meters. */
        fun near(stationsUrl: String, lat: Double, lon: Double, elevation: Double, get: (String) -> String): StationReading? {
            for (id in ids(stationsUrl, lat, lon, get).take(MAX_TRIES)) {
                val reading = try {
                    JSONObject(get(reportUrl(id))).optJSONObject("properties")?.let { read(it, elevation) }
                } catch (e: Exception) {
                    null // try the next one
                }
                if (reading != null) return reading
            }
            return null
        }

        /** The stations close enough to speak for the place, nearest first. */
        fun ids(stationsUrl: String, lat: Double, lon: Double, get: (String) -> String): List<String> =
            around(stationsUrl, lat, lon, get).filter { it.second <= MAX_KM }.map { it.first }

        /** The stations out to [StationSky.AROUND_KM] with how far each is, nearest first. */
        fun around(stationsUrl: String, lat: Double, lon: Double, get: (String) -> String): List<Pair<String, Double>> {
            if (stationsUrl.isEmpty()) return emptyList()
            val stations = JSONObject(get("$stationsUrl?limit=8")).optJSONArray("features") ?: return emptyList()
            return (0 until stations.length()).mapNotNull { stations.optJSONObject(it) }.mapNotNull { station ->
                val at = station.optJSONObject("geometry")?.optJSONArray("coordinates") ?: return@mapNotNull null
                val id = station.optJSONObject("properties")?.optString("stationIdentifier").orEmpty()
                if (id.isEmpty()) null else id to km(lat, lon, at.optDouble(1), at.optDouble(0))
            }.filter { it.second <= StationSky.AROUND_KM }.sortedBy { it.second }
        }

        fun reportUrl(id: String) = "https://api.weather.gov/stations/$id/observations/latest"

        /** Whether a report is current, and its station about as high as the place. */
        fun holds(obs: JSONObject, elevation: Double): Boolean = try {
            read(obs, elevation) != null
        } catch (e: Exception) {
            false
        }

        private fun read(obs: JSONObject, elevation: Double): StationReading? {
            val at = OffsetDateTime.parse(obs.optString("timestamp")).toInstant().toEpochMilli()
            if (System.currentTimeMillis() - at !in 0..MAX_AGE_MS) return null
            val height = obs.optJSONObject("elevation")?.optDouble("value") ?: Double.NaN
            // False when either is NaN: an unknown height doesn't rule a station out.
            if (abs(height - elevation) > MAX_CLIMB_M) return null
            val temp = value(obs, "temperature") ?: return null
            return StationReading(
                tempF = toF(temp),
                feelsF = toF(value(obs, "windChill") ?: value(obs, "heatIndex") ?: temp),
                dewF = value(obs, "dewpoint")?.let(::toF),
                humidity = value(obs, "relativeHumidity"),
            )
        }

        /** A report's measurement, unless the NWS doubts it. */
        fun value(obs: JSONObject, name: String): Double? {
            val q = obs.optJSONObject(name) ?: return null
            if (q.optString("qualityControl") in BAD_QC) return null
            return q.optDouble("value").takeIf { it.isFinite() }
        }

        private fun toF(c: Double) = c * 9 / 5 + 32

        private fun km(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double =
            hypot((lon2 - lon1) * cos((lat1 + lat2) / 2 * PI / 180), lat2 - lat1) * 111.32
    }
}
