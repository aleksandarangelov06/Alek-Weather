package com.alekweather.app

import java.time.Instant
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.time.ZoneId
import java.util.Locale
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.atan
import kotlin.math.pow
import kotlin.math.sqrt

/**
 * The forecast as the app would show it, for the widgets, the notifications and the watch while
 * the app is closed: from the source in Settings, with the NWS, its stations and the app's
 * checks (useWeather.js, weatherCodes.js). Only the radar is missing. A change to those has to
 * be made here too.
 */
object SettledForecast {
    const val NWS_ALERTS_URL = "https://api.weather.gov/alerts/active"
    private const val URL = "https://api.open-meteo.com/v1/forecast"

    private const val DRY_CODE = 3
    private const val DRY_POP = 15
    private const val DRY_POP_NOW = 5
    /** From this chance an hour is called wet whatever its sky. */
    private const val LIKELY_POP = 50
    /** The nowcast has the say this far ahead. */
    private const val NOWCAST_HOURS = 2L

    // Inches in 15 minutes: PRECIP_RATE in weatherCodes.js.
    private const val TRACE = 0.004
    private const val LIGHT = 0.02
    private const val HEAVY = 0.08
    /** Snow is heavy at far less water: an inch of it an hour. */
    private const val SNOW_HEAVY = 0.036

    private val PLAIN_RAIN = setOf(51, 53, 55, 61, 63, 65)
    private val SHOWERS = setOf(80, 81, 82)
    private val SNOW = setOf(68, 71, 73, 75, 76, 77, 85, 86)
    /** Light, moderate and heavy of each kind. */
    private val FAMILIES = listOf(listOf(51, 53, 55), listOf(61, 63, 65), listOf(80, 81, 82), listOf(71, 73, 75))

    private const val MINUTELY = "&minutely_15=precipitation,weather_code&past_minutely_15=4&forecast_minutely_15=12"

    /**
     * [alerts]: the NWS's active ones, null when they couldn't be had (light rain under an alert
     * isn't questioned, so then none is). [grid]: also the NWS's own feels-like, gusts and amounts, and the stations' newest reports.
     * Throws only if Open-Meteo can't be had.
     */
    fun fetch(
        lat: Double, lon: Double, source: String, alerts: List<JSONObject>?, grid: Boolean,
        openMeteo: (String) -> String, nws: (String) -> String,
    ): JSONObject {
        val data = withModel(url(lat, lon), source, openMeteo)
        for (part in listOf("hourly", "daily")) grainsAreSnow(data.optJSONObject(part))
        data.optJSONObject("current")?.let { if (it.optInt("weather_code") == SLEET) it.put("weather_code", 71) }
        val hourly = data.optJSONObject("hourly")
        if (hourly != null) ForecastSource.startOfHour(hourly)
        val zone = zoneOf(data)
        // Once on Open-Meteo's own forecast, then again on the whole (settle), as in the app.
        LocalDateTime.now(zone).let { now ->
            dropUnlikely(data, now)
            nameLikely(data, now)
            matchRain(data, now)
            markFog(data)
            ForecastSource.dayRanges(data, now)
        }
        var nwsHourly = false
        try {
            nwsHourly = NwsForecast.overlay(
                data, lat, lon, zone,
                // A chosen model's forecast is its own; the NWS's is Automatic's.
                forecasts = source == ForecastSource.AUTO, grid = grid,
                checkHours = alerts?.let { active ->
                    { hours, covered ->
                        ForecastSource.checkLightRain(hours, LocalDateTime.now(zone), covered, spans(active, zone)) { query ->
                            openMeteo("$URL?latitude=$lat&longitude=$lon&$query")
                        }
                    }
                },
                get = nws,
            )
        } catch (e: Exception) {
            // Outside the US, or the NWS is down: Open-Meteo stands.
        }
        settle(data, LocalDateTime.now(zone), nwsHourly, alerts.orEmpty())
        return data
    }

    /** Open-Meteo's 77 is snow grains, a very light snow; the app keeps the code for the NWS's sleet. */
    private fun grainsAreSnow(part: JSONObject?) {
        val codes = part?.optJSONArray("weather_code") ?: return
        for (i in 0 until codes.length()) if (codes.optInt(i) == SLEET) codes.put(i, 71)
    }

    private const val SLEET = 77

    /** Only the next hours in 15-minute steps, for a look at rain about to start. */
    fun nowcast(lat: Double, lon: Double, source: String, openMeteo: (String) -> String): JSONObject =
        withModel("$URL?latitude=$lat&longitude=$lon$MINUTELY&precipitation_unit=inch&timezone=auto", source, openMeteo)

