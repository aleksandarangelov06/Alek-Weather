package com.alekweather.app

import android.content.Context
import android.os.Build
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import org.json.JSONObject

/**
 * The forecast for the widgets' place, and for the notifications' when that is another: the app's
 * own reading when it has one, else one fetched here. The widgets, the notifications and the
 * watch all show it.
 */
object WidgetData {
    private const val CACHE_FILE = "widget_forecast.json"
    private const val NOTIFY_FILE = "notify_forecast.json"
    private const val NWS_HOST = "https://api.weather.gov/"
    private const val AQI_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"

    /** The cached forecast, or null when there is none for the widgets' place. */
    fun cache(context: Context): JSONObject? {
        val store = NotifyStore(context)
        return cache(context, store.latitude ?: return null, store.longitude ?: return null)
    }

    private fun cache(context: Context, lat: Double, lon: Double): JSONObject? {
        val file = File(context.filesDir, fileFor(context, lat, lon) ?: return null)
        if (!file.exists()) return null
        val json = try {
            JSONObject(file.readText())
        } catch (e: Exception) {
            return null
        }
        return json.takeIf { near(it, lat, lon) }
    }

    /** Null for a place that is neither the widgets' nor the notifications'. */
    private fun fileFor(context: Context, lat: Double, lon: Double): String? {
        val store = NotifyStore(context)
        return when {
            same(lat, lon, store.latitude, store.longitude) -> CACHE_FILE
            same(lat, lon, store.notifyLatitude, store.notifyLongitude) -> NOTIFY_FILE
            else -> null
        }
    }

    private fun same(lat: Double, lon: Double, toLat: Double?, toLon: Double?) =
        toLat != null && toLon != null && abs(lat - toLat) <= 1e-3 && abs(lon - toLon) <= 1e-3

    private fun near(json: JSONObject, lat: Double, lon: Double) = same(json.optDouble("lat"), json.optDouble("lon"), lat, lon)

    private fun nameOf(context: Context, file: String): String =
        NotifyStore(context).let { if (file == CACHE_FILE) it.placeName else it.notifyPlaceName } ?: "Home"

    /**
     * Stores the reading the app has on screen. False when it isn't for a followed place and the
     * source in Settings, or is older than what is held.
     */
    fun fromApp(context: Context, json: String): Boolean {
        val reading = try {
            JSONObject(json)
        } catch (e: Exception) {
            return false
        }
        synchronized(this) {
            val source = NotifyStore(context).forecastSource
            val lat = reading.optDouble("lat")
            val lon = reading.optDouble("lon")
            val file = fileFor(context, lat, lon) ?: return false
            if (reading.optString("source") != source) return false
            // The same time is news too: the radar and the air quality come in after the forecast.
            val held = cache(context, lat, lon)
            if (held != null && sameSource(held, source) && held.optLong("fetchedAt") > reading.optLong("fetchedAt")) return false
            write(context, file, reading.put("place", nameOf(context, file)).put("app", true))
        }
        WearSync.pushReading(context)
        return true
    }

    /** Whether the widgets hold the app's own reading, for the source in Settings, from after [since]. */
    fun hasAppReading(context: Context, since: Long): Boolean = isFresh(context, cache(context), since) { it.optBoolean("app") }

    private fun isFresh(context: Context, held: JSONObject?, since: Long, also: (JSONObject) -> Boolean = { true }): Boolean =
        held != null && also(held) && sameSource(held, NotifyStore(context).forecastSource) && held.optLong("fetchedAt") >= since

    private fun sameSource(held: JSONObject, source: String) = held.optString("source", ForecastSource.AUTO) == source

    /** Write then rename, so a widget update racing the fetch never reads half a file. */
    private fun write(context: Context, file: String, json: JSONObject) {
        val tmp = File(context.filesDir, "$file.tmp")
        tmp.writeText(json.toString())
        tmp.renameTo(File(context.filesDir, file))
    }

