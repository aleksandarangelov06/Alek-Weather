package com.alekweather.wear

import android.app.PendingIntent
import android.content.Intent
import android.graphics.drawable.Icon
import androidx.wear.watchface.complications.data.ComplicationData
import androidx.wear.watchface.complications.data.ComplicationText
import androidx.wear.watchface.complications.data.ComplicationType
import androidx.wear.watchface.complications.data.LongTextComplicationData
import androidx.wear.watchface.complications.data.MonochromaticImage
import androidx.wear.watchface.complications.data.NoDataComplicationData
import androidx.wear.watchface.complications.data.PlainComplicationText
import androidx.wear.watchface.complications.data.RangedValueComplicationData
import androidx.wear.watchface.complications.data.ShortTextComplicationData
import androidx.wear.watchface.complications.datasource.ComplicationRequest
import androidx.wear.watchface.complications.datasource.SuspendingComplicationDataSourceService

/**
 * The temperature and an icon on the watch face. Short text: "52°". Long text:
 * "52° Partly Cloudy". Ranged: where now sits between today's low and high.
 */
class WeatherComplicationService : SuspendingComplicationDataSourceService() {

    override suspend fun onComplicationRequest(request: ComplicationRequest): ComplicationData? {
        RefreshWorker.schedule(this)
        RefreshWorker.refreshIfStale(this)
        val store = WearStore(this)
        val weather = store.weather ?: return NoDataComplicationData()
        return build(request.complicationType, weather, store.place?.unit ?: "F")
    }

    override fun getPreviewData(type: ComplicationType): ComplicationData? =
        build(type, WearWeather(52.0, 2, true, 58.0, 41.0, emptyList(), 0L), "F")

    private fun build(type: ComplicationType, w: WearWeather, unit: String): ComplicationData? {
        val temp = Forecast.temp(w.tempF, unit)
        val description = text("$temp, ${w.label}")
        val icon = MonochromaticImage.Builder(Icon.createWithResource(this, Conditions.monoIcon(w.code, w.isDay))).build()
        val tap = PendingIntent.getActivity(
            this, 0, Intent(this, WearMainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        return when (type) {
            ComplicationType.SHORT_TEXT ->
                ShortTextComplicationData.Builder(text(temp), description)
                    .setMonochromaticImage(icon)
                    .setTapAction(tap)
                    .build()
            ComplicationType.LONG_TEXT ->
                LongTextComplicationData.Builder(text("$temp ${w.label}"), description)
                    .setTitle(text("H ${Forecast.temp(w.highF, unit)}  L ${Forecast.temp(w.lowF, unit)}"))
                    .setMonochromaticImage(icon)
                    .setTapAction(tap)
                    .build()
            ComplicationType.RANGED_VALUE -> {
                if (w.highF.isNaN() || w.lowF.isNaN() || w.highF <= w.lowF) return NoDataComplicationData()
                val value = w.tempF.coerceIn(w.lowF, w.highF).toFloat()
                RangedValueComplicationData.Builder(value, w.lowF.toFloat(), w.highF.toFloat(), description)
                    .setText(text(temp))
                    .setMonochromaticImage(icon)
                    .setTapAction(tap)
                    .build()
            }
            else -> null
        }
    }

    private fun text(s: String): ComplicationText = PlainComplicationText.Builder(s).build()
}