    private fun withModel(url: String, source: String, openMeteo: (String) -> String): JSONObject {
        val data = JSONObject(openMeteo(url))
        val model = ForecastSource.model(source) ?: return data
        try {
            ForecastSource.layModel(data, JSONObject(openMeteo("$url&models=$model")))
        } catch (e: Exception) {
            // The model didn't answer: Open-Meteo's usual forecast stands, as in the app.
        }
        return data
    }

    /** Throws when the NWS can't be reached or doesn't cover the place. */
    fun nwsAlerts(lat: Double, lon: Double, nws: (String) -> String): List<JSONObject> {
        val point = "%.4f,%.4f".format(Locale.US, lat, lon)
        // status=actual leaves out NWS test and exercise messages.
        val features = JSONObject(nws("$NWS_ALERTS_URL?point=$point&status=actual")).optJSONArray("features")
        return (0 until (features?.length() ?: 0)).mapNotNull { features?.optJSONObject(it) }
    }

    fun zoneOf(data: JSONObject): ZoneId = try {
        ZoneId.of(data.optString("timezone"))
    } catch (e: Exception) {
        ZoneId.systemDefault()
    }

    private fun url(lat: Double, lon: Double): String =
        "$URL?latitude=$lat&longitude=$lon" +
            "&current=temperature_2m,apparent_temperature,weather_code,is_day,relative_humidity_2m,cloud_cover,visibility," +
            "wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl" +
            "&hourly=temperature_2m,apparent_temperature,weather_code,precipitation_probability,precipitation,snowfall," +
            "is_day,visibility,pressure_msl,dew_point_2m,uv_index,relative_humidity_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m" +
            "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,snowfall_sum,wind_speed_10m_max,sunrise,sunset" +
            MINUTELY +
            "&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=auto&forecast_days=7"

    // ---- The app's checks, in its order ----

    fun settle(data: JSONObject, now: LocalDateTime, nwsHourly: Boolean, alerts: List<JSONObject>) {
        dropUnlikely(data, now)
        nameLikely(data, now)
        matchRain(data, now)
        ForecastSource.dayRanges(data, now)
        warnNow(data, now, alerts)
        nowcastHours(data, now, nwsHourly)
        nowcastNow(data)
    }

    /** Open-Meteo can call the sky plain overcast while its own visibility says fog (markFog). */
    private fun markFog(data: JSONObject) {
        fun foggy(part: JSONObject, seen: Double, humidity: Double, units: String): Boolean {
            val meters = if (data.optJSONObject(units)?.optString("visibility") == "ft") seen * 0.3048 else seen
            return part.has("visibility") && meters < FOG_VISIBILITY_M && (humidity.isNaN() || humidity >= FOG_HUMIDITY)
        }
        data.optJSONObject("current")?.let { c ->
            if (c.isNull("weather_code") || !foggy(c, c.optDouble("visibility"), c.optDouble("relative_humidity_2m"), "current_units")) return@let
            c.put("sky_code", 45)
            val code = c.optInt("weather_code")
            if (!ForecastSource.isWet(code) && code != 48) c.put("weather_code", 45)
        }
        val hourly = data.optJSONObject("hourly") ?: return
        val seen = hourly.optJSONArray("visibility") ?: return
        val codes = hourly.optJSONArray("weather_code") ?: return
        val humidity = hourly.optJSONArray("relative_humidity_2m")
        for (i in 0 until codes.length()) {
            if (codes.isNull(i) || codes.optInt(i) == 48 || ForecastSource.isWet(codes.optInt(i))) continue
            if (foggy(hourly, seen.optDouble(i), humidity?.optDouble(i) ?: Double.NaN, "hourly_units")) codes.put(i, 45)
        }
    }

    private const val FOG_VISIBILITY_M = 1000
    private const val FOG_HUMIDITY = 90

    /** Rain the forecast itself calls all but impossible is cloud (reconcileDryCodes). */
    private fun dropUnlikely(data: JSONObject, now: LocalDateTime) {
        fun fix(part: JSONObject?, chances: String, floor: (String) -> Int) {
            val codes = part?.optJSONArray("weather_code") ?: return
            val pops = part.optJSONArray(chances) ?: return
            val times = part.optJSONArray("time") ?: return
            for (i in 0 until codes.length()) {
                val pop = number(pops, i) ?: continue
                if (ForecastSource.isWet(codes.optInt(i)) && pop < floor(times.optString(i))) codes.put(i, DRY_CODE)
            }
        }
        val soon = stamp(now.plusHours(NOWCAST_HOURS))
        fix(data.optJSONObject("hourly"), "precipitation_probability") { if (it <= soon) DRY_POP_NOW else DRY_POP }
        fix(data.optJSONObject("daily"), "precipitation_probability_max") { DRY_POP }
    }