    @Synchronized
    private fun keep(context: Context, json: JSONObject, startedAt: Long): JSONObject {
        val lat = json.optDouble("lat")
        val lon = json.optDouble("lon")
        val held = cache(context, lat, lon)
        val app = { r: JSONObject -> r.optBoolean("app") }
        // The app loaded while this was out, and its reading has the radar in it.
        if (held != null && isFresh(context, held, startedAt, app)) return held
        // From a tap just after the app was open: what its radar saw still holds.
        if (held != null && isFresh(context, held, startedAt - MainActivity.WIDGET_FRESH_MS, app)) {
            val seen = held.optJSONObject("forecast")?.optJSONObject("current")
            if (seen != null && !seen.isNull("weather_code")) {
                json.optJSONObject("forecast")?.optJSONObject("current")
                    ?.put("weather_code", seen.get("weather_code"))?.put("weather_code_confirmed", true)
            }
        }
        fileFor(context, lat, lon)?.let { write(context, it, json) }
        return json
    }

    /** The reading held for a place while it is only minutes old, or null. */
    fun recent(context: Context, lat: Double, lon: Double): JSONObject? =
        cache(context, lat, lon)?.takeIf { isFresh(context, it, System.currentTimeMillis() - MainActivity.WIDGET_FRESH_MS) }

    /** Fetches and stores a fresh forecast. Throws if the forecast itself can't be had. */
    fun fetch(context: Context, lat: Double, lon: Double): JSONObject {
        val startedAt = System.currentTimeMillis()
        val source = NotifyStore(context).forecastSource
        val nws = { url: String -> httpGet(url, nws = url.startsWith(NWS_HOST)) }

        // Another country's own alerts, where it has them.
        val abroad = WorldAlerts.Source.values().filter { it.covers(lat, lon) }.flatMap { country ->
            try {
                WorldAlerts.fetch(country, lat, lon) { httpGet(it, agent = "AlekWeather-Android") }.map { it.feature }
            } catch (e: Exception) {
                emptyList()
            }
        }
        // Null when they couldn't be had.
        val alerts = try {
            SettledForecast.nwsAlerts(lat, lon, nws)
        } catch (e: Exception) {
            null
        }
        val data = SettledForecast.fetch(lat, lon, source, alerts, grid = true, openMeteo = { httpGet(it, quota = context) }, nws = nws)

        // Only the widgets show it from here.
        val aqi = if (!WidgetKind.anyPlaced(context)) null else try {
            JSONObject(httpGet("$AQI_URL?latitude=$lat&longitude=$lon&current=us_aqi&timezone=auto", quota = context))
                .optJSONObject("current")
        } catch (e: Exception) {
            null
        }

        val out = JSONObject()
            .put("fetchedAt", System.currentTimeMillis())
            .put("lat", lat)
            .put("lon", lon)
            .put("place", nameOf(context, fileFor(context, lat, lon) ?: CACHE_FILE))
            .put("source", source)
            .put("forecast", data)
            .putOpt("aqi", aqi)
            .putOpt("alert", mostSevere(read(alerts.orEmpty() + abroad)))
        val kept = keep(context, out, startedAt)
        WearSync.pushReading(context)
        return kept
    }

    /** The 15-minute steps alone, for a look at rain about to start. */
    fun nowcast(context: Context, lat: Double, lon: Double): JSONObject =
        SettledForecast.nowcast(lat, lon, NotifyStore(context).forecastSource) { httpGet(it, quota = context) }

    private class ActiveAlert(val event: String, val id: String?, val rank: Int, val until: String?, val ends: Long)

    private fun read(features: List<JSONObject>): List<ActiveAlert> {
        val now = System.currentTimeMillis()
        return features.mapNotNull { feature ->
            val props = feature.optJSONObject("properties") ?: return@mapNotNull null
            fun text(key: String) = props.optString(key).takeIf { it.isNotEmpty() && it != "null" }
            val event = text("event") ?: return@mapNotNull null
            if (props.optString("messageType").equals("Cancel", ignoreCase = true)) return@mapNotNull null
            val until = text("ends") ?: text("expires")
            // No end time sorts last among equals.
            val ends = NotifyLogic.epochMillis(until) ?: Long.MAX_VALUE
            if (ends <= now) return@mapNotNull null
            ActiveAlert(
                event, feature.optString("id").ifEmpty { null }, NotifyLogic.alertRank(props.optString("severity")),
                until, ends,
            )
        }
    }

