package com.alekweather.app

import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.TextStyle
import java.util.Locale
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.roundToInt

class WidgetSnapshot(
    val place: String,
    val now: LocalDateTime,
    /** "2 hours old" once the forecast is too old for its "current" reading, else null. */
    val age: String?,
    val tempF: Double,
    val feelsF: Double?,
    val code: Int,
    val isDay: Boolean,
    val humidity: Int?,
    val dewF: Double?,
    val windMph: Double?,
    val gustMph: Double?,
    val windDeg: Double?,
    val pressureHpa: Double?,
    /** -1 falling, 0 steady, 1 rising, over the next three hours. */
    val pressureTrend: Int,
    val uv: Double?,
    val hiF: Double?,
    val loF: Double?,
    val rainChanceToday: Int?,
    /** Hour by hour from now. */
    val hours: List<Hour>,
    /** Day by day from today. */
    val days: List<Day>,
    val aqi: Int?,
    val alert: Alert?,
    /** Rain or snow in the next 12 hours, or null when they are dry. */
    val precipNote: PrecipNote?,
    val sun: SunDay?,
) {
    /** "Rain from 3 PM", or "Rain until 4 AM, then snow" with [then]. */
    class PrecipNote(private val kind: String, private val verb: String, private val time: String, private val then: String? = null) {
        val full: String get() = "$kind $verb ${time.replace(' ', '\u00a0')}${then?.let { ", then $it" } ?: ""}" // "3 PM" stays on one line
    }

    class Hour(val label: String, val tempF: Double, val code: Int, val isDay: Boolean, val pop: Int?, val time: LocalDateTime? = null)
    /** [code] is for the icon only: see SettledForecast.dayIconCode. */
    class Day(val label: String, val code: Int, val hiF: Double, val loF: Double, val pop: Int?, val windy: Boolean = false)
    /** [id]: the NWS alert's id, so a tap can open it in the app. */
    class Alert(val event: String, val until: LocalDateTime?, val id: String? = null)
    /** Today's sunrise and sunset. */
    class SunDay(val rise: LocalDateTime, val set: LocalDateTime) {
        /** How much of the daylight has gone by: 0 before sunrise, 1 after sunset. */
        fun progress(now: LocalDateTime): Float {
            val day = Duration.between(rise, set).toMinutes().coerceAtLeast(1)
            return (Duration.between(rise, now).toMinutes().toFloat() / day).coerceIn(0f, 1f)
        }
    }

    companion object {
        private const val DRY_CODE = 3
        private const val SEVERE_STORM = 99
        private val LIGHT_RAIN = setOf(51, 61, 80)
        private const val CHANCE_FROM = 20
        const val WINDY_MPH = 30
        /** Past this, the "current" block is too old to stand for right now. */
        private const val STALE_CURRENT_MIN = 90L
        private const val NOTE_WINDOW = 12
        /** As many as the widest and tallest widgets show; each takes what fits (see WidgetRenderer). */
        private const val MAX_HOURS = 15
        const val MAX_DAYS = 7

        /** Null when the cache is missing or unreadable. */
        fun from(cache: JSONObject?): WidgetSnapshot? = try {
            cache?.let { parse(it) }
        } catch (e: Exception) {
            null
        }

        private fun parse(cache: JSONObject): WidgetSnapshot? {
            val data = cache.optJSONObject("forecast") ?: return null
            val zone = try {
                ZoneId.of(data.optString("timezone"))
            } catch (e: Exception) {
                ZoneId.systemDefault()
            }
            val now = LocalDateTime.now(zone)
            val fetchedAt = LocalDateTime.ofInstant(Instant.ofEpochMilli(cache.optLong("fetchedAt")), zone)

            val current = data.optJSONObject("current") ?: JSONObject()
            val hourly = data.optJSONObject("hourly") ?: return null
            val daily = data.optJSONObject("daily") ?: return null
            val times = hourly.optJSONArray("time") ?: return null
            val hTemp = hourly.optJSONArray("temperature_2m")
            val hCode = hourly.optJSONArray("weather_code")
            val hPop = hourly.optJSONArray("precipitation_probability")
            val hDay = hourly.optJSONArray("is_day")

            val idx = hourIndex(times, now) ?: return null
            fun popAt(i: Int): Int? = hPop?.intOrNull(i)
            // Settled already, by the app or by SettledForecast; only light rain with no chance worth
            // giving becomes cloud, as in the app's lists. The next two hours aren't left to chance.
            val soon = now.plusHours(2).toString().take(16)
            fun codeAt(i: Int): Int {
                val code = hCode?.optInt(i, DRY_CODE) ?: DRY_CODE
                return if (times.optString(i) <= soon) code else likelyCode(code, popAt(i))
            }

            val ageMin = Duration.between(fetchedAt, now).toMinutes()
            val stale = ageMin > STALE_CURRENT_MIN
            val tempF = if (stale) hTemp?.doubleOrNull(idx) else current.doubleOrNull("temperature_2m") ?: hTemp?.doubleOrNull(idx)
            val code = if (stale || current.isNull("weather_code")) codeAt(idx) else
                current.optInt("weather_code").let { if (it == 95 && current.optBoolean("severe_storm")) SEVERE_STORM else it }
            val isDay = if (stale) hDay?.optInt(idx, 1) != 0 else current.optInt("is_day", hDay?.optInt(idx, 1) ?: 1) != 0

            val hours = (0 until MAX_HOURS).mapNotNull { k ->
                val i = idx + k
                if (i >= times.length()) return@mapNotNull null
                val t = hTemp?.doubleOrNull(i) ?: return@mapNotNull null
                Hour(
                    label = if (k == 0) "Now" else WidgetFormat.hour(LocalDateTime.parse(times.optString(i))),
                    tempF = if (k == 0 && tempF != null) tempF else t,
                    code = if (k == 0) code else codeAt(i),
                    isDay = if (k == 0) isDay else hDay?.optInt(i, 1) != 0,
                    pop = popAt(i),
                    time = LocalDateTime.parse(times.optString(i)),
                )
            }

            val dDates = daily.optJSONArray("time") ?: return null
            val dCode = daily.optJSONArray("weather_code")
            val dHi = daily.optJSONArray("temperature_2m_max")
            val dLo = daily.optJSONArray("temperature_2m_min")
            val dPop = daily.optJSONArray("precipitation_probability_max")
            val dWet = daily.optJSONArray("precipitation_sum")
            val dWind = daily.optJSONArray("wind_speed_10m_max")
            val dSnow = daily.optJSONArray("snowfall_sum")
            // The day's total counts its snow too, melted: dayRain in weatherCodes.js.
            fun rainOn(i: Int) = dWet?.doubleOrNull(i)?.let { it - (dSnow?.doubleOrNull(i) ?: 0.0) / 7 }
            val today = now.toLocalDate()
            var ti = -1
            for (i in 0 until dDates.length()) if (dDates.optString(i) == today.toString()) { ti = i; break }
            if (ti == -1) return null

            val days = (0 until MAX_DAYS).mapNotNull { k ->
                val i = ti + k
                if (i >= dDates.length()) return@mapNotNull null
                val hi = dHi?.doubleOrNull(i) ?: return@mapNotNull null
                val lo = dLo?.doubleOrNull(i) ?: return@mapNotNull null
                val pop = dPop?.intOrNull(i)
                val sky = (dCode?.optInt(i, DRY_CODE) ?: DRY_CODE).let { if (k == 0 && isWet(code)) it else likelyCode(it, pop) }
                Day(
                    label = if (k == 0) "Today" else LocalDate.parse(dDates.optString(i)).dayOfWeek.getDisplayName(TextStyle.SHORT, Locale.US),
                    // Today goes by the hours still to come, not all it has had.
                    code = SettledForecast.dayIconCode(sky, if (k == 0) null else rainOn(i)),
                    hiF = hi,
                    loF = lo,
                    pop = pop,
                    windy = sky <= DRY_CODE && (dWind?.doubleOrNull(i) ?: 0.0) >= WINDY_MPH,
                )
            }

            val pressure = hourly.optJSONArray("pressure_msl")
            val pNow = current.doubleOrNull("pressure_msl") ?: pressure?.doubleOrNull(idx)
            val pLater = pressure?.doubleOrNull(idx + 3)
            val trend = if (pNow == null || pLater == null) 0 else when {
                pLater - pNow > 1.0 -> 1
                pLater - pNow < -1.0 -> -1
                else -> 0
            }

            val alert = cache.optJSONObject("alert")?.let { a ->
                val event = a.optString("event").ifEmpty { null } ?: return@let null
                val until = a.optString("until").ifEmpty { null }?.let {
                    try {
                        LocalDateTime.ofInstant(java.time.OffsetDateTime.parse(it).toInstant(), zone)
                    } catch (e: Exception) {
                        null
                    }
                }
                // An alert that has run out since the fetch is no longer active.
                if (until != null && until.isBefore(now)) null else Alert(event, until, a.optString("id").ifEmpty { null })
            }

            return WidgetSnapshot(
                place = cache.optString("place").ifEmpty { "Home" },
                now = now,
                age = if (stale) ageLabel(ageMin) else null,
                tempF = tempF ?: return null,
                feelsF = if (stale) null else current.doubleOrNull("apparent_temperature"),
                code = code,
                isDay = isDay,
                humidity = if (stale) hourly.optJSONArray("relative_humidity_2m")?.intOrNull(idx) else current.intOrNull("relative_humidity_2m"),
                dewF = hourly.optJSONArray("dew_point_2m")?.doubleOrNull(idx),
                windMph = if (stale) hourly.optJSONArray("wind_speed_10m")?.doubleOrNull(idx) else current.doubleOrNull("wind_speed_10m"),
                gustMph = if (stale) hourly.optJSONArray("wind_gusts_10m")?.doubleOrNull(idx) else current.doubleOrNull("wind_gusts_10m"),
                windDeg = if (stale) hourly.optJSONArray("wind_direction_10m")?.doubleOrNull(idx) else current.doubleOrNull("wind_direction_10m"),
                pressureHpa = pNow,
                pressureTrend = trend,
                uv = hourly.optJSONArray("uv_index")?.doubleOrNull(idx),
                hiF = dHi?.doubleOrNull(ti),
                loF = dLo?.doubleOrNull(ti),
                rainChanceToday = dPop?.intOrNull(ti),
                hours = hours,
                days = days,
                aqi = cache.optJSONObject("aqi")?.intOrNull("us_aqi"),
                alert = alert,
                precipNote = precipNote(::codeAt, times, idx, code),
                sun = sunDay(daily, ti),
            )
        }

        fun ageLabel(minutes: Long): String {
            val hours = (minutes / 60.0).roundToInt()
            return if (hours < 48) "$hours hours old" else "${hours / 24} days old"
        }

        /** The index of the hour that contains [now], or null if the forecast doesn't reach it. */
        private fun hourIndex(times: JSONArray, now: LocalDateTime): Int? {
            val key = now.withMinute(0).withSecond(0).withNano(0)
            for (i in 0 until times.length()) {
                val t = try {
                    LocalDateTime.parse(times.optString(i))
                } catch (e: Exception) {
                    continue
                }
                if (!t.isBefore(key)) return i
            }
            return null
        }

        /** Cloud for light rain whose chance is too low to mention: settledCode in hourTimeline.js. */
        fun likelyCode(code: Int, pop: Int?): Int = if (code in LIGHT_RAIN && pop != null && pop < CHANCE_FROM) DRY_CODE else code

        fun isWet(code: Int): Boolean = ForecastSource.isWet(code)

        private fun precipNote(codes: (Int) -> Int, times: JSONArray, idx: Int, nowCode: Int): PrecipNote? {
            val span = minOf(NOTE_WINDOW, times.length() - idx)
            if (span <= 0) return null
            val codeAt = { j: Int -> if (j == 0) nowCode else codes(idx + j) }
            val wet = BooleanArray(span) { isWet(codeAt(it)) }
            val first = wet.indexOfFirst { it }
            if (first == -1) return null
            var last = first
            while (last + 1 < span && (wet[last + 1] || (last + 2 < span && wet[last + 2]))) last++
            var worst = codeAt(first)
            for (j in first..last) if (wet[j] && severity(codeAt(j)) > severity(worst)) worst = codeAt(j)
            var kind = kindOf(worst)
            fun at(j: Int) = WidgetFormat.hour(LocalDateTime.parse(times.optString(idx + j)))
            // Rain and snow are told apart, so the time given is for the one named. Storms and
            // ice still name the whole stretch.
            val hours = (first..last).filter { wet[it] }
            fun snowy(j: Int) = kindOf(codeAt(j)) == "Snow"
            if (kind == "Snow" && hours.any { !snowy(it) }) {
                val turn = hours.first { snowy(it) != snowy(first) }
                if (hours.none { it > turn && snowy(it) == snowy(first) }) {
                    kind = if (snowy(first)) "Snow" else "Rain"
                    if (first == 0) return PrecipNote(kind, "until", at(turn), if (snowy(first)) "rain" else "snow")
                } else kind = "Rain and snow"
            }
            return when {
                first > 0 -> PrecipNote(kind, "from", at(first))
                last >= span - 1 -> PrecipNote(kind, "for", "hours")
                else -> PrecipNote(kind, "until", at(last + 1))
            }
        }

        private fun severity(code: Int): Int = when (code) {
            95, 96, 97, 99 -> 5
            56, 57, 66, 67 -> 4
            68, in 71..77, 85, 86 -> 3
            65, 82 -> 2
            else -> 1
        }

        private fun kindOf(code: Int): String = when (code) {
            95, 96, 97, 99 -> "Storms"
            56, 57, 66, 67 -> "Freezing rain"
            68, in 71..77, 85, 86 -> "Snow"
            51, 53, 55 -> "Drizzle"
            else -> "Rain"
        }

        private fun sunDay(daily: JSONObject, ti: Int): SunDay? = try {
            SunDay(
                LocalDateTime.parse(daily.getJSONArray("sunrise").getString(ti)),
                LocalDateTime.parse(daily.getJSONArray("sunset").getString(ti)),
            )
        } catch (e: Exception) {
            null
        }

        private fun JSONArray.doubleOrNull(i: Int): Double? =
            if (i < 0 || i >= length() || isNull(i)) null else optDouble(i).takeIf { !it.isNaN() }

        private fun JSONArray.intOrNull(i: Int): Int? = doubleOrNull(i)?.roundToInt()

        private fun JSONObject.doubleOrNull(key: String): Double? =
            if (!has(key) || isNull(key)) null else optDouble(key).takeIf { !it.isNaN() }

        private fun JSONObject.intOrNull(key: String): Int? = doubleOrNull(key)?.roundToInt()
    }
}