    /** Dry hours with a good chance are named for it, and a dry day by them (nameLikelyHours). */
    private fun nameLikely(data: JSONObject, now: LocalDateTime) {
        val hourly = data.optJSONObject("hourly") ?: return
        val times = hourly.optJSONArray("time") ?: return
        val codes = hourly.optJSONArray("weather_code") ?: return
        val pops = hourly.optJSONArray("precipitation_probability") ?: return
        val temps = hourly.optJSONArray("temperature_2m")
        val soon = stamp(now.plusHours(NOWCAST_HOURS))
        val named = HashMap<String, Int>()
        for (i in 0 until codes.length()) {
            val time = times.optString(i)
            if (codes.isNull(i) || codes.optInt(i) > DRY_CODE || (number(pops, i) ?: 0.0) < LIKELY_POP || time <= soon) continue
            val code = if ((number(temps, i) ?: 40.0) <= 32) 71 else 61
            codes.put(i, code)
            named[time.take(10)] = maxOf(named[time.take(10)] ?: 0, code)
        }
        val daily = data.optJSONObject("daily") ?: return
        val dates = daily.optJSONArray("time") ?: return
        val dayCodes = daily.optJSONArray("weather_code") ?: return
        for (i in 0 until dayCodes.length()) {
            val wet = named[dates.optString(i)] ?: continue
            if (tier(dayCodes.optInt(i)) == 0) dayCodes.put(i, wet)
        }
    }

    /** Names an hour's rain by how much falls in it, then the day by its hardest hour to come,
        or its snow unless the rain is heavy (matchRainCodes). */
    private fun matchRain(data: JSONObject, now: LocalDateTime) {
        val hourly = data.optJSONObject("hourly") ?: return
        val times = hourly.optJSONArray("time") ?: return
        val codes = hourly.optJSONArray("weather_code") ?: return
        val rain = hourly.optJSONArray("precipitation")
        val snow = hourly.optJSONArray("snowfall")
        val thisHour = stamp(now).take(13)
        val hardest = HashMap<String, Int>()
        val snowiest = HashMap<String, Int>()
        for (i in 0 until codes.length()) {
            if (codes.isNull(i)) continue
            // Amounts are stamped at the end of their hour. Snow counts in them too, melted.
            val snowRate = number(snow, i + 1) ?: 0.0
            val rate = (number(rain, i + 1) ?: 0.0) - snowRate / 7
            val code = codeForSnow(codeForRain(codes.optInt(i), rate), snowRate)
            codes.put(i, code)
            val time = times.optString(i)
            val worst = if (code in SNOW) snowiest else if (isRain(code)) hardest else continue
            if (time.take(13) < thisHour) continue
            val day = time.take(10)
            if (tier(code) > tier(worst[day])) worst[day] = code
        }
        val daily = data.optJSONObject("daily") ?: return
        val dates = daily.optJSONArray("time") ?: return
        val dayCodes = daily.optJSONArray("weather_code") ?: return
        for (i in 0 until dayCodes.length()) {
            val code = dayCodes.optInt(i)
            if (code in SNOW) {
                val most = snowiest[dates.optString(i)]
                if (tier(most) > tier(code)) dayCodes.put(i, most)
                continue
            }
            if (!isRain(code)) continue
            val top = hardest[dates.optString(i)]
            val rain = if (top != null && tier(top) > tier(code)) top else code
            val snow = snowiest[dates.optString(i)]
            dayCodes.put(i, if (snow != null && (tier(rain) < 3 || tier(snow) >= 3)) snow else rain)
        }
    }

    /** The code whose icon stands for a whole day: plain rain adding up to a lot gets the heavy
        cloud, light rain the light one. A port of getDayInfo in weatherCodes.js. */
    fun dayIconCode(code: Int, inches: Double?): Int =
        if (!isRain(code) || tier(code) >= 3 || inches == null || inches < WET_DAY) code
        else if (tier(code) < 2) 61 else 65

    private const val WET_DAY = 0.39

    /** A plain rain or shower code raised to suit [rate] (inches an hour), never lowered. */
    fun codeForRain(code: Int, rate: Double): Int {
        if (!isRain(code)) return code
        val showers = code in SHOWERS
        val to = when {
            rate >= 2 && showers -> 82
            rate >= 0.3 -> if (showers) 81 else 65
            rate >= 0.1 -> if (showers) 81 else 63
            else -> return code
        }
        return if (tier(to) > tier(code)) to else code
    }

