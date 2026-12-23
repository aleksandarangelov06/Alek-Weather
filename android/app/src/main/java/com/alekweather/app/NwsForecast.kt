package com.alekweather.app

import java.net.URI
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.time.ZoneId
import java.util.Locale
import org.json.JSONArray
import org.json.JSONObject

object NwsForecast {

    /** With [measured], the nearest station's temperature goes over the current one too. */
    fun overlay(
        data: JSONObject, lat: Double, lon: Double, zone: ZoneId, measured: Boolean = false, get: (String) -> String,
    ): Boolean {
        val point = "%.4f,%.4f".format(Locale.US, lat, lon)
        val props = JSONObject(get("$POINTS_URL/$point")).optJSONObject("properties") ?: return false

        val hourly = data.optJSONObject("hourly")
        var mergedHourly = false
        val hourlyUrl = props.optString("forecastHourly").ifEmpty { null }
        if (hourly != null && hourlyUrl != null) {
            try {
                periodsOf(get(hourlyUrl))?.let { mergeHourly(hourly, it, zone); mergedHourly = true }
            } catch (e: Exception) {
                // Keep Open-Meteo's hourly.
            }
        }

        val daily = data.optJSONObject("daily")
        val forecastUrl = props.optString("forecast").ifEmpty { null }
        if (daily != null && forecastUrl != null) {
            try {
                periodsOf(get(forecastUrl))?.let { mergeDaily(daily, it, zone) }
            } catch (e: Exception) {
                // Keep Open-Meteo's daily.
            }
        }

        if (mergedHourly && daily != null && hourly != null) alignDailyCodes(daily, hourly, zone)
        if (measured) {
            try {
                stampStation(data, props.optString("observationStations"), lat, lon, zone, get)
            } catch (e: Exception) {
                // Keep the forecast's current temperature.
            }
        }
        return mergedHourly
    }

    private fun stampStation(
        data: JSONObject, stationsUrl: String, lat: Double, lon: Double, zone: ZoneId, get: (String) -> String,
    ) {
        val current = data.optJSONObject("current") ?: return
        if (stationsUrl.isEmpty()) return
        val reading = StationReading.near(stationsUrl, lat, lon, data.optDouble("elevation"), get) ?: return
        current.put("temperature_2m", reading.tempF).put("apparent_temperature", reading.feelsF)
        reading.humidity?.let { current.put("relative_humidity_2m", it) }
        // The widgets read the dew point from this hour's slot.
        val hourly = data.optJSONObject("hourly")
        val dew = hourly?.optJSONArray("dew_point_2m")
        val times = hourly?.optJSONArray("time")
        if (reading.dewF == null || dew == null || times == null) return
        val now = LocalDateTime.now(zone).toString().take(13)
        for (i in 0 until times.length()) if (times.optString(i).startsWith(now)) dew.put(i, reading.dewF)
    }

    private fun periodsOf(body: String): JSONArray? =
        JSONObject(body).optJSONObject("properties")?.optJSONArray("periods")?.takeIf { it.length() > 0 }

    private fun mergeHourly(hourly: JSONObject, periods: JSONArray, zone: ZoneId) {
        val times = hourly.optJSONArray("time") ?: return
        val codes = hourly.optJSONArray("weather_code") ?: return
        val probs = hourly.optJSONArray("precipitation_probability")

        val codeByHour = HashMap<String, Int>()
        val probByHour = HashMap<String, Int>()
        for (i in 0 until periods.length()) {
            val p = periods.optJSONObject(i) ?: continue
            val key = hourKey(p.optString("startTime"), zone) ?: continue
            periodIcon(p)?.let { codeByHour[key] = ICON_TO_WMO[it] ?: OVERCAST }
            p.optJSONObject("probabilityOfPrecipitation")?.let {
                if (!it.isNull("value")) probByHour[key] = it.optInt("value")
            }
        }

        for (i in 0 until times.length()) {
            // Open-Meteo hourly timestamps are already local ("2026-08-08T13:00").
            val key = times.optString(i).take(13) + ":00"
            codeByHour[key]?.let { codes.put(i, it) }
            if (probs != null) probByHour[key]?.let { probs.put(i, it) }
        }
    }