    /**
     * The alert to show: the most severe, then the soonest to end. Its id lets a tap
     * open that alert in the app (WidgetRenderer.alertIntent).
     */
    private fun mostSevere(alerts: List<ActiveAlert>): JSONObject? =
        alerts.sortedWith(compareByDescending<ActiveAlert> { it.rank }.thenBy { it.ends }).firstOrNull()?.let {
            JSONObject().put("event", it.event).putOpt("until", it.until).putOpt("id", it.id)
        }

    private fun httpGet(url: String, nws: Boolean = false, quota: Context? = null, agent: String? = null): String {
        if (quota != null) OpenMeteoQuota.check(quota)
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 15000
            readTimeout = 15000
            (agent ?: if (nws) WeatherCheckWorker.NWS_USER_AGENT else null)?.let { setRequestProperty("User-Agent", it) }
        }
        try {
            if (conn.responseCode == 429 && quota != null) {
                OpenMeteoQuota.note429(quota, conn.errorStream?.bufferedReader()?.use { it.readText() })
                // Standing down now: not a failure for WorkManager to retry into.
                throw OpenMeteoQuota.Blocked()
            }
            if (conn.responseCode !in 200..299) throw IOException("HTTP ${conn.responseCode}")
            return conn.inputStream.bufferedReader().use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }
}

class WidgetRefreshWorker(context: Context, params: WorkerParameters) : Worker(context, params) {

    override fun doWork(): Result {
        val ctx = applicationContext
        if (!WidgetKind.anyPlaced(ctx)) {
            cancel(ctx)
            return Result.success()
        }
        val store = NotifyStore(ctx)
        val lat = store.latitude
        val lon = store.longitude
        // The app has just given them its own reading. A tap still fetches.
        val fresh = !inputData.getBoolean(TAP, false) &&
            WidgetData.hasAppReading(ctx, System.currentTimeMillis() - MainActivity.WIDGET_FRESH_MS)
        val result = if (lat == null || lon == null || fresh) {
            Result.success()
        } else {
            try {
                WidgetData.fetch(ctx, lat, lon)
                Result.success()
            } catch (e: OpenMeteoQuota.Blocked) {
                Result.success()
            } catch (e: Exception) {
                Result.retry()
            }
        }
        WidgetRefresh.done(ctx)
        WidgetRenderer.updateAll(ctx)
        return result
    }

    companion object {
        private const val TAP = "tap"
        private const val PERIODIC_WORK = "widget-refresh"
        private const val ONE_SHOT_WORK = "widget-refresh-now"

        private val network = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

        /**
         * Expedited, so battery saving is less likely to hold it back. Before Android 12 that would
         * need a foreground service and its notification, so there it stays ordinary work.
         */
        private fun OneTimeWorkRequest.Builder.promptly() = apply {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
        }

        fun schedule(context: Context) {
            val request = PeriodicWorkRequestBuilder<WidgetRefreshWorker>(30, TimeUnit.MINUTES)
                .setConstraints(network)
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

        fun refreshNow(context: Context, delaySeconds: Long = 0) {
            if (!WidgetKind.anyPlaced(context)) return
            val request = OneTimeWorkRequestBuilder<WidgetRefreshWorker>()
                .setConstraints(network)
                .apply { if (delaySeconds > 0) setInitialDelay(delaySeconds, TimeUnit.SECONDS) else promptly() }
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(ONE_SHOT_WORK, ExistingWorkPolicy.REPLACE, request)
        }

        fun refreshFromTap(context: Context) {
            val request = OneTimeWorkRequestBuilder<WidgetRefreshWorker>().setInputData(workDataOf(TAP to true)).promptly().build()
            WorkManager.getInstance(context).enqueueUniqueWork(ONE_SHOT_WORK, ExistingWorkPolicy.REPLACE, request)
        }
    }
}
