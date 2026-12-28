package com.alekweather.app

import java.time.OffsetDateTime
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import org.json.JSONArray
import org.json.JSONObject

/**
 * The sky, haze and fog over a place from the stations around it. A port of stampSky, hazeNow and
 * stampFog (useWeather.js) and sightFrom (sight.js), without its memory of faulty sensors.
 */
object StationSky {
    const val AROUND_KM = 60.0
    const val DAMP_HUMIDITY = 90.0
    private const val MAX_AGE_MS = 75 * 60 * 1000L
    private const val VISIBILITY_CAP_M = 16000.0
    private const val FOG_SIGHT_M = 3219.0
    private const val OWN_WORD_KM = 8.0
    private const val LEAST_KM = 5.0
    private const val LEAST_SEEN_M = 160.0
    private const val SATURATED_HUMIDITY = 97.0
    private const val FOG = 45

    /** Sky amounts in reports: the code they show as, and the least and most cloud cover (%). */
    private val SKY = mapOf(
        "CLR" to Triple(0, 0, 12), "SKC" to Triple(0, 0, 12), "FEW" to Triple(1, 13, 31), "SCT" to Triple(2, 32, 56),
        "BKN" to Triple(3, 57, 94), "OVC" to Triple(3, 95, 100), "VV" to Triple(3, 95, 100),
    )
    private val CEILING = setOf("BKN", "OVC", "VV")
    private val AIR = linkedMapOf("smoke" to 4, "haze" to 5, "dust" to 6)

    fun isFresh(obs: JSONObject): Boolean = try {
        System.currentTimeMillis() - OffsetDateTime.parse(obs.optString("timestamp")).toInstant().toEpochMilli() in 0..MAX_AGE_MS
    } catch (e: Exception) {
        false
    }

    private fun layers(obs: JSONObject) = obs.optJSONArray("cloudLayers").objects()

    private fun skyOf(obs: JSONObject): Triple<Int, Int, Int>? = layers(obs).mapNotNull { SKY[it.optString("amount")] }.maxByOrNull { it.second }

    /** [reports]: nearest first. Sets `sky_code`, which also stands wherever nothing turns out to fall. */
    fun stamp(current: JSONObject, reports: List<JSONObject>) {
        val cover = current.optDouble("cloud_cover")
        val hour = if (current.isNull("forecast_hour_code")) null else current.optInt("forecast_hour_code")
        val nws = current.optBoolean("nws_hourly")
        val seen = reports.firstOrNull { isFresh(it) && skyOf(it) != null }?.let(::skyOf)
        // A gap passing over the sensor reads as scattered cloud: where the forecast is covered, it stays so.
        val covered = (nws && hour == 3) || cover >= 85
        var sky = when {
            seen != null && seen.first == 2 && covered -> 3
            seen != null -> {
                current.put("cloud_cover", min(seen.third.toDouble(), max(seen.second.toDouble(), if (cover.isNaN()) 0.0 else cover)))
                seen.first
            }
            nws && hour != null -> if (ForecastSource.isWet(hour)) SettledForecast.skyFor(cover) else hour
            else -> null
        }
        haze(reports, hour.takeIf { nws })?.let { sky = it }
        val code = sky ?: return
        current.put("sky_code", code)
        dryNow(current, code)
    }

    private fun haze(reports: List<JSONObject>, hour: Int?): Int? {
        val near = reports.firstOrNull(::isFresh)
        val weather = near?.optJSONArray("presentWeather").objects().map { it.optString("weather") }
        AIR.entries.firstOrNull { (name, _) -> weather.any { name in it } }?.let { return it.value }
        val clear = near != null && (StationReading.value(near, "visibility") ?: 0.0) >= VISIBILITY_CAP_M
        return hour?.takeIf { it in 4..6 && !clear }
    }

    /** One station's view: [baseM] is the lowest cloud that covers most of the sky. */
    class Sight(val km: Double, val seenM: Double?, val humidity: Double?, val baseM: Double)

    /** [around]: the reports out to [AROUND_KM], nearest first, that hold for the place. */
    fun stampFog(current: JSONObject, around: List<Pair<Double, JSONObject>>) {
        val meters = sight(around.map { (km, obs) ->
            Sight(
                km, StationReading.value(obs, "visibility"), StationReading.value(obs, "relativeHumidity"),
                layers(obs).filter { it.optString("amount") in CEILING }
                    .mapNotNull { it.optJSONObject("base")?.optDouble("value")?.takeIf { m -> m.isFinite() } }
                    .minOrNull() ?: Double.POSITIVE_INFINITY,
            )
        }) ?: return
        if (meters > FOG_SIGHT_M) return
        current.put("sky_code", FOG)
        dryNow(current, FOG)
    }

    /** How far you can see, in meters. One close station speaks for the place alone. */
    fun sight(stations: List<Sight>): Double? {
        val read = stations.mapNotNull { s -> s.seenM?.let { s.km to min(it, lowCloud(s)) } }
        val (km, own) = read.firstOrNull() ?: return null
        if (km <= OWN_WORD_KM) return own
        val weights = read.sumOf { 1 / max(it.first, LEAST_KM) }
        return exp(read.sumOf { ln(max(it.second, LEAST_SEEN_M)) / max(it.first, LEAST_KM) } / weights)
    }

    /** Cloud this low over saturated air is fog or nearly so, whatever the sensor says. */
    private fun lowCloud(s: Sight): Double = when {
        (s.humidity ?: 0.0) < SATURATED_HUMIDITY -> Double.POSITIVE_INFINITY
        s.baseM <= 62 -> 1609.0
        s.baseM <= 93 -> FOG_SIGHT_M
        else -> Double.POSITIVE_INFINITY
    }

    private fun dryNow(current: JSONObject, sky: Int) {
        if (current.optBoolean("weather_code_confirmed") || current.isNull("weather_code")) return
        if (!ForecastSource.isWet(current.optInt("weather_code"))) current.put("weather_code", sky)
    }

    private fun JSONArray?.objects(): List<JSONObject> = (0 until (this?.length() ?: 0)).mapNotNull { this?.optJSONObject(it) }
}
