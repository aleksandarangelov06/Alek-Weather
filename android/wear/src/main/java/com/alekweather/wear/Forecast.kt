package com.alekweather.wear

import android.content.Context
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import kotlin.math.roundToInt
import org.json.JSONObject

/** One hour ahead, in the place's local time. */
data class Hour(val hour: Int, val tempF: Double, val code: Int, val isDay: Boolean, val pop: Int?)

/** What the tile, the complication and the app show. Temperatures are kept in °F. */
data class WearWeather(
    val tempF: Double,
    val code: Int,
    val isDay: Boolean,
    val highF: Double,
    val lowF: Double,
    val hours: List<Hour>,
    val fetchedAt: Long,
) {
    val label: String get() = Conditions.label(code)
}

/**
 * The watch's own forecast for the place the phone sent: Open-Meteo, with the nearest
 * station's temperature over the current one in the US. The phone's radar and condition
 * checks don't run here, so the watch can disagree with the app about the sky or rain
 * right now. It's a glance, and says when it was fetched.
 */
object Forecast {
    private const val URL_BASE = "https://api.open-meteo.com/v1/forecast"

    private const val POINTS_URL = "https://api.weather.gov/points"

    /** Under this chance a wet hour shows as cloud; see DRY_POP in weatherCodes.js. */
    private const val DRY_POP = 15
    private const val OVERCAST = 3

    /** How many hours after the current one the tile shows. */
    const val HOURS_AHEAD = 4

    /** Fetches and stores a new reading. False if there's no place yet or the fetch failed. */
    fun refresh(context: Context): Boolean {
        val store = WearStore(context)
        val place = store.place ?: return false
        val body = try {
            httpGet(url(place.latitude, place.longitude))
        } catch (e: Exception) {
            return false
        }
        val data = try {
            JSONObject(body)
        } catch (e: Exception) {
            return false
        }
        val weather = try {
            parse(data, System.currentTimeMillis())
        } catch (e: Exception) {
            null
        } ?: return false
        val measured = measuredTemp(place.latitude, place.longitude, data.optDouble("elevation"))
        store.weather = if (measured != null) weather.copy(tempF = measured) else weather
        return true
    }

    /** The nearest station's temperature; null outside the US or when the NWS doesn't answer. */
    private fun measuredTemp(lat: Double, lon: Double, elevation: Double): Double? = try {
        val get = { url: String -> httpGet(url, NWS_TIMEOUT_MS) }
        val point = "%.4f,%.4f".format(Locale.US, lat, lon)
        val stations = JSONObject(get("$POINTS_URL/$point")).optJSONObject("properties")?.optString("observationStations")
        if (stations.isNullOrEmpty()) null else StationReading.near(stations, lat, lon, elevation, get)?.tempF
    } catch (e: Exception) {
        null
    }

    private fun url(lat: Double, lon: Double): String =
        "$URL_BASE?latitude=$lat&longitude=$lon" +
            "&current=temperature_2m,weather_code,is_day" +
            "&hourly=temperature_2m,weather_code,is_day,precipitation_probability" +
            "&daily=temperature_2m_max,temperature_2m_min" +
            "&temperature_unit=fahrenheit&timezone=auto&forecast_days=2&forecast_hours=${HOURS_AHEAD + 1}"

    fun parse(data: JSONObject, fetchedAt: Long): WearWeather? {
        val current = data.optJSONObject("current") ?: return null
        val temp = current.optDouble("temperature_2m")
        if (temp.isNaN()) return null
        val daily = data.optJSONObject("daily")
        val high = daily?.optJSONArray("temperature_2m_max")?.optDouble(0) ?: Double.NaN
        val low = daily?.optJSONArray("temperature_2m_min")?.optDouble(0) ?: Double.NaN

        val hours = mutableListOf<Hour>()
        val hourly = data.optJSONObject("hourly")
        val times = hourly?.optJSONArray("time")
        if (hourly != null && times != null) {
            val temps = hourly.optJSONArray("temperature_2m")
            val codes = hourly.optJSONArray("weather_code")
            val days = hourly.optJSONArray("is_day")
            val pops = hourly.optJSONArray("precipitation_probability")
            // forecast_hours starts at the current hour; the tile shows the ones after it.
            for (i in 1 until times.length()) {
                val h = times.optString(i).substring(11, 13).toIntOrNull() ?: continue
                val t = temps?.optDouble(i) ?: Double.NaN
                if (t.isNaN()) continue
                val pop = if (pops == null || pops.isNull(i)) null else pops.optInt(i)
                val code = codes?.optInt(i, -1) ?: -1
                // Codes from 51 up are rain, snow and storms.
                val shown = if (code >= 51 && pop != null && pop < DRY_POP) OVERCAST else code
                hours.add(Hour(h, t, shown, (days?.optInt(i, 1) ?: 1) == 1, pop))
            }
        }
        return WearWeather(
            temp,
            current.optInt("weather_code", -1),
            current.optInt("is_day", 1) == 1,
            high,
            low,
            hours.take(HOURS_AHEAD),
            fetchedAt,
        )
    }

    /** 52.4 -> "52°", converted for "C". */
    fun temp(fahrenheit: Double, unit: String): String {
        if (fahrenheit.isNaN()) return "--"
        val v = if (unit == "C") (fahrenheit - 32) * 5 / 9 else fahrenheit
        return "${v.roundToInt()}°"
    }

    /** 15 -> "3PM". */
    fun hourLabel(hour: Int): String {
        val h12 = if (hour % 12 == 0) 12 else hour % 12
        return "$h12${if (hour < 12) "AM" else "PM"}"
    }

    private const val TIMEOUT_MS = 15000
    private const val NWS_TIMEOUT_MS = 6000

    private fun httpGet(url: String, timeoutMs: Int = TIMEOUT_MS): String {
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = timeoutMs
            readTimeout = timeoutMs
            setRequestProperty("User-Agent", "AlekWeather-Wear")
        }
        try {
            if (conn.responseCode !in 200..299) throw java.io.IOException("HTTP ${conn.responseCode}")
            return conn.inputStream.bufferedReader().use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }
}