/** The sky in one word, for a stretch of hours: the app's weather bands (HourlyForecast.jsx). */
enum class SkyBand(val label: String, val icon: Int, val color: Int, val share: Float) {
    SUNNY("Sunny", R.drawable.ic_band_sun, 0xfff0be3c.toInt(), 0.42f),
    CLEAR("Clear", R.drawable.ic_band_moon, 0xff5b74d6.toInt(), 0.46f),
    PARTLY("Partly cloudy", R.drawable.ic_band_part, 0xffc9d6e6.toInt(), 0.26f),
    PARTLY_NIGHT("Partly cloudy", R.drawable.ic_band_cloud, 0xffc9d6e6.toInt(), 0.26f),
    CLOUDY("Cloudy", R.drawable.ic_band_cloud, 0xffb4bfcc.toInt(), 0.22f),
    FOG("Fog", R.drawable.ic_band_fog, 0xffb4bfcc.toInt(), 0.30f),
    RAIN("Rain", R.drawable.ic_band_rain, 0xff6fa0ff.toInt(), 0.52f),
    SNOW("Snow", R.drawable.ic_band_snow, 0xffb3b4f2.toInt(), 0.48f),
    ICE("Ice", R.drawable.ic_band_snow, 0xff67d3e6.toInt(), 0.45f),
    STORMS("Storms", R.drawable.ic_band_storm, 0xffa07bf0.toInt(), 0.56f);