    /** A snow code raised to suit [rate] (inches of snow an hour), never lowered. Sleet stays. */
    fun codeForSnow(code: Int, rate: Double): Int {
        if (code !in SNOW || code == SLEET || code == 68) return code
        val showers = code == 85 || code == 86
        val to = when {
            rate >= 1 -> if (showers) 86 else 75
            rate >= 0.5 -> if (showers) 85 else 73
            else -> return code
        }
        return if (tier(to) > tier(code)) to else code
    }

    /** Under a severe warning, what it warns of is here once anything falls (confirmCurrentCode). */
    private fun warnNow(data: JSONObject, now: LocalDateTime, alerts: List<JSONObject>) {
        val current = data.optJSONObject("current") ?: return
        val at = Instant.now().toEpochMilli()
        val event = alerts.mapNotNull { it.optJSONObject("properties") }.firstOrNull {
            it.optString("severity") in setOf("Severe", "Extreme") &&
                it.optString("event").contains("warning", ignoreCase = true) &&
                !it.optString("messageType").equals("Cancel", ignoreCase = true) &&
                (millis(it.optString("onset")) ?: 0L) <= at && (millis(it.optString("expires")) ?: Long.MAX_VALUE) > at
        }?.optString("event")?.lowercase(Locale.US) ?: return
        if ("thunderstorm" in event) current.put("severe_storm", true)
        val hour = meltedCode(hourCode(data, now) ?: -1, current.optDouble("temperature_2m"), current.optDouble("relative_humidity_2m"))
        val code = current.optInt("weather_code", -1)
        val best = if (code != 97 && tier(hour) >= tier(code)) hour else code
        val warned = when {
            tier(best) > 0 -> best
            (rateNow(data) ?: 0.0) < TRACE -> return
            "thunderstorm" in event -> 95
            "freezing rain" in event || "freezing drizzle" in event || "ice storm" in event -> 67
            "blizzard" in event -> 76
            "snow" in event || "winter" in event -> 75
            else -> 65
        }
        current.put("weather_code", warned).put("weather_code_confirmed", true)
    }

    /** The model's rain in the next two hours, where the nowcast has none (nowcastHourlyCode). */
    private fun nowcastHours(data: JSONObject, now: LocalDateTime, nwsHourly: Boolean) {
        val current = data.optJSONObject("current") ?: return
        if (nwsHourly) return
        if (current.optBoolean("weather_code_confirmed") && ForecastSource.isWet(current.optInt("weather_code"))) return
        val hourly = data.optJSONObject("hourly") ?: return
        val times = hourly.optJSONArray("time") ?: return
        val codes = hourly.optJSONArray("weather_code") ?: return
        val steps = steps(data)
        val from = stamp(now).take(13)
        val until = stamp(now.plusHours(NOWCAST_HOURS))
        for (i in 0 until times.length()) {
            val time = times.optString(i)
            if (time.take(13) < from || time > until || !ForecastSource.isWet(codes.optInt(i))) continue
            val inHour = steps.filter { it.first.startsWith(time.take(13)) }
            if (inHour.isNotEmpty() && inHour.all { it.second < TRACE }) codes.put(i, sky(current))
        }
    }

    /** What falls right now goes by the nowcast, unless a station or a warning has said (liveWeatherCode). */
    private fun nowcastNow(data: JSONObject) {
        val current = data.optJSONObject("current") ?: return
        if (current.isNull("weather_code") || current.optBoolean("weather_code_confirmed")) return
        val rate = rateNow(data) ?: return
        current.put("weather_code", codeForRate(current.optInt("weather_code"), rate, sky(current), isSnow(current)))
    }

    fun codeForRate(code: Int, rate: Double, sky: Int, snow: Boolean): Int {
        val family = FAMILIES.firstOrNull { code in it }
        val falls = family ?: FAMILIES[if (snow) 3 else 1]
        val step = if (rate >= (if (falls == FAMILIES[3]) SNOW_HEAVY else HEAVY)) 2 else if (rate >= LIGHT) 1 else 0
        if (code == 45 || code == 48) return code
        if (code in 95..99) return if (rate < TRACE) sky else code
        if (family != null) return if (rate < TRACE) sky else family[step]
        return if (rate >= LIGHT) falls[step] else code
    }

    private fun steps(data: JSONObject): List<Pair<String, Double>> {
        val minutely = data.optJSONObject("minutely_15") ?: return emptyList()
        val times = minutely.optJSONArray("time") ?: return emptyList()
        val amounts = minutely.optJSONArray("precipitation") ?: return emptyList()
        return (0 until times.length()).map { times.optString(it) to (number(amounts, it) ?: 0.0) }
    }

