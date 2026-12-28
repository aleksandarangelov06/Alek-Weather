package com.alekweather.app

import java.net.URI
import java.time.Duration
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.time.ZoneId
import java.util.Locale
import org.json.JSONArray
import org.json.JSONObject

object NwsForecast {

    /**
     * Lays the NWS's forecast, and what the nearest stations measure and see right now, over
     * [data]. Without [forecasts], only the stations. With [grid], also its feels-like temperature,
     * gusts and amounts, from a larger file, and the stations' newest reports. [checkHours] gets the merged hours and which of them are
     * the NWS's, before the days take their weather from them. Returns whether this hour is the NWS's.
     */
    fun overlay(
        data: JSONObject, lat: Double, lon: Double, zone: ZoneId, forecasts: Boolean = true, grid: Boolean = false,
        checkHours: ((JSONObject, Set<String>) -> Unit)? = null, get: (String) -> String,
    ): Boolean {
        val point = "%.4f,%.4f".format(Locale.US, lat, lon)
        val props = JSONObject(get("$POINTS_URL/$point")).optJSONObject("properties") ?: return false

        val hourly = data.optJSONObject("hourly")
        val gridUrl = props.optString("forecastGridData").ifEmpty { null }
        val gridData = if (!grid || !forecasts || hourly == null || gridUrl == null) null else try {
            JSONObject(get(gridUrl)).optJSONObject("properties")
        } catch (e: Exception) {
            null // Keep Open-Meteo's.
        }
        // Past these the NWS forecasts in blocks, and Open-Meteo's hours stand.
        val horizons = gridData?.let { NwsGrid.horizons(it, zone) }.orEmpty()

        var reached = emptySet<String>()
        var mergedHourly = false
        val hourlyUrl = props.optString("forecastHourly").ifEmpty { null }
        if (forecasts && hourly != null && hourlyUrl != null) {
            try {
                periodsOf(get(hourlyUrl))?.let {
                    reached = mergeHourly(hourly, it, zone, horizons)
                    mergedHourly = true
                }
            } catch (e: Exception) {
                // Keep Open-Meteo's hourly.
            }
        }
        val covered = reached.filter { covers(horizons, "weather_code", it) }.toSet()
        val nwsNow = "${LocalDateTime.now(zone).toString().take(13)}:00" in covered

        var amounts: NwsGrid.Covered? = null
        if (gridData != null && hourly != null) {
            try {
                mergeGrid(hourly, gridData, zone, horizons)
                amounts = NwsGrid.layAmounts(hourly, gridData, zone)
            } catch (e: Exception) {
                // Keep Open-Meteo's.
            }
        }
        if (mergedHourly || gridData != null) stampHour(data, gridData, zone, nwsNow)
        if (mergedHourly && hourly != null) {
            try {
                checkHours?.invoke(hourly, covered)
            } catch (e: Exception) {
                // Unchecked, the NWS's hours stand.
            }
        }

        val daily = data.optJSONObject("daily")
        val forecastUrl = props.optString("forecast").ifEmpty { null }
        if (forecasts && daily != null && forecastUrl != null) {
            try {
                periodsOf(get(forecastUrl))?.let { mergeDaily(daily, it, zone) }
            } catch (e: Exception) {
                // Keep Open-Meteo's daily.
            }
        }

        if (mergedHourly && daily != null && hourly != null) alignDaily(daily, hourly, zone, reached, horizons["weather_code"])
        if (daily != null && hourly != null) amounts?.let { addUpDays(daily, hourly, it) }
        stampStations(data, props.optString("observationStations"), lat, lon, zone, grid, get)
        return nwsNow
    }

    private fun covers(horizons: Map<String, String>, field: String, key: String): Boolean =
        horizons[field]?.let { key < it } ?: true