    companion object {
        fun of(code: Int, isDay: Boolean): SkyBand = when (code) {
            95, 96, 97, 99 -> STORMS
            56, 57, 66, 67 -> ICE
            68, in 71..77, 85, 86 -> SNOW
            in 51..65, in 80..82 -> RAIN
            4, 5, 6, 45, 48 -> FOG
            3 -> CLOUDY
            2 -> if (isDay) PARTLY else PARTLY_NIGHT
            else -> if (isDay) SUNNY else CLEAR
        }

        /**
         * The band for each point of a chart that steps two hours at a time. A point stands for
         * its own hour and the one before it, and shows the worse: an hour of rain isn't skipped.
         */
        fun forPoints(hours: List<WidgetSnapshot.Hour>, points: Int): List<SkyBand> = (0 until points).map { p ->
            val own = of(hours[p * 2].code, hours[p * 2].isDay)
            val before = hours.getOrNull(p * 2 - 1)?.let { of(it.code, it.isDay) } ?: return@map own
            if (before.rank > own.rank) before else own
        }
    }

    /** Which one a shared slot shows. Dry skies tie, so the slot's own hour wins. */
    private val rank: Int get() = if (ordinal < 6) 0 else ordinal
}

/** Labels and icons per WMO code, ported from `codes` in weatherCodes.js. */
object WeatherCodes {
    private class Entry(val label: String, val icon: Int, val nightIcon: Int = icon)