    private fun rateNow(data: JSONObject): Double? {
        val time = data.optJSONObject("current")?.optString("time")?.ifEmpty { null } ?: return null
        val steps = steps(data)
        return (steps.firstOrNull { it.first >= time } ?: steps.lastOrNull())?.second
    }

    private fun hourCode(data: JSONObject, now: LocalDateTime): Int? {
        val hourly = data.optJSONObject("hourly") ?: return null
        val times = hourly.optJSONArray("time") ?: return null
        val codes = hourly.optJSONArray("weather_code") ?: return null
        val hour = stamp(now).take(13)
        return (0 until times.length()).firstOrNull { times.optString(it).startsWith(hour) }?.let { codes.optInt(it, -1) }
    }

    /** The sky when nothing falls: a station's or the NWS's word for it, else by its cloud. */
    private fun sky(current: JSONObject): Int =
        if (current.isNull("sky_code")) skyFor(current.optDouble("cloud_cover")) else current.optInt("sky_code")

    /** The sky by its cloud cover (%). */
    fun skyFor(cover: Double): Int {
        return when {
            cover.isNaN() || cover >= 85 -> 3
            cover >= 40 -> 2
            cover >= 15 -> 1
            else -> 0
        }
    }

    /** Whether what falls would be snow, by the wet-bulb temperature (precipIsSnow). */
    private fun isSnow(current: JSONObject): Boolean {
        val f = current.optDouble("temperature_2m")
        val humidity = current.optDouble("relative_humidity_2m")
        if (f.isNaN()) return false
        return if (humidity.isNaN()) f <= 33 else wetBulbC(f, humidity) <= 0.5
    }

    private val MELTED = mapOf(
        56 to 51, 57 to 53, 66 to 61, 67 to 63, 68 to 61, 71 to 61, 73 to 63, 75 to 65, 76 to 65, 77 to 61, 85 to 80, 86 to 81,
    )

    /** A forecast's code for the air it is in: snow, sleet and ice are rain where it's too warm for them. */
    fun meltedCode(code: Int, f: Double, humidity: Double): Int {
        val rain = MELTED[code] ?: return code
        val warm = if (f.isNaN()) false else if (humidity.isNaN()) f > 40 else wetBulbC(f, humidity) > 2.5
        return if (warm) rain else code
    }

    private fun wetBulbC(f: Double, humidity: Double): Double {
        val t = (f - 32) / 1.8
        val rh = humidity.coerceIn(5.0, 99.0)
        return t * atan(0.151977 * sqrt(rh + 8.313659)) + atan(t + rh) - atan(rh - 1.676331) +
            0.00391838 * rh.pow(1.5) * atan(0.023101 * rh) - 4.686035
    }

    fun isSnowCode(code: Int) = code in SNOW

    /** Plain rain or showers. */
    fun isRain(code: Int) = code in PLAIN_RAIN || code in SHOWERS

    /** 0 none, 1 light, 2 moderate, 3 heavy, 4 severe: precipTier in weatherCodes.js. */
    private fun tier(code: Int?): Int = when (code) {
        51, 56, 61, 66, 68, 71, 77, 80, 85 -> 1
        53, 55, 57, 63, 67, 73, 81 -> 2
        65, 75, 76, 86 -> 3
        82, 95, 96, 97, 99 -> 4
        else -> 0
    }

    /** The alerts' hours on the place's clock. */
    private fun spans(alerts: List<JSONObject>, zone: ZoneId): List<ForecastSource.Span> {
        fun hour(ms: Long?) = ms?.let { stamp(LocalDateTime.ofInstant(Instant.ofEpochMilli(it), zone)).take(13) + ":00" }
        return alerts.mapNotNull { it.optJSONObject("properties") }
            .filter { !it.optString("messageType").equals("Cancel", ignoreCase = true) }
            .map { p ->
                ForecastSource.Span(
                    hour(millis(p.optString("onset")) ?: millis(p.optString("effective"))),
                    hour(millis(p.optString("ends")) ?: millis(p.optString("expires"))),
                )
            }
    }

    private fun millis(iso: String): Long? = try {
        OffsetDateTime.parse(iso).toInstant().toEpochMilli()
    } catch (e: Exception) {
        null
    }

    private fun stamp(at: LocalDateTime) = at.withSecond(0).withNano(0).toString().take(16)

    private fun number(values: JSONArray?, i: Int): Double? =
        if (values == null || values.isNull(i)) null else values.optDouble(i).takeIf { it.isFinite() }
}
