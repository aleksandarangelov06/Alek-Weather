package com.alekweather.wear

import android.content.Context
import com.alekweather.app.ForecastSource
import com.alekweather.app.SettledForecast
import java.net.HttpURLConnection
import java.net.URL
import java.time.LocalDateTime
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
    /** Settings > Sources on the phone, when this was made. */
    val source: String = ForecastSource.AUTO,
    /** The phone sent it, so it is what the widgets show. */
    val fromPhone: Boolean = false,
    /** The phone's app itself had it on screen, radar included. */
    val fromApp: Boolean = false,
) {
    val label: String get() = Conditions.label(code)
}

/**
 * The watch's own forecast for the place the phone sent, for when the phone hasn't sent a
 * reading lately. Made by the phone's rules, from the same source (SettledForecast.kt); only
 * the radar is missing.
 */
object Forecast {
    private const val RADAR_HOLDS_MS = 10 * 60 * 1000L

    /** How many hours after the current one the tile shows. */
    const val HOURS_AHEAD = 4

    /** Fetches and stores a new reading. False if there's no place yet or the fetch failed. */
    fun refresh(context: Context): Boolean {
        val store = WearStore(context)
        val place = store.place ?: return false
        val startedAt = System.currentTimeMillis()
        val nws = { url: String -> httpGet(url, NWS_TIMEOUT_MS) }
        val alerts = try {
            SettledForecast.nwsAlerts(place.latitude, place.longitude, nws)
        } catch (e: Exception) {
            null
        }
        val data = try {
            SettledForecast.fetch(place.latitude, place.longitude, place.source, alerts, grid = false, openMeteo = { httpGet(it) }, nws = nws)
        } catch (e: Exception) {
            return false
        }
        val now = System.currentTimeMillis()
        val weather = try {
            parse(data, now)
        } catch (e: Exception) {
            null
        } ?: return false
        // The phone's settings changed, or its reading came, while this was out.
        val held = store.weather
        if (store.place?.let { it.latitude == place.latitude && it.longitude == place.longitude && it.source == place.source } != true) return false
        if (held != null && held.source == place.source && held.fetchedAt >= startedAt) return true
        // What the app's radar saw a few minutes ago still holds.
        val seen = held?.takeIf { it.fromApp && it.source == place.source && now - it.fetchedAt < RADAR_HOLDS_MS }
        store.weather = weather.copy(code = seen?.code ?: weather.code, source = place.source)
        return true
    }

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
            // The tile shows the hours after this one.
            val thisHour = LocalDateTime.now(SettledForecast.zoneOf(data)).toString().take(13)
            for (i in 0 until times.length()) {
                if (hours.size == HOURS_AHEAD) break
                if (times.optString(i).take(13) <= thisHour) continue
                val h = times.optString(i).substring(11, 13).toIntOrNull() ?: continue
                val t = temps?.optDouble(i) ?: Double.NaN
                if (t.isNaN()) continue
                val pop = if (pops == null || pops.isNull(i)) null else pops.optInt(i)
                val code = codes?.optInt(i, -1) ?: -1
                hours.add(Hour(h, t, code, (days?.optInt(i, 1) ?: 1) == 1, pop))
            }
        }
        return WearWeather(
            temp,
            current.optInt("weather_code", -1),
            current.optInt("is_day", 1) == 1,
            high,
            low,
            hours,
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
