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
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.time.ZoneId
import java.util.Locale
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import org.json.JSONObject

object WidgetData {
    private const val CACHE_FILE = "widget_forecast.json"
    private const val FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
    private const val AQI_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"

    /** The cached forecast, or null when there is none for the current Home place. */
    fun cache(context: Context): JSONObject? {
        val file = File(context.filesDir, CACHE_FILE)
        if (!file.exists()) return null
        val json = try {
            JSONObject(file.readText())
        } catch (e: Exception) {
            return null
        }
        val store = NotifyStore(context)
        val lat = store.latitude ?: return null
        val lon = store.longitude ?: return null
        if (abs(json.optDouble("lat") - lat) > 1e-3 || abs(json.optDouble("lon") - lon) > 1e-3) return null
        return json
    }

    /** Fetches and stores a fresh forecast. Throws if the forecast itself can't be had. */
    fun fetch(context: Context, lat: Double, lon: Double, place: String) {
        val data = JSONObject(httpGet(forecastUrl(lat, lon), quota = context))
        val zone = try {
            ZoneId.of(data.optString("timezone"))
        } catch (e: Exception) {
            ZoneId.systemDefault()
        }

        var nwsHourly = false
        try {
            nwsHourly = NwsForecast.overlay(data, lat, lon, zone, measured = true) { url -> httpGet(url, nws = true) }
        } catch (e: Exception) {
            // Outside the US, or the NWS is down: Open-Meteo stands.
        }

        val aqi = try {
            JSONObject(httpGet("$AQI_URL?latitude=$lat&longitude=$lon&current=us_aqi&timezone=auto", quota = context))
                .optJSONObject("current")
        } catch (e: Exception) {
            null
        }

        val alert = try {
            mostSevereAlert(lat, lon)
        } catch (e: Exception) {
            null
        }

        val out = JSONObject()
            .put("fetchedAt", System.currentTimeMillis())
            .put("lat", lat)
            .put("lon", lon)
            .put("place", place)
            .put("nwsHourly", nwsHourly)
            .put("forecast", data)
            .putOpt("aqi", aqi)
            .putOpt("alert", alert)
        // Write then rename, so a widget update racing the fetch never reads half a file.
        val tmp = File(context.filesDir, "$CACHE_FILE.tmp")
        tmp.writeText(out.toString())
        tmp.renameTo(File(context.filesDir, CACHE_FILE))
    }

    private fun forecastUrl(lat: Double, lon: Double): String = buildString {
        append(FORECAST_URL)
        append("?latitude=").append(lat)
        append("&longitude=").append(lon)
        append("&current=temperature_2m,apparent_temperature,weather_code,is_day,relative_humidity_2m,")
        append("wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl")
        append("&hourly=temperature_2m,weather_code,precipitation_probability,is_day,pressure_msl,")
        append("dew_point_2m,uv_index,relative_humidity_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m")
        append("&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset")
        append("&temperature_unit=fahrenheit&wind_speed_unit=mph")
        append("&timezone=auto&forecast_days=7")
    }

    /**
     * The active alert to show: the most severe, then the soonest to end. Its id lets a tap
     * open that alert in the app (WidgetRenderer.alertIntent).
     */
    private fun mostSevereAlert(lat: Double, lon: Double): JSONObject? {
        val point = "%.4f,%.4f".format(Locale.US, lat, lon)
        // status=actual leaves out NWS test and exercise messages, as the notifications do.
        val body = httpGet("${WeatherCheckWorker.NOAA_ALERTS_URL}?point=$point&status=actual", nws = true)
        val features = JSONObject(body).optJSONArray("features") ?: return null
        val now = System.currentTimeMillis()
        var best: JSONObject? = null
        var bestRank = -1
        var bestEnds = Long.MAX_VALUE
        for (i in 0 until features.length()) {
            val feature = features.optJSONObject(i) ?: continue
            val props = feature.optJSONObject("properties") ?: continue
            val event = props.optString("event")
            if (event.isEmpty()) continue
            if (props.optString("messageType").equals("Cancel", ignoreCase = true)) continue
            val until = props.optString("ends").takeIf { it.isNotEmpty() && it != "null" }
                ?: props.optString("expires").takeIf { it.isNotEmpty() && it != "null" }
            // No end time sorts last among equals.
            val ends = NotifyLogic.epochMillis(until) ?: Long.MAX_VALUE
            if (ends <= now) continue
            val rank = NotifyLogic.alertRank(props.optString("severity"))
            if (rank > bestRank || (rank == bestRank && ends < bestEnds)) {
                bestRank = rank
                bestEnds = ends
                best = JSONObject()
                    .put("event", event)
                    .putOpt("until", until)
                    .putOpt("id", feature.optString("id").ifEmpty { null })
            }
        }
        return best
    }

    private fun httpGet(url: String, nws: Boolean = false, quota: Context? = null): String {
        if (quota != null) OpenMeteoQuota.check(quota)
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 15000
            readTimeout = 15000
            if (nws) setRequestProperty("User-Agent", WeatherCheckWorker.NWS_USER_AGENT)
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
        val result = if (lat == null || lon == null) {
            Result.success()
        } else {
            try {
                WidgetData.fetch(ctx, lat, lon, store.placeName ?: "Home")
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
        private const val PERIODIC_WORK = "widget-refresh"
        private const val ONE_SHOT_WORK = "widget-refresh-now"

        private val network = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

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

        fun refreshNow(context: Context) {
            if (!WidgetKind.anyPlaced(context)) return
            val request = OneTimeWorkRequestBuilder<WidgetRefreshWorker>()
                .setConstraints(network)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(ONE_SHOT_WORK, ExistingWorkPolicy.REPLACE, request)
        }

        fun refreshFromTap(context: Context) {
            val request = OneTimeWorkRequestBuilder<WidgetRefreshWorker>().build()
            WorkManager.getInstance(context).enqueueUniqueWork(ONE_SHOT_WORK, ExistingWorkPolicy.REPLACE, request)
        }
    }
}
