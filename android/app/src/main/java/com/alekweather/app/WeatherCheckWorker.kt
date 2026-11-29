package com.alekweather.app

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.util.Locale
import java.util.concurrent.TimeUnit
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.roundToInt

class WeatherCheckWorker(context: Context, params: WorkerParameters) : Worker(context, params) {

    override fun doWork(): Result {
        val store = NotifyStore(applicationContext)
        if (!store.enabled) return Result.success()
        // The grant can be revoked from system settings while the app is closed.
        if (!WeatherNotifier.canPost(applicationContext)) return Result.success()

        val lat = store.latitude ?: return Result.success()
        val lon = store.longitude ?: return Result.success()
        val types = store.types
        if (types.isEmpty()) return Result.success()

        var failed = false

        if (types.contains("alerts")) {
            try {
                checkAlerts(store, lat, lon)
            } catch (e: Exception) {
                if (e !is HttpException || e.code !in 400..499) failed = true
            }
        }

        if (types.contains("rain") || types.contains("tomorrow")) {
            try {
                val data = JSONObject(httpGet(forecastUrl(lat, lon)))
                val zone = zoneOf(data.optString("timezone"))
                try {
                    NwsForecast.overlay(data, lat, lon, zone) { url -> httpGet(url, nws = true) }
                } catch (e: Exception) {
                    // Keep the Open-Meteo values.
                }
                if (types.contains("rain")) checkRain(store, data, zone)
                if (types.contains("tomorrow")) checkTomorrow(store, data, zone)
            } catch (e: OpenMeteoQuota.Blocked) {
            } catch (e: HttpException) {
                // A 429 has started the stand-down (in httpGet); don't retry into it.
                if (e.code != 429) failed = true
            } catch (e: Exception) {
                failed = true
            }
        }

        return if (failed) Result.retry() else Result.success()
    }

    private fun checkAlerts(store: NotifyStore, lat: Double, lon: Double) {
        val point = "%.4f,%.4f".format(Locale.US, lat, lon)
        val url = "$NOAA_ALERTS_URL?point=$point"
        val features = JSONObject(httpGet(url, nws = true)).optJSONArray("features") ?: return
        val seen = store.seenAlertIds()
        val fired = mutableListOf<String>()

        for (i in 0 until features.length()) {
            val alert = features.optJSONObject(i) ?: continue
            val id = alert.optString("id")
            if (id.isEmpty() || seen.contains(id)) continue
            val props = alert.optJSONObject("properties")
            val title = props?.optString("event")?.ifEmpty { null } ?: "Weather Alert"
            val body = props?.optString("headline")?.ifEmpty { null }
                ?: props?.optString("areaDesc")?.substringBefore(';')
                ?: ""
            WeatherNotifier.post(applicationContext, id, title, body, R.drawable.ic_notify_alert)
            fired.add(id)
        }
        store.markAlertsSeen(fired)
    }