    private fun mergeDaily(daily: JSONObject, periods: JSONArray, zone: ZoneId) {
        val dates = daily.optJSONArray("time") ?: return
        val codes = daily.optJSONArray("weather_code")
        val highs = daily.optJSONArray("temperature_2m_max")
        val lows = daily.optJSONArray("temperature_2m_min")

        // NWS gives day/night period pairs; group them by local calendar date.
        val dayIcon = HashMap<String, String>()
        val nightIcon = HashMap<String, String>()
        val dayTemp = HashMap<String, Int>()
        val nightTemp = HashMap<String, Int>()
        for (i in 0 until periods.length()) {
            val p = periods.optJSONObject(i) ?: continue
            val date = dateKey(p.optString("startTime"), zone) ?: continue
            val icon = periodIcon(p)
            val temp = if (p.isNull("temperature")) null else p.optInt("temperature")
            if (p.optBoolean("isDaytime")) {
                if (icon != null) dayIcon[date] = icon
                if (temp != null) dayTemp[date] = temp
            } else {
                if (icon != null) nightIcon[date] = icon
                if (temp != null) nightTemp[date] = temp
            }
        }

        for (i in 0 until dates.length()) {
            val date = dates.optString(i)
            pickMoreSevere(dayIcon[date], nightIcon[date])?.let { codes?.put(i, ICON_TO_WMO[it] ?: OVERCAST) }
            // Daytime period is the high, nighttime the low.
            dayTemp[date]?.let { highs?.put(i, it) }
            nightTemp[date]?.let { lows?.put(i, it) }
        }
    }

    private fun alignDailyCodes(daily: JSONObject, hourly: JSONObject, zone: ZoneId) {
        val dates = daily.optJSONArray("time") ?: return
        val dailyCodes = daily.optJSONArray("weather_code") ?: return
        val times = hourly.optJSONArray("time") ?: return
        val hourCodes = hourly.optJSONArray("weather_code") ?: return

        val now = LocalDateTime.now(zone)
        val currentSlot = "%04d-%02d-%02dT%02d:00".format(
            Locale.US, now.year, now.monthValue, now.dayOfMonth, now.hour,
        )

        for (d in 0 until dates.length()) {
            val date = dates.optString(d)
            var peakCode = -1
            var peakSeverity = -1
            for (h in 0 until times.length()) {
                val slot = times.optString(h)
                if (!slot.startsWith(date)) continue
                if (slot < currentSlot) continue
                val code = hourCodes.optInt(h, -1)
                if (code < 0) continue
                val severity = wmoSeverity(code)
                if (severity > peakSeverity) {
                    peakSeverity = severity
                    peakCode = code
                }
            }
            if (peakCode >= 0) dailyCodes.put(d, peakCode)
        }
    }

    /**
     * The icon code of a forecast period. The NWS draws its blizzard icon for snow that is only
     * blowing around too, so that one goes by the period's own words. Mirrors nwsPeriodIcon in
     * useWeather.js.
     */
    private fun periodIcon(period: JSONObject): String? {
        val url = period.optString("icon")
        val icon = parseIcon(url)
        if (icon != "blizzard") return icon
        val text = period.optString("shortForecast").lowercase(Locale.US)
        if (text.isEmpty() || "blizzard" in text || "heavy snow" in text) return icon
        val rest = parseIcon(url, skip = "blizzard")
        // Code 51 is the first of the WMO's precipitation codes.
        if (rest != null && (ICON_TO_WMO[rest] ?: OVERCAST) >= 51) return rest
        if ("snow" in text.replace("blowing snow", "").replace("drifting snow", "")) return "snow"
        return rest ?: "bkn"
    }

    private fun parseIcon(iconUrl: String?, skip: String? = null): String? {
        if (iconUrl.isNullOrEmpty()) return null
        val path = try {
            URI(iconUrl).path ?: return null
        } catch (e: Exception) {
            return null
        }
        val parts = path.split('/').filter { it.isNotEmpty() }
        if (parts.size <= 3) return null
        val conditions = parts.drop(3).map { it.substringBefore(',') }.filter { it != skip }
        return ICON_PRIORITY.firstOrNull { conditions.contains(it) } ?: conditions.firstOrNull()
    }