    /** This hour of the merged forecast is the weather now, until a station says otherwise (stampCurrentFromNWS). */
    private fun stampHour(data: JSONObject, grid: JSONObject?, zone: ZoneId, nwsNow: Boolean) {
        val current = data.optJSONObject("current") ?: return
        val hourly = data.optJSONObject("hourly") ?: return
        val i = hourOf(hourly, zone) ?: return
        for (field in listOf("temperature_2m", "apparent_temperature", "relative_humidity_2m", "wind_speed_10m", "wind_direction_10m", "wind_gusts_10m", "is_day")) {
            val values = hourly.optJSONArray(field) ?: continue
            if (!values.isNull(i)) current.put(field, values.get(i))
        }
        hourly.optJSONArray("weather_code")?.let { if (!it.isNull(i)) current.put("forecast_hour_code", it.optInt(i)) }
        hourly.optJSONArray("precipitation_probability")?.let { if (!it.isNull(i)) current.put("forecast_hour_pop", it.optInt(i)) }
        if (nwsNow) current.put("nws_hourly", true)
        if (grid == null) return
        val hour = "${LocalDateTime.now(zone).toString().take(13)}:00"
        gridHours(grid, "skyCover", zone) { it }[hour]?.let { current.put("cloud_cover", it) }
        // The widgets read the dew point from this hour's slot.
        gridHours(grid, "dewpoint", zone) { it * 9 / 5 + 32 }[hour]?.let { hourly.optJSONArray("dew_point_2m")?.put(i, it) }
    }

    private fun hourOf(hourly: JSONObject, zone: ZoneId): Int? {
        val times = hourly.optJSONArray("time") ?: return null
        val now = LocalDateTime.now(zone).toString().take(13)
        return (0 until times.length()).firstOrNull { times.optString(it).startsWith(now) }
    }

    /** What the stations measure and see, over the forecast. The order is overlayNws's in useWeather.js. */
    private fun stampStations(
        data: JSONObject, stationsUrl: String, lat: Double, lon: Double, zone: ZoneId, newest: Boolean, get: (String) -> String,
    ) {
        val current = data.optJSONObject("current") ?: return
        // Everything below reads the same reports; each is fetched once.
        val held = HashMap<String, String>()
        val once = { url: String -> held.getOrPut(url) { get(url) } }
        val around = try {
            StationReading.around(stationsUrl, lat, lon, once)
        } catch (e: Exception) {
            emptyList()
        }
        val fresh = if (newest) StationFeed.latest(around.map { it.first }, get).mapKeys { StationReading.reportUrl(it.key) } else emptyMap()
        val latest = { url: String ->
            held.getOrPut(url) {
                val feed = fresh[url]
                if (feed == null) get(url) else StationFeed.newer(try { get(url) } catch (e: Exception) { null }, feed)
            }
        }
        fun report(id: String): JSONObject? = try {
            JSONObject(latest(StationReading.reportUrl(id))).optJSONObject("properties")
        } catch (e: Exception) {
            null
        }

        val seen = try {
            StationWeather.near(stationsUrl, lat, lon, latest)
        } catch (e: Exception) {
            null
        }
        if (seen?.code != null) current.put("weather_code", seen.code).put("weather_code_confirmed", true)
        try {
            stampStation(data, stationsUrl, lat, lon, zone, latest)
        } catch (e: Exception) {
            // Keep the forecast's current temperature.
        }
        // The NWS's rain-and-snow icon stands for a slight chance of sleet too: the measured air settles it.
        for (field in listOf("forecast_hour_code", "weather_code")) {
            if (current.isNull(field) || (field == "weather_code" && current.optBoolean("weather_code_confirmed"))) continue
            current.put(field, SettledForecast.meltedCode(current.optInt(field), current.optDouble("temperature_2m"), current.optDouble("relative_humidity_2m")))
        }

        val elevation = data.optDouble("elevation")
        val near = around.filter { it.second <= StationReading.MAX_KM }.take(StationReading.MAX_TRIES).mapNotNull { report(it.first) }
        StationSky.stamp(current, near)
        val nearest = near.firstOrNull { StationReading.holds(it, elevation) }
        if (nearest != null && (StationReading.value(nearest, "relativeHumidity") ?: 0.0) >= StationSky.DAMP_HUMIDITY) {
            val usable = around.mapNotNull { (id, km) -> report(id)?.takeIf { StationReading.holds(it, elevation) }?.let { km to it } }
            StationSky.stampFog(current, usable.ifEmpty { listOf(0.0 to nearest) })
        }

        if (seen?.dry != true) {
            preferForecastHour(current)
        } else if (seen.code == null && ForecastSource.isWet(current.optInt("weather_code"))) {
            // Nothing is falling, whatever the forecast has for the hour.
            current.put("weather_code", current.optInt("sky_code", OVERCAST)).put("weather_code_confirmed", true)
        }
    }