    private fun checkRain(store: NotifyStore, data: JSONObject, zone: ZoneId) {
        val today = LocalDate.now(zone).toString()

        val hourly = data.optJSONObject("hourly") ?: return
        val times = hourly.optJSONArray("time") ?: return
        val codes = hourly.optJSONArray("weather_code") ?: return
        val probs = hourly.optJSONArray("precipitation_probability")

        val nowHour = LocalTime.now(zone).hour
        val nowKey = "${today}T%02d:00".format(Locale.US, nowHour)
        var start = -1
        for (i in 0 until times.length()) {
            if (times.optString(i).startsWith(nowKey)) { start = i; break }
        }
        if (start == -1) return

        val span = minOf(WINDOW_HOURS, codes.length() - start)
        if (span <= 0) return
        val wet = BooleanArray(span) { PRECIP.containsKey(codes.optInt(start + it, -1)) }

        var peak = -1
        for (j in 0 until span) {
            if (!wet[j]) continue
            if (peak == -1 || severityAt(codes, start + j) > severityAt(codes, start + peak)) peak = j
        }
        if (peak == -1) return
        val worst = PRECIP[codes.optInt(start + peak, -1)] ?: return

        var from = peak
        while (from - 1 >= 0 && (wet[from - 1] || (from - 2 >= 0 && wet[from - 2]))) from--
        var to = peak
        while (to + 1 < span && (wet[to + 1] || (to + 2 < span && wet[to + 2]))) to++

        if (inQuietHours(zone) && worst.severity < QUIET_BYPASS_SEVERITY) return

        val prior = store.notifiedDate("rain")
        if (prior != null && prior.substringBefore('|') == today &&
            worst.severity <= (prior.substringAfter('|', "").toIntOrNull() ?: 0)
        ) return

        val startsIn = from
        val hours = to - from + 1
        val openEnded = to == span - 1

        var peakProb = 0
        if (probs != null) {
            for (j in from..to) peakProb = maxOf(peakProb, probs.optInt(start + j, 0))
        }

        val title = "${worst.label} ${whenTitle(startsIn, clock(nowHour + startsIn))}"
        val body = buildString {
            append(worst.label.lowercase(Locale.US).replaceFirstChar { it.uppercase() })
            append(' ')
            append(
                when {
                    startsIn <= 0 -> "starting now"
                    startsIn == 1 -> "starting within the hour"
                    startsIn <= 3 -> "starting in about $startsIn hours"
                    else -> "starting around ${clock(nowHour + startsIn)}"
                },
            )
            append(
                when {
                    openEnded -> ", continuing past ${clock(nowHour + span - 1)}"
                    hours <= 1 -> ", clearing within the hour"
                    else -> ", lasting about $hours hours"
                },
            )
            append('.')
            if (peakProb in 1 until CONFIDENT_PROB) append(" Chance peaks at $peakProb%.")
        }

        WeatherNotifier.post(applicationContext, "rain-forecast", title, body, worst.icon)
        store.markNotifiedDate("rain", "$today|${worst.severity}")
    }

    private fun severityAt(codes: JSONArray, index: Int): Int =
        PRECIP[codes.optInt(index, -1)]?.severity ?: 0

    /** "Heavy Rain" + this = the notification title. */
    private fun whenTitle(hoursAway: Int, clock: String): String = when {
        hoursAway <= 0 -> "Starting Now"
        hoursAway == 1 -> "Within the Hour"
        hoursAway <= 3 -> "in $hoursAway Hours"
        else -> "at $clock"
    }

    /** 15 -> "3 PM". Hours past 23 wrap, since they are offsets from now. */
    private fun clock(hour: Int): String {
        val h = ((hour % 24) + 24) % 24
        val h12 = if (h % 12 == 0) 12 else h % 12
        return "$h12 ${if (h < 12) "AM" else "PM"}"
    }