    private val CODES = mapOf(
        0 to Entry("Clear Sky", R.drawable.wx_sun, R.drawable.wx_moon),
        1 to Entry("Mainly Clear", R.drawable.wx_sun_small, R.drawable.wx_moon),
        2 to Entry("Partly Cloudy", R.drawable.wx_sun_cloud, R.drawable.wx_moon_cloud),
        3 to Entry("Overcast", R.drawable.wx_cloud),
        4 to Entry("Smoke", R.drawable.wx_haze, R.drawable.wx_haze_night),
        5 to Entry("Haze", R.drawable.wx_haze, R.drawable.wx_haze_night),
        6 to Entry("Dust", R.drawable.wx_haze, R.drawable.wx_haze_night),
        45 to Entry("Foggy", R.drawable.wx_fog),
        48 to Entry("Rime Fog", R.drawable.wx_fog),
        51 to Entry("Light Drizzle", R.drawable.wx_drizzle),
        53 to Entry("Moderate Drizzle", R.drawable.wx_drizzle),
        55 to Entry("Heavy Drizzle", R.drawable.wx_drizzle),
        56 to Entry("Light Freezing Drizzle", R.drawable.wx_freezing),
        57 to Entry("Freezing Drizzle", R.drawable.wx_freezing),
        61 to Entry("Light Rain", R.drawable.wx_rain_light),
        63 to Entry("Moderate Rain", R.drawable.wx_rain),
        65 to Entry("Heavy Rain", R.drawable.wx_rain_heavy),
        66 to Entry("Light Freezing Rain", R.drawable.wx_freezing),
        67 to Entry("Freezing Rain", R.drawable.wx_freezing),
        68 to Entry("Rain and Snow", R.drawable.wx_mix),
        71 to Entry("Light Snow", R.drawable.wx_snow_light),
        73 to Entry("Moderate Snow", R.drawable.wx_snow),
        75 to Entry("Heavy Snow", R.drawable.wx_snow_heavy),
        76 to Entry("Blizzard", R.drawable.wx_blizzard),
        77 to Entry("Sleet", R.drawable.wx_sleet),
        80 to Entry("Light Showers", R.drawable.wx_sun_rain, R.drawable.wx_moon_rain),
        81 to Entry("Moderate Showers", R.drawable.wx_rain),
        82 to Entry("Violent Showers", R.drawable.wx_rain_heavy),
        85 to Entry("Light Snow Showers", R.drawable.wx_snow_light),
        86 to Entry("Heavy Snow Showers", R.drawable.wx_snow_heavy),
        95 to Entry("Thunderstorm", R.drawable.wx_storm),
        // 96/99 are the strong-thunderstorm tier, not hail; see weatherCodes.js.
        96 to Entry("Heavy Thunderstorm", R.drawable.wx_storm_strong),
        97 to Entry("Hail", R.drawable.wx_hail),
        99 to Entry("Severe Thunderstorm", R.drawable.wx_storm_strong),
    )