    /** Whichever icon ranks higher (more severe) in [ICON_PRIORITY]. */
    private fun pickMoreSevere(a: String?, b: String?): String? {
        if (a == null) return b
        if (b == null) return a
        val ia = ICON_PRIORITY.indexOf(a)
        val ib = ICON_PRIORITY.indexOf(b)
        if (ia == -1) return b
        if (ib == -1) return a
        return if (ia <= ib) a else b
    }

    /** NWS "2026-08-08T13:00:00-04:00" -> local "2026-08-08T13:00". */
    private fun hourKey(isoString: String, zone: ZoneId): String? = localTime(isoString, zone)?.let {
        "%04d-%02d-%02dT%02d:00".format(Locale.US, it.year, it.monthValue, it.dayOfMonth, it.hour)
    }

    /** NWS "2026-08-08T06:00:00-04:00" -> local "2026-08-08". */
    private fun dateKey(isoString: String, zone: ZoneId): String? = localTime(isoString, zone)?.let {
        "%04d-%02d-%02d".format(Locale.US, it.year, it.monthValue, it.dayOfMonth)
    }

    private fun localTime(isoString: String, zone: ZoneId): LocalDateTime? = try {
        if (isoString.isEmpty()) null
        else OffsetDateTime.parse(isoString).atZoneSameInstant(zone).toLocalDateTime()
    } catch (e: Exception) {
        null
    }

    private const val POINTS_URL = "https://api.weather.gov/points"

    /** Fallback for an icon the table doesn't know: cloud, never precipitation. */
    private const val OVERCAST = 3

    /**
     * How bad a WMO code is, for finding the worst hour of a day, by what the code means
     * rather than its number. Mirrors wmoSeverity in useWeather.js.
     */
    private fun wmoSeverity(code: Int): Int = when (code) {
        95, 96, 99 -> 8 // thunderstorm
        75, 86 -> 7 // heavy snow, blizzard
        56, 57, 66, 67 -> 6 // freezing rain or drizzle
        65, 82 -> 5 // heavy rain
        71, 73, 77, 85 -> 4 // snow, sleet
        61, 63, 80, 81 -> 3 // rain, showers
        51, 53, 55 -> 2 // drizzle
        45, 48 -> 1 // fog
        else -> 0
    }

    /** NWS icon code -> WMO weather code. Mirrors NWS_ICON_TO_WMO in useWeather.js. */
    private val ICON_TO_WMO = mapOf(
        "skc" to 0, "wind_skc" to 0, "hot" to 0, "cold" to 0,
        "few" to 1, "wind_few" to 1,
        "sct" to 2, "wind_sct" to 2,
        "bkn" to 3, "wind_bkn" to 3, "ovc" to 3, "wind_ovc" to 3,
        "fog" to 45, "ice_fog" to 48,
        "haze" to 3, "dust" to 3, "smoke" to 3,
        "drizzle" to 51,
        "rain" to 61,
        "rain_showers" to 80,
        // The _hi icons mean high cloud cover, not heavier weather.
        "rain_showers_hi" to 80,
        "tsra_sct" to 95, "tsra" to 95,
        "tsra_hi" to 95,
        "snow" to 71,
        "snow_showers" to 85, "snow_showers_hi" to 85,
        "fzra" to 67, "sleet" to 77, "blizzard" to 75,
        "tornado" to 99, "hurricane" to 99,
    )

    /** Most severe first. Mirrors NWS_ICON_PRIORITY in useWeather.js. */
    private val ICON_PRIORITY = listOf(
        "tornado", "hurricane", "tsra", "tsra_sct", "tsra_hi",
        "blizzard",
        "rain", "rain_showers", "rain_showers_hi",
        "snow", "snow_showers", "snow_showers_hi", "fzra", "sleet",
        "drizzle", "ice_fog", "fog", "haze", "dust", "smoke",
        "ovc", "wind_ovc", "bkn", "wind_bkn", "sct", "wind_sct",
        "few", "wind_few", "skc", "wind_skc", "hot", "cold",
    )
}