    private fun checkTomorrow(store: NotifyStore, data: JSONObject, zone: ZoneId) {
        val today = LocalDate.now(zone).toString()
        if (store.notifiedDate("tomorrow") == today) return
        if (LocalTime.now(zone).hour !in TOMORROW_HOUR_START until TOMORROW_HOUR_END) return

        val daily = data.optJSONObject("daily") ?: return
        val highs = daily.optJSONArray("temperature_2m_max") ?: return
        val lows = daily.optJSONArray("temperature_2m_min") ?: return
        // [0] = today, [1] = tomorrow, [2..] = rest of the week.
        if (highs.length() < 2 || lows.length() < 2) return
        if (highs.isNull(1) || lows.isNull(1)) return

        val high = highs.optDouble(1)
        val low = lows.optDouble(1)
        if (high.isNaN() || low.isNaN()) return
        val avg = (high + low) / 2

        // Compare tomorrow with days 2-4, the same window WeatherOverview uses.
        val compareCount = minOf(3, highs.length() - 2)
        var weekContext = ""
        if (compareCount >= 2) {
            var sum = 0.0
            for (i in 2..compareCount + 1) sum += (highs.optDouble(i) + lows.optDouble(i)) / 2
            val diff = avg - sum / compareCount
            weekContext = when {
                diff > 8 -> ", notably warmer than the rest of the week"
                diff > 3 -> ", warmer than the rest of the week"
                diff < -8 -> ", notably cooler than the rest of the week"
                diff < -3 -> ", cooler than the rest of the week"
                else -> ", about the same as the rest of the week"
            }
        }

        val code = daily.optJSONArray("weather_code")?.optInt(1, -1) ?: -1
        val (condition, icon) = when {
            THUNDER_CODES.contains(code) -> " with thunderstorms" to R.drawable.ic_notify_storm
            FREEZING_CODES.contains(code) -> " with freezing rain" to R.drawable.ic_notify_ice
            SNOW_CODES.contains(code) -> " with snow" to R.drawable.ic_notify_snow
            SHOWER_CODES.contains(code) -> " with showers" to R.drawable.ic_notify_rain
            RAIN_CODES.contains(code) -> " with rain" to R.drawable.ic_notify_rain
            FOG_CODES.contains(code) -> " and foggy" to R.drawable.ic_notify_cloud
            code == 3 -> " and overcast" to R.drawable.ic_notify_cloud
            code == 2 -> " and partly cloudy" to R.drawable.ic_notify_sun
            code == 0 || code == 1 -> " and mostly sunny" to R.drawable.ic_notify_sun
            else -> "" to R.drawable.ic_notify_sun
        }

        // Wind only earns a mention when it is the thing you would have noticed.
        val wind = daily.optJSONArray("wind_speed_10m_max")?.optDouble(1, Double.NaN) ?: Double.NaN
        val windNote = when {
            wind.isNaN() -> ""
            wind >= WINDY_MPH -> ", windy"
            wind >= BREEZY_MPH -> ", breezy"
            else -> ""
        }

        val unit = store.unit
        WeatherNotifier.post(
            applicationContext,
            "tomorrow-weather",
            "Tomorrow's Weather",
            "High ${fmtTemp(high, unit)}, Low ${fmtTemp(low, unit)}$condition$windNote$weekContext.",
            icon,
        )
        store.markNotifiedDate("tomorrow", today)
    }

    /** Forecasts are fetched in Fahrenheit; the page's unit choice is applied here. */
    private fun fmtTemp(fahrenheit: Double, unit: String): String =
        if (unit == "C") "${((fahrenheit - 32) * 5 / 9).roundToInt()}°" else "${fahrenheit.roundToInt()}°"

    /** Overnight, when a phone buzzing about drizzle is worse than silence. */
    private fun inQuietHours(zone: ZoneId): Boolean =
        LocalTime.now(zone).hour.let { it >= QUIET_HOUR_START || it < QUIET_HOUR_END }

    private fun zoneOf(timezone: String): ZoneId = try {
        if (timezone.isEmpty()) ZoneId.systemDefault() else ZoneId.of(timezone)
    } catch (e: Exception) {
        ZoneId.systemDefault()
    }

    private fun forecastUrl(lat: Double, lon: Double): String = buildString {
        append(FORECAST_URL)
        append("?latitude=").append(lat)
        append("&longitude=").append(lon)
        append("&hourly=weather_code,precipitation_probability")
        append("&daily=weather_code,temperature_2m_max,temperature_2m_min,wind_speed_10m_max")
        append("&temperature_unit=fahrenheit&wind_speed_unit=mph")
        append("&timezone=auto&forecast_days=7")
    }

    private fun httpGet(url: String, nws: Boolean = false): String {
        if (!nws) OpenMeteoQuota.check(applicationContext)
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 15000
            readTimeout = 15000
            if (nws) setRequestProperty("User-Agent", NWS_USER_AGENT)
        }
        try {
            if (conn.responseCode == 429 && !nws) {
                OpenMeteoQuota.note429(applicationContext, conn.errorStream?.bufferedReader()?.use { it.readText() })
            }
            if (conn.responseCode !in 200..299) throw HttpException(conn.responseCode)
            return conn.inputStream.bufferedReader().use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }

    private class HttpException(val code: Int) : IOException("HTTP $code")