    fun label(code: Int): String = CODES[code]?.label ?: "Unknown"

    /** Whether the wind is what you'd notice under a dry sky: withWind in weatherCodes.js. */
    private fun windy(snap: WidgetSnapshot) =
        snap.code in 0..3 && ((snap.windMph ?: 0.0) >= WidgetSnapshot.WINDY_MPH || (snap.gustMph ?: 0.0) >= 45)

    fun labelNow(snap: WidgetSnapshot): String = if (windy(snap)) "Windy" else label(snap.code)

    fun iconNow(snap: WidgetSnapshot, lightSurface: Boolean): Int =
        if (windy(snap)) R.drawable.wx_wind else icon(snap.code, snap.isDay, lightSurface)

    /** [lightSurface]: fog's mist is a mid-tone there, bright everywhere else. */
    fun icon(code: Int, isDay: Boolean, lightSurface: Boolean): Int {
        val e = CODES[code] ?: return R.drawable.wx_therm
        val icon = if (isDay) e.icon else e.nightIcon
        return if (icon == R.drawable.wx_fog && !lightSurface) R.drawable.wx_fog_bright else icon
    }

    /** The Sky style's background, matching the app's sky for this condition. */
    fun skyBackground(code: Int, isDay: Boolean): Int = when {
        code in 95..99 -> R.drawable.bg_sky_storm
        code == 45 || code == 48 || code in 4..6 -> R.drawable.bg_sky_fog
        code == 68 || code in 71..77 || code == 85 || code == 86 -> if (isDay) R.drawable.bg_sky_snow_day else R.drawable.bg_sky_snow_night
        code in 51..67 || code in 80..82 -> if (isDay) R.drawable.bg_sky_rain_day else R.drawable.bg_sky_rain_night
        code == 3 -> if (isDay) R.drawable.bg_sky_overcast_day else R.drawable.bg_sky_overcast_night
        code == 2 -> if (isDay) R.drawable.bg_sky_partly_day else R.drawable.bg_sky_partly_night
        else -> if (isDay) R.drawable.bg_sky_clear_day else R.drawable.bg_sky_clear_night
    }
}

