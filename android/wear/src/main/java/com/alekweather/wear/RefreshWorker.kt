package com.alekweather.wear

import android.content.ComponentName
import android.content.Context
import androidx.wear.tiles.TileService
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceUpdateRequester
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

/** Fetches a new reading about every 30 minutes, unless the phone has just sent one, then redraws the tile and complications. */
class RefreshWorker(context: Context, params: WorkerParameters) : Worker(context, params) {

    override fun doWork(): Result {
        val store = WearStore(applicationContext)
        val place = store.place ?: return Result.success()
        val held = store.weather
        if (held != null && held.fromPhone && held.source == place.source &&
            System.currentTimeMillis() - held.fetchedAt < PHONE_FRESH_MS
        ) return Result.success()
        if (!Forecast.refresh(applicationContext)) return Result.retry()
        redraw(applicationContext)
        return Result.success()
    }

    companion object {
        private const val PERIODIC = "wear-refresh"
        private const val NOW = "wear-refresh-now"

        /** Readings older than this are refreshed when something is shown. */
        const val STALE_MS = 30 * 60 * 1000L

        /** The phone's reading stands this long: just short of the next periodic run. */
        private const val PHONE_FRESH_MS = 25 * 60 * 1000L

        private val online = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

        fun schedule(context: Context) {
            val request = PeriodicWorkRequestBuilder<RefreshWorker>(30, TimeUnit.MINUTES)
                .setConstraints(online)
                .build()
            WorkManager.getInstance(context)
                .enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP, request)
        }

        fun refreshNow(context: Context) {
            val request = OneTimeWorkRequestBuilder<RefreshWorker>().setConstraints(online).build()
            WorkManager.getInstance(context).enqueueUniqueWork(NOW, ExistingWorkPolicy.KEEP, request)
        }

        /** Refreshes if the reading is missing or old. */
        fun refreshIfStale(context: Context) {
            val at = WearStore(context).weather?.fetchedAt ?: 0L
            if (System.currentTimeMillis() - at > STALE_MS) refreshNow(context)
        }

        fun redraw(context: Context) {
            TileService.getUpdater(context).requestUpdate(WeatherTileService::class.java)
            ComplicationDataSourceUpdateRequester
                .create(context, ComponentName(context, WeatherComplicationService::class.java))
                .requestUpdateAll()
        }
    }
}
