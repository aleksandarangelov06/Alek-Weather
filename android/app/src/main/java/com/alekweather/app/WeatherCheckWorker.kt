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
import androidx.work.workDataOf
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.time.LocalDate
import java.time.LocalDateTime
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

        // A run booked for the summary (see planSummary) or for rain starting soon
        // (see planSoon) does only that.
        val summaryRun = inputData.getString(KEY_MODE) == MODE_SUMMARY
        val soonRun = inputData.getString(KEY_MODE) == MODE_SOON
        val bookedRun = summaryRun || soonRun
        val now = LocalTime.now()
        val nowMinute = now.hour * 60 + now.minute
        val summaryDue = types.contains("tomorrow") &&
            store.notifiedDate("tomorrow") != LocalDate.now().toString() &&
            NotifyLogic.summaryDue(
                nowMinute, store.summaryAt, if (summaryRun) NotifyLogic.SUMMARY_EARLY_MIN else 0,
            )
        if (summaryRun && !summaryDue) return Result.success()
        val wantSoon = !summaryRun && types.contains("soon")
        if (soonRun && !wantSoon) return Result.success()

        var failed = false

        if (!bookedRun && types.contains("alerts")) {
            try {
                checkAlerts(store, lat, lon)
            } catch (e: Exception) {
                if (e !is HttpException || e.code !in 400..499) failed = true
            }
        }

        val wantRain = !bookedRun && types.contains("rain")
        if (wantRain || wantSoon || summaryDue) {
            try {
                val data = JSONObject(httpGet(forecastUrl(lat, lon, minutely = wantSoon)))
                val zone = zoneOf(data.optString("timezone"))
                // A run for rain starting soon reads only the nowcast, which the NWS doesn't change.
                if (!soonRun) {
                    try {
                        NwsForecast.overlay(data, lat, lon, zone) { url -> httpGet(url, nws = true) }
                    } catch (e: Exception) {
                        // Keep the Open-Meteo values.
                    }
                }
                if (wantRain) checkRain(store, data, zone, lat, lon)
                if (wantSoon) checkSoon(store, data, zone, lat, lon)
                if (summaryDue && !soonRun) checkTomorrow(store, data, lat, lon)
            } catch (e: OpenMeteoQuota.Blocked) {
            } catch (e: HttpException) {
                // A 429 has started the stand-down (in httpGet); don't retry into it.
                if (e.code != 429) failed = true
            } catch (e: Exception) {
                failed = true
            }
        }

        // Each hourly run books the summary's own run once its time is near.
        if (!bookedRun) planSummary(applicationContext, store)

        return if (failed) Result.retry() else Result.success()
    }

    /** What a tap on the notification opens, for the page's useNotificationOpen. */
    private fun openTarget(kind: String, lat: Double, lon: Double): JSONObject =
        JSONObject().put("kind", kind).put("lat", lat).put("lon", lon).apply {
            NotifyStore(applicationContext).placeName?.let { put("name", it) }
        }

    private fun checkAlerts(store: NotifyStore, lat: Double, lon: Double) {
        val point = "%.4f,%.4f".format(Locale.US, lat, lon)
        // status=actual leaves out NWS test and exercise messages.
        val url = "$NOAA_ALERTS_URL?point=$point&status=actual"
        val features = JSONObject(httpGet(url, nws = true)).optJSONArray("features") ?: return
        val seen = store.seenAlertIds()
        val quiet = NotifyLogic.inQuietHours(LocalTime.now().hour)
        val nowMs = System.currentTimeMillis()

        val alerts = (0 until features.length()).mapNotNull { features.optJSONObject(it) }
        // An update and the alert it replaces can both be listed; only the newest speaks.
        val superseded = alerts.flatMap { references(it.optJSONObject("properties")) }.toSet()

        val handled = mutableListOf<String>()
        val threads = mutableListOf<NotifyStore.AlertThread>()

        for (alert in alerts) {
            val id = alert.optString("id")
            if (id.isEmpty() || seen.contains(id)) continue
            if (id in superseded) {
                handled.add(id)
                continue
            }
            val props = alert.optJSONObject("properties") ?: JSONObject()
            val event = props.optString("event").ifEmpty { "Weather Alert" }
            val rank = NotifyLogic.alertRank(props.optString("severity"))

            // Updates and cancellations take over the notification of the alert they replace.
            val refs = references(props)
            val prior = refs.firstNotNullOfOrNull { ref ->
                store.alertThread(ref) ?: threads.firstOrNull { it.id == ref }
            }
            val tag = prior?.tag ?: refs.firstOrNull { it in seen } ?: id

            if (props.optString("messageType").equals("Cancel", ignoreCase = true)) {
                WeatherNotifier.cancel(applicationContext, tag)
                handled.add(id)
                continue
            }

            val endsAt = NotifyLogic.epochMillis(props.optString("ends"))
                ?: NotifyLogic.epochMillis(props.optString("expires"))
            if (endsAt != null && endsAt <= nowMs) {
                handled.add(id)
                continue
            }

            val urgent = NotifyLogic.isUrgentAlert(rank)
            val news = prior == null || NotifyLogic.alertUpdateIsNews(prior.event, prior.rank, event, rank)
            // Lesser alerts wait for morning. Left unmarked, they post then if still in effect.
            if (quiet && news && !urgent) continue

            val body = props.optString("headline").ifEmpty { null }
                ?: props.optString("areaDesc").substringBefore(';')
            WeatherNotifier.post(
                applicationContext,
                tag,
                if (urgent) WeatherNotifier.CHANNEL_SEVERE else WeatherNotifier.CHANNEL_ALERTS,
                event,
                body,
                R.drawable.ic_notify_alert,
                open = openTarget("alert", lat, lon).put("id", id).put("event", event),
                endsAt = endsAt,
                silent = !news,
            )
            handled.add(id)
            threads.add(NotifyStore.AlertThread(id, tag, event, rank))
        }
        store.markAlertsSeen(handled)
        store.rememberAlertThreads(threads)
    }

    /** Ids of the alerts this message updates or cancels, in the features' own id form. */
    private fun references(props: JSONObject?): List<String> {
        val refs = props?.optJSONArray("references") ?: return emptyList()
        return (0 until refs.length()).mapNotNull { i ->
            val ref = refs.optJSONObject(i) ?: return@mapNotNull null
            ref.optString("@id").ifEmpty { null }
                ?: ref.optString("identifier").ifEmpty { null }?.let { "$NOAA_ALERTS_BASE$it" }
        }
    }

    private fun checkRain(store: NotifyStore, data: JSONObject, zone: ZoneId, lat: Double, lon: Double) {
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
        if (peak == -1) {
            // Dry for the next 12 hours: an earlier "rain on the way" no longer holds.
            WeatherNotifier.cancel(applicationContext, RAIN_TAG)
            return
        }
        val worst = PRECIP[codes.optInt(start + peak, -1)] ?: return

        var from = peak
        while (from - 1 >= 0 && (wet[from - 1] || (from - 2 >= 0 && wet[from - 2]))) from--
        var to = peak
        while (to + 1 < span && (wet[to + 1] || (to + 2 < span && wet[to + 2]))) to++

        // Null when the forecast carried no chances for these hours.
        var peakProb: Int? = null
        if (probs != null) {
            for (j in from..to) {
                if (probs.isNull(start + j)) continue
                peakProb = maxOf(peakProb ?: 0, probs.optInt(start + j, 0))
            }
        }
        if (!NotifyLogic.likelyEnough(worst.severity, peakProb)) {
            WeatherNotifier.cancel(applicationContext, RAIN_TAG)
            return
        }

        val spellStart = parseHour(times.optString(start + from)) ?: return
        val spellEnd = parseHour(times.optString(start + to))?.plusHours(1) ?: return
        val (notify, remember) = NotifyLogic.rainDecision(
            store.rainEvent,
            NotifyLogic.RainEvent(spellStart, spellEnd, worst.severity),
        )
        if (!notify) {
            store.rainEvent = remember
            return
        }
        // Left unremembered, it notifies after quiet hours if still on the way.
        if (NotifyLogic.inQuietHours(LocalTime.now().hour) &&
            worst.severity < NotifyLogic.QUIET_BYPASS_SEVERITY
        ) return

        val startsIn = from
        val openEnded = to == span - 1
        val title = "${worst.label} ${NotifyLogic.whenTitle(startsIn, NotifyLogic.clock(nowHour + startsIn))}"
        val body = NotifyLogic.rainBody(
            worst.label, nowHour, startsIn, to - from + 1, if (openEnded) span - 1 else null, peakProb,
        )

        WeatherNotifier.post(
            applicationContext,
            RAIN_TAG,
            WeatherNotifier.CHANNEL_RAIN,
            title,
            body,
            worst.icon,
            open = openTarget("rain", lat, lon),
            endsAt = spellEnd.atZone(zone).toInstant().toEpochMilli(),
        )
        store.rainEvent = remember
    }

    /**
     * Rain or snow about to start where you are, from the 15-minute nowcast. Close enough,
     * it notifies now; an hour or two off, it books a run for half an hour before, when the
     * nowcast will know better.
     */
    private fun checkSoon(store: NotifyStore, data: JSONObject, zone: ZoneId, lat: Double, lon: Double) {
        val minutely = data.optJSONObject("minutely_15") ?: return
        val times = minutely.optJSONArray("time") ?: return
        val precip = minutely.optJSONArray("precipitation") ?: return
        val codes = minutely.optJSONArray("weather_code")
        val slots = (0 until times.length()).mapNotNull { i ->
            val end = parseHour(times.optString(i)) ?: return@mapNotNull null
            val mm = if (precip.isNull(i)) null else precip.optDouble(i).takeUnless { it.isNaN() }
            NotifyLogic.Slot(end, mm, SNOW_CODES.contains(codes?.optInt(i, -1) ?: -1))
        }
        val now = LocalDateTime.now(zone)
        val soon = NotifyLogic.soonRain(slots, now) ?: return
        if (!NotifyLogic.soonIsNew(store.soonStart, soon.start)) return

        if (soon.minutesAway > NotifyLogic.SOON_NOTIFY_MIN) {
            planSoon(applicationContext, soon.minutesAway - NotifyLogic.SOON_LEAD_MIN)
            return
        }
        // Left unremembered, a later check can still send it once quiet hours end.
        if (NotifyLogic.inQuietHours(LocalTime.now().hour) && !NotifyLogic.soonBypassesQuiet(soon.mm)) return

        WeatherNotifier.post(
            applicationContext,
            SOON_TAG,
            WeatherNotifier.CHANNEL_SOON,
            NotifyLogic.soonTitle(soon),
            NotifyLogic.soonBody(soon, NotifyLogic.clockMinute(soon.start)),
            if (soon.snow) R.drawable.ic_notify_snow else R.drawable.ic_notify_rain,
            open = openTarget("soon", lat, lon),
            // Old news an hour after it should have started.
            endsAt = soon.start.plusHours(1).atZone(zone).toInstant().toEpochMilli(),
        )
        store.soonStart = soon.start
    }

    private fun parseHour(iso: String): LocalDateTime? = try {
        LocalDateTime.parse(iso)
    } catch (e: Exception) {
        null
    }

    private fun severityAt(codes: JSONArray, index: Int): Int =
        PRECIP[codes.optInt(index, -1)]?.severity ?: 0

    /** The caller has checked that the summary is due and hasn't gone out today. */
    private fun checkTomorrow(store: NotifyStore, data: JSONObject, lat: Double, lon: Double) {
        val today = LocalDate.now().toString()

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

        // Compare tomorrow with up to the next 4 days, as WeatherOverview does.
        val compareCount = minOf(4, highs.length() - 2)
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
                else -> ""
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
        // The same bands as windWord in src/utils/briefing.js.
        val wind = daily.optJSONArray("wind_speed_10m_max")?.optDouble(1, Double.NaN) ?: Double.NaN
        val gust = daily.optJSONArray("wind_gusts_10m_max")?.optDouble(1, Double.NaN) ?: Double.NaN
        val sustained = if (wind.isNaN()) 0.0 else wind
        val gusts = if (gust.isNaN()) 0.0 else gust
        val windNote = when {
            gusts >= 45 || sustained >= 30 -> ", very windy"
            gusts >= 30 || sustained >= 20 -> ", windy"
            gusts >= 22 || sustained >= 14 -> ", breezy"
            else -> ""
        }

        val unit = store.unit
        // What to wear leads, as on the Briefing card; then the numbers.
        val outfit = daily.optJSONArray("time")?.optString(1)?.ifEmpty { null }?.let { tomorrowOutfit(data, it) }
        WeatherNotifier.post(
            applicationContext,
            "tomorrow-weather",
            WeatherNotifier.CHANNEL_DAILY,
            "Tomorrow's Weather",
            (outfit?.let { "$it. " } ?: "") +
                "High ${fmtTemp(high, unit)}, Low ${fmtTemp(low, unit)}$condition$windNote$weekContext.",
            icon,
            open = openTarget("tomorrow", lat, lon),
        )
        store.markNotifiedDate("tomorrow", today)
    }

    /**
     * What to wear on [dateStr] (the place's local date): the 6 to 10 AM chill, the
     * afternoon's warmth and the evening's, and any rain or snow from 6 AM to 10 PM.
     */
    private fun tomorrowOutfit(data: JSONObject, dateStr: String): String? {
        val hourly = data.optJSONObject("hourly") ?: return null
        val times = hourly.optJSONArray("time") ?: return null
        val feels = hourly.optJSONArray("apparent_temperature") ?: return null
        val codes = hourly.optJSONArray("weather_code")
        val probs = hourly.optJSONArray("precipitation_probability")
        var morning = Double.NaN
        var afternoon = Double.NaN
        var evening = Double.NaN
        var sureKind: String? = null
        var maybeKind: String? = null
        for (i in 0 until times.length()) {
            val t = times.optString(i)
            if (!t.startsWith(dateStr) || t.length < 13) continue
            val h = t.substring(11, 13).toIntOrNull() ?: continue
            val f = if (feels.isNull(i)) Double.NaN else feels.optDouble(i)
            if (!f.isNaN()) {
                when (h) {
                    in 6..9 -> morning = if (morning.isNaN()) f else minOf(morning, f)
                    in 12..17 -> afternoon = if (afternoon.isNaN()) f else maxOf(afternoon, f)
                    in 18..21 -> evening = if (evening.isNaN()) f else minOf(evening, f)
                }
            }
            if (h !in 6..21 || codes == null) continue
            val code = codes.optInt(i, -1)
            val pop = if (probs == null || probs.isNull(i)) null else probs.optInt(i)
            val kind = when {
                SNOW_CODES.contains(code) || FREEZING_CODES.contains(code) -> "boots"
                RAIN_CODES.contains(code) || SHOWER_CODES.contains(code) || THUNDER_CODES.contains(code) -> "umbrella"
                pop != null && pop >= 50 -> "umbrella"
                else -> null
            } ?: continue
            // Boots outrank an umbrella.
            if (pop == null || pop >= 40) {
                if (sureKind != "boots") sureKind = kind
            } else if (pop >= 20) {
                if (maybeKind != "boots") maybeKind = kind
            }
        }
        return NotifyLogic.outfitText(
            morning.takeUnless { it.isNaN() },
            afternoon.takeUnless { it.isNaN() },
            evening.takeUnless { it.isNaN() },
            sureKind ?: maybeKind,
            sureKind != null,
        )
    }

    /** Forecasts are fetched in Fahrenheit; the page's unit choice is applied here. */
    private fun fmtTemp(fahrenheit: Double, unit: String): String =
        if (unit == "C") "${((fahrenheit - 32) * 5 / 9).roundToInt()}°" else "${fahrenheit.roundToInt()}°"

    private fun zoneOf(timezone: String): ZoneId = try {
        if (timezone.isEmpty()) ZoneId.systemDefault() else ZoneId.of(timezone)
    } catch (e: Exception) {
        ZoneId.systemDefault()
    }

    private fun forecastUrl(lat: Double, lon: Double, minutely: Boolean): String = buildString {
        append(FORECAST_URL)
        append("?latitude=").append(lat)
        append("&longitude=").append(lon)
        append("&hourly=weather_code,precipitation_probability,apparent_temperature")
        append("&daily=weather_code,temperature_2m_max,temperature_2m_min,wind_speed_10m_max,wind_gusts_10m_max")
        append("&temperature_unit=fahrenheit&wind_speed_unit=mph")
        // Three hours of the 15-minute nowcast, plus the step just past (rain that just stopped).
        if (minutely) append("&minutely_15=precipitation,weather_code&forecast_minutely_15=12&past_minutely_15=1")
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
        /** Prefix that turns a CAP identifier into the id the alerts feed uses. */
        private const val NOAA_ALERTS_BASE = "https://api.weather.gov/alerts/"
        internal const val NWS_USER_AGENT =
            "AlekWeatherApp/1.0 (angelov6+alekweather@terpmail.umd.edu)"

        /** What one WMO weather code means for the notification. */
        private data class Precip(val severity: Int, val label: String, val icon: Int)

        private val PRECIP = mapOf(
            99 to Precip(100, "Severe Thunderstorms", R.drawable.ic_notify_storm),
            96 to Precip(98, "Heavy Thunderstorms", R.drawable.ic_notify_storm),
            95 to Precip(95, "Thunderstorms", R.drawable.ic_notify_storm),
            67 to Precip(90, "Freezing Rain", R.drawable.ic_notify_ice),
            66 to Precip(85, "Light Freezing Rain", R.drawable.ic_notify_ice),
            57 to Precip(80, "Freezing Drizzle", R.drawable.ic_notify_ice),
            56 to Precip(75, "Light Freezing Drizzle", R.drawable.ic_notify_ice),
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

        /** One notification for precipitation, replaced as the forecast changes. */
        private const val RAIN_TAG = "rain-forecast"

        /** One notification for rain starting soon. */
        private const val SOON_TAG = "rain-soon"

        private const val PERIODIC_WORK = "weather-check"
        private const val ONE_SHOT_WORK = "weather-check-now"
        private const val SUMMARY_WORK = "weather-summary"
        private const val SOON_WORK = "weather-soon"

        private const val KEY_MODE = "mode"
        private const val MODE_SUMMARY = "summary"
        private const val MODE_SOON = "soon"

        /** Book the summary's own run when it is due within this long (hourly runs, plus slack). */
        private const val PLAN_AHEAD_SEC = 75 * 60L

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
            WorkManager.getInstance(context).cancelUniqueWork(SUMMARY_WORK)
            WorkManager.getInstance(context).cancelUniqueWork(SOON_WORK)
        }

        /** A run in [minutes] that only looks again at rain starting soon. */
        fun planSoon(context: Context, minutes: Long) {
            val request = OneTimeWorkRequestBuilder<WeatherCheckWorker>()
                .setInitialDelay(minutes.coerceAtLeast(1), TimeUnit.MINUTES)
                .setInputData(workDataOf(KEY_MODE to MODE_SOON))
                .setConstraints(
                    Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build(),
                )
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(SOON_WORK, ExistingWorkPolicy.REPLACE, request)
        }

        /**
         * The hourly check alone would send tomorrow's summary at a different minute each
         * day. When the chosen time is near, this books a run for that minute. If it is
         * late (Doze), the hourly check sends the summary instead, within the grace period.
         */
        fun planSummary(context: Context, store: NotifyStore = NotifyStore(context)) {
            val wm = WorkManager.getInstance(context)
            if (!store.enabled || !store.types.contains("tomorrow")) {
                wm.cancelUniqueWork(SUMMARY_WORK)
                return
            }
            if (store.notifiedDate("tomorrow") == LocalDate.now().toString()) return
            val delay = NotifyLogic.secondsUntil(LocalTime.now(), store.summaryAt)
            if (delay > PLAN_AHEAD_SEC) return
            val request = OneTimeWorkRequestBuilder<WeatherCheckWorker>()
                .setInitialDelay(delay, TimeUnit.SECONDS)
                .setInputData(workDataOf(KEY_MODE to MODE_SUMMARY))
                .setConstraints(
                    Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build(),
                )
                .build()
            wm.enqueueUniqueWork(SUMMARY_WORK, ExistingWorkPolicy.REPLACE, request)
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