/** Unit conversion and phrasing, in the units the page last synced. */
class WidgetFormat(private val units: NotifyStore.Units) {
    fun temp(f: Double): String =
        if (units.temp == "C") "${((f - 32) * 5 / 9).roundToInt()}°" else "${f.roundToInt()}°"

    fun hiLo(hi: Double?, lo: Double?): String =
        if (hi == null || lo == null) "" else "H ${temp(hi)} · L ${temp(lo)}"

    /** Number and unit apart, so the unit can be set smaller. */
    fun wind(mph: Double): Pair<String, String> = when (units.wind) {
        "kmh" -> "${(mph * 1.609344).roundToInt()}" to " km/h"
        "ms" -> "%.1f".format(Locale.US, mph * 0.44704) to " m/s"
        "kn" -> "${(mph * 0.868976).roundToInt()}" to " kn"
        else -> "${mph.roundToInt()}" to " mph"
    }

    fun pressure(hpa: Double): Pair<String, String> = when (units.pressure) {
        "hPa" -> "${hpa.roundToInt()}" to ""
        "mmHg" -> "${(hpa * 0.750062).roundToInt()}" to ""
        else -> "%.2f".format(Locale.US, hpa / 33.8639) to ""
    }

    companion object {
        private val DIRS = arrayOf("N", "NE", "E", "SE", "S", "SW", "W", "NW")

        fun direction(deg: Double): String = DIRS[(((deg / 45).roundToInt() % 8) + 8) % 8]

        /** 15:00 -> "3 PM", as the app's hourly strip labels hours. */
        fun hour(t: LocalDateTime): String {
            val h = t.hour
            return "${if (h % 12 == 0) 12 else h % 12} ${if (h < 12) "AM" else "PM"}"
        }

        /** 16:48 -> ("4:48", " PM"). */
        fun clock(t: LocalDateTime): Pair<String, String> {
            val h = t.hour
            return "${if (h % 12 == 0) 12 else h % 12}:%02d".format(Locale.US, t.minute) to if (h < 12) " AM" else " PM"
        }

        fun clockText(t: LocalDateTime): String = clock(t).let { it.first + it.second }
    }
}