    /** Rain that only the NWS has for this hour must be likely. */
    private fun preferForecastHour(current: JSONObject) {
        if (!current.optBoolean("nws_hourly") || current.optBoolean("weather_code_confirmed")) return
        val code = current.optInt("forecast_hour_code", -1)
        if (!ForecastSource.isWet(code) || ForecastSource.isWet(current.optInt("weather_code"))) return
        if (current.optInt("forecast_hour_pop") < LIKELY_NOW_POP) return
        // Fog is seen, the rain only expected.
        if (current.optInt("sky_code", -1) == 45 && SettledForecast.isRain(code)) return
        current.put("weather_code", code).put("weather_code_confirmed", true)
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
        val hourly = data.optJSONObject("hourly") ?: return
        val dew = hourly.optJSONArray("dew_point_2m") ?: return
        if (reading.dewF != null) hourOf(hourly, zone)?.let { dew.put(it, reading.dewF) }
    }

    private fun periodsOf(body: String): JSONArray? =
        JSONObject(body).optJSONObject("properties")?.optJSONArray("periods")?.takeIf { it.length() > 0 }

    /** Returns the hours the NWS lists, past its horizons too. */
    private fun mergeHourly(hourly: JSONObject, periods: JSONArray, zone: ZoneId, horizons: Map<String, String>): Set<String> {
        val times = hourly.optJSONArray("time") ?: return emptySet()
        val codes = hourly.optJSONArray("weather_code") ?: return emptySet()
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

        mergeReadings(hourly, times, periods, zone, horizons)

        for (i in 0 until times.length()) {
            // Open-Meteo hourly timestamps are already local ("2026-08-08T13:00").
            val key = times.optString(i).take(13) + ":00"
            if (covers(horizons, "weather_code", key)) codeByHour[key]?.let { codes.put(i, it) }
            if (probs != null && covers(horizons, "precipitation_probability", key)) probByHour[key]?.let { probs.put(i, it) }
        }
        return codeByHour.keys
    }

    /** The rest of what an hour says: its temperature, humidity and wind, and whether it is day. */
    private fun mergeReadings(
        hourly: JSONObject, times: JSONArray, periods: JSONArray, zone: ZoneId, horizons: Map<String, String>,
    ) {
        val byHour = HashMap<String, JSONObject>()
        for (i in 0 until periods.length()) {
            val p = periods.optJSONObject(i) ?: continue
            hourKey(p.optString("startTime"), zone)?.let { byHour[it] = p }
        }
        for (i in 0 until times.length()) {
            val key = times.optString(i).take(13) + ":00"
            val p = byHour[key] ?: continue
            fun put(field: String, value: Any?) {
                if (value != null && covers(horizons, field, key)) hourly.optJSONArray(field)?.put(i, value)
            }
            put("temperature_2m", if (p.isNull("temperature")) null else p.optDouble("temperature"))
            put("relative_humidity_2m", p.optJSONObject("relativeHumidity")?.let { if (it.isNull("value")) null else it.optDouble("value") })
            put("wind_speed_10m", windMph(p.optString("windSpeed")))
            put("wind_direction_10m", CARDINALS.indexOf(p.optString("windDirection")).takeIf { it >= 0 }?.let { it * 22.5 })
            if (p.has("isDaytime")) put("is_day", if (p.optBoolean("isDaytime")) 1 else 0)
        }
    }