    companion object {
        private const val FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
        internal const val NOAA_ALERTS_URL = "https://api.weather.gov/alerts/active"
        internal const val NWS_USER_AGENT =
            "AlekWeatherApp/1.0 (angelov6+alekweather@terpmail.umd.edu)"

        /** What one WMO weather code means for the notification. */
        private data class Precip(val severity: Int, val label: String, val icon: Int)

        private val PRECIP = mapOf(
            99 to Precip(100, "Severe Thunderstorms", R.drawable.ic_notify_storm),
            96 to Precip(98, "Heavy Thunderstorms", R.drawable.ic_notify_storm),
            95 to Precip(95, "Thunderstorms", R.drawable.ic_notify_storm),
            67 to Precip(90, "Heavy Freezing Rain", R.drawable.ic_notify_ice),
            66 to Precip(85, "Freezing Rain", R.drawable.ic_notify_ice),
            57 to Precip(80, "Freezing Drizzle", R.drawable.ic_notify_ice),
            56 to Precip(75, "Freezing Drizzle", R.drawable.ic_notify_ice),
            82 to Precip(70, "Violent Downpours", R.drawable.ic_notify_rain),
            75 to Precip(65, "Heavy Snow", R.drawable.ic_notify_snow),
            86 to Precip(63, "Heavy Snow Showers", R.drawable.ic_notify_snow),
            65 to Precip(60, "Heavy Rain", R.drawable.ic_notify_rain),
            73 to Precip(50, "Snow", R.drawable.ic_notify_snow),
            63 to Precip(46, "Rain", R.drawable.ic_notify_rain),
            81 to Precip(45, "Rain Showers", R.drawable.ic_notify_rain),
            55 to Precip(40, "Heavy Drizzle", R.drawable.ic_notify_rain),
            71 to Precip(30, "Light Snow", R.drawable.ic_notify_snow),
            85 to Precip(28, "Light Snow Showers", R.drawable.ic_notify_snow),
            77 to Precip(26, "Snow Grains", R.drawable.ic_notify_snow),
            61 to Precip(25, "Light Rain", R.drawable.ic_notify_rain),
            80 to Precip(24, "Light Showers", R.drawable.ic_notify_rain),
            53 to Precip(20, "Drizzle", R.drawable.ic_notify_rain),
            51 to Precip(18, "Light Drizzle", R.drawable.ic_notify_rain),
        )

        /** Codes that describe tomorrow in one phrase, for the daily summary. */
        private val RAIN_CODES = setOf(51, 53, 55, 61, 63, 65)
        private val SHOWER_CODES = setOf(80, 81, 82)
        private val SNOW_CODES = setOf(71, 73, 75, 77, 85, 86)
        private val THUNDER_CODES = setOf(95, 96, 99)
        private val FREEZING_CODES = setOf(56, 57, 66, 67)
        private val FOG_CODES = setOf(45, 48)

        /** How far ahead the precipitation scan looks. */
        private const val WINDOW_HOURS = 12
        /** At or above this chance, the forecast speaks for itself. */
        private const val CONFIDENT_PROB = 90
        private const val QUIET_BYPASS_SEVERITY = 70

        /** Rain and tomorrow hold off overnight; alerts never do. */
        private const val QUIET_HOUR_START = 22
        private const val QUIET_HOUR_END = 7
        private const val TOMORROW_HOUR_START = 17
        private const val TOMORROW_HOUR_END = 22

        /** Sustained wind (mph) that gets a mention in tomorrow's summary. */
        private const val BREEZY_MPH = 20
        private const val WINDY_MPH = 30

        private const val PERIODIC_WORK = "weather-check"
        private const val ONE_SHOT_WORK = "weather-check-now"

        fun schedule(context: Context) {
            val request = PeriodicWorkRequestBuilder<WeatherCheckWorker>(1, TimeUnit.HOURS)
                .setConstraints(
                    Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build(),
                )
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                PERIODIC_WORK,
                ExistingPeriodicWorkPolicy.UPDATE,
                request,
            )
        }

        fun cancel(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(PERIODIC_WORK)
        }

        fun checkNow(context: Context) {
            val request = OneTimeWorkRequestBuilder<WeatherCheckWorker>()
                .setConstraints(
                    Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build(),
                )
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                ONE_SHOT_WORK,
                ExistingWorkPolicy.KEEP,
                request,
            )
        }
    }
}