    /** "10 mph", or the top of "10 to 15 mph", as the app reads it. */
    fun windMph(text: String): Double? =
        Regex("\\d+").findAll(text).map { it.value.toDouble() }.maxOrNull()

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
        val pops = daily.optJSONArray("precipitation_probability_max")
        val pop = HashMap<String, Int>()
        for (i in 0 until periods.length()) {
            val p = periods.optJSONObject(i) ?: continue
            val date = dateKey(p.optString("startTime"), zone) ?: continue
            val icon = periodIcon(p)
            val temp = if (p.isNull("temperature")) null else p.optInt("temperature")
            p.optJSONObject("probabilityOfPrecipitation")?.let {
                if (!it.isNull("value")) pop[date] = maxOf(pop[date] ?: 0, it.optInt("value"))
            }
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
            pop[date]?.let { pops?.put(i, it) }
        }
    }

    /**
     * The next two days' feels-like temperature and gusts. The grid's values each hold for a
     * stretch: "2026-12-24T18:00:00+00:00/PT3H".
     */
    private fun mergeGrid(hourly: JSONObject, grid: JSONObject, zone: ZoneId, horizons: Map<String, String>) {
        val times = hourly.optJSONArray("time") ?: return
        val feels = listOf("windChill", "heatIndex", "apparentTemperature")
            .fold(emptyMap<String, Double>()) { all, field -> all + gridHours(grid, field, zone) { it * 9 / 5 + 32 } }
        val gusts = gridHours(grid, "windGust", zone) { it / KMH_PER_MPH }
        for (i in 0 until times.length()) {
            val key = times.optString(i).take(13) + ":00"
            if (covers(horizons, "apparent_temperature", key)) feels[key]?.let { hourly.optJSONArray("apparent_temperature")?.put(i, it) }
            if (covers(horizons, "wind_gusts_10m", key)) gusts[key]?.let { hourly.optJSONArray("wind_gusts_10m")?.put(i, it) }
        }
    }

    private fun gridHours(grid: JSONObject, field: String, zone: ZoneId, unit: (Double) -> Double): Map<String, Double> {
        val values = grid.optJSONObject(field)?.optJSONArray("values") ?: return emptyMap()
        val out = HashMap<String, Double>()
        val now = LocalDateTime.now(zone)
        for (i in 0 until values.length()) {
            val entry = values.optJSONObject(i) ?: continue
            if (entry.isNull("value")) continue
            val (start, length) = entry.optString("validTime").split('/').takeIf { it.size == 2 } ?: continue
            val at = localTime(start, zone) ?: continue
            if (at.isAfter(now.plusHours(GRID_HOURS))) break
            val hours = try { Duration.parse(length).toHours() } catch (e: Exception) { continue }
            for (h in 0 until hours) out[hourKey(at.plusHours(h))] = unit(entry.optDouble("value"))
        }
        return out
    }

    /**
     * Names each day by its worst hour still to come, and gives it their highest chance
     * (alignDailyWithHourly in useWeather.js). The day the NWS's hours run out in, or turn to blocks
     * at [horizon], keeps its own.
     */
    private fun alignDaily(daily: JSONObject, hourly: JSONObject, zone: ZoneId, reached: Set<String>, horizon: String?) {
        val lastDay = listOfNotNull(reached.maxOrNull() ?: return, horizon).min().take(10)
        val dailyPops = daily.optJSONArray("precipitation_probability_max")
        val hourPops = hourly.optJSONArray("precipitation_probability")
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
            if (date >= lastDay) break
            var peakCode = -1
            var peakPop = -1
            var peakSeverity = -1
            for (h in 0 until times.length()) {
                val slot = times.optString(h)
                if (!slot.startsWith(date)) continue
                if (slot < currentSlot) continue
                if (hourPops != null && !hourPops.isNull(h)) peakPop = maxOf(peakPop, hourPops.optInt(h))
                val code = hourCodes.optInt(h, -1)
                if (code < 0) continue
                val severity = wmoSeverity(code)
                if (severity > peakSeverity) {
                    peakSeverity = severity
                    peakCode = code
                }
            }
            if (peakCode >= 0) dailyCodes.put(d, peakCode)
            if (peakPop >= 0) dailyPops?.put(d, peakPop)
        }
    }

    /** Each day's rain, snow and top wind from its hours, where the NWS has amounts (deriveDailyFromNWS). */
    private fun addUpDays(daily: JSONObject, hourly: JSONObject, covered: NwsGrid.Covered) {
        val dates = daily.optJSONArray("time") ?: return
        val times = hourly.optJSONArray("time") ?: return
        val winds = hourly.optJSONArray("wind_speed_10m")
        for (d in 0 until dates.length()) {
            val day = (0 until times.length()).filter { times.optString(it).startsWith(dates.optString(d)) }
            fun total(field: String, to: String, hours: Set<Int>) {
                val amounts = hourly.optJSONArray(field) ?: return
                if (day.none { it in hours }) return
                // An hour's amount is stamped at its end.
                val sum = day.sumOf { h -> amounts.optDouble(h + 1).takeIf { it.isFinite() } ?: 0.0 }
                daily.optJSONArray(to)?.put(d, Math.round(sum * 100) / 100.0)
            }
            total("precipitation", "precipitation_sum", covered.rain)
            total("snowfall", "snowfall_sum", covered.snow)
            day.mapNotNull { h -> winds?.optDouble(h)?.takeIf { it.isFinite() } }.maxOrNull()
                ?.let { daily.optJSONArray("wind_speed_10m_max")?.put(d, it) }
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
        if ("blizzard" in text) return icon
        if (text.isEmpty() || "heavy snow" in text) return "heavy_snow" // the app's own name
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
    private fun hourKey(isoString: String, zone: ZoneId): String? = localTime(isoString, zone)?.let(::hourKey)

    private fun hourKey(at: LocalDateTime): String =
        "%04d-%02d-%02dT%02d:00".format(Locale.US, at.year, at.monthValue, at.dayOfMonth, at.hour)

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

    private val CARDINALS = listOf(
        "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
    )

    private const val POINTS_URL = "https://api.weather.gov/points"

    private const val LIKELY_NOW_POP = 60
    private const val KMH_PER_MPH = 1.609344
    private const val GRID_HOURS = 48L

    /** Fallback for an icon the table doesn't know: cloud, never precipitation. */
    private const val OVERCAST = 3

    /**
     * How bad a WMO code is, for finding the worst hour of a day, by what the code means
     * rather than its number. Mirrors wmoSeverity in useWeather.js.
     */
    private fun wmoSeverity(code: Int): Int = when (code) {
        95, 96, 97, 99 -> 8 // thunderstorm
        75, 76, 86 -> 7 // heavy snow, blizzard
        56, 57, 66, 67 -> 6 // freezing rain or drizzle
        65, 82 -> 5 // heavy rain
        68, 71, 73, 77, 85 -> 4 // snow, sleet, rain and snow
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
        "haze" to 5, "dust" to 6, "smoke" to 4,
        "drizzle" to 51,
        "rain" to 61,
        "rain_showers" to 80,
        // The _hi icons mean high cloud cover, not heavier weather.
        "rain_showers_hi" to 80,
        "tsra_sct" to 95, "tsra" to 95,
        "tsra_hi" to 95,
        "snow" to 71,
        "snow_showers" to 85, "snow_showers_hi" to 85,
        "fzra" to 67, "rain_fzra" to 67, "snow_fzra" to 67,
        "sleet" to 77, "rain_sleet" to 77,
        "rain_snow" to 68, "snow_sleet" to 71, "blizzard" to 76, "heavy_snow" to 75,
        "tornado" to 99, "hurricane" to 99, "tropical_storm" to 65,
    )

    /** Most severe first. Mirrors NWS_ICON_PRIORITY in useWeather.js. */
    private val ICON_PRIORITY = listOf(
        "tornado", "hurricane", "tsra", "tsra_sct", "tsra_hi",
        "blizzard", "heavy_snow",
        "fzra", "rain_fzra", "snow_fzra", "tropical_storm",
        "sleet", "rain_sleet", "snow_sleet", "rain_snow",
        "rain", "rain_showers", "rain_showers_hi",
        "snow", "snow_showers", "snow_showers_hi",
        "drizzle", "ice_fog", "fog", "haze", "dust", "smoke",
        "ovc", "wind_ovc", "bkn", "wind_bkn", "sct", "wind_sct",
        "few", "wind_few", "skc", "wind_skc", "hot", "cold",
    )
}
