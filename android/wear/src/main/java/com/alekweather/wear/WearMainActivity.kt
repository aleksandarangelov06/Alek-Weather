package com.alekweather.wear

import android.app.Activity
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import com.google.android.gms.wearable.Wearable
import java.text.DateFormat
import java.util.Date
import java.util.concurrent.Executors

/** The watch app: the same reading as the tile, with a way to refresh it. */
class WearMainActivity : Activity() {

    private val io = Executors.newSingleThreadExecutor()
    private lateinit var content: LinearLayout

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            // Room for the round screen's edge.
            val pad = (resources.displayMetrics.widthPixels * 0.12).toInt()
            setPadding(pad, pad, pad, pad)
        }
        setContentView(ScrollView(this).apply { isFillViewport = true; addView(content) })
    }

    override fun onResume() {
        super.onResume()
        render()
        // In case the place arrived while the listener wasn't running.
        try {
            // Both at once; the place goes first, since a reading only counts for it.
            Wearable.getDataClient(this).dataItems.addOnSuccessListener { items ->
                items.forEach { PlaceListenerService.takePlace(applicationContext, it) }
                items.forEach { PlaceListenerService.takeReading(applicationContext, it) }
                items.release()
                render()
            }
        } catch (e: Exception) {
            // No Play services: nothing to sync from.
        }
        val at = WearStore(this).weather?.fetchedAt ?: 0L
        if (System.currentTimeMillis() - at > RefreshWorker.STALE_MS) refresh()
    }

    override fun onDestroy() {
        io.shutdown()
        super.onDestroy()
    }

    private fun refresh() {
        io.execute {
            val ok = Forecast.refresh(applicationContext)
            if (ok) RefreshWorker.redraw(applicationContext)
            runOnUiThread { if (!isDestroyed) render(failed = !ok) }
        }
    }

    private fun render(failed: Boolean = false) {
        content.removeAllViews()
        val store = WearStore(this)
        val place = store.place
        val weather = store.weather
        if (place == null) {
            content.addView(label("Open Alek Weather on your phone to choose a place.", 15f))
            return
        }
        content.addView(label(place.name.ifEmpty { "Weather" }, 13f, GREY))
        if (weather == null) {
            content.addView(label(if (failed) "Couldn't get the forecast." else "Getting the forecast…", 15f))
        } else {
            val unit = place.unit
            content.addView(
                ImageView(this).apply {
                    setImageResource(Conditions.icon(weather.code, weather.isDay))
                    val size = dp(44)
                    layoutParams = LinearLayout.LayoutParams(size, size).apply { topMargin = dp(4) }
                },
            )
            content.addView(label(Forecast.temp(weather.tempF, unit), 36f))
            content.addView(label(weather.label, 15f))
            content.addView(label("H ${Forecast.temp(weather.highF, unit)}  L ${Forecast.temp(weather.lowF, unit)}", 13f, GREY))
            for (h in weather.hours) {
                val rain = h.pop?.takeIf { it >= 20 }?.let { "  $it%" } ?: ""
                content.addView(label("${Forecast.hourLabel(h.hour)}  ${Forecast.temp(h.tempF, unit)}  ${Conditions.label(h.code)}$rain", 12f))
            }
            val at = DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(weather.fetchedAt))
            content.addView(label(if (failed) "Couldn't refresh. From $at" else "Updated $at", 11f, GREY))
        }
        content.addView(
            Button(this).apply {
                text = "Refresh"
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT,
                ).apply { topMargin = dp(8) }
                setOnClickListener { isEnabled = false; refresh() }
            },
        )
    }

    private fun label(s: String, sizeSp: Float, color: Int = WHITE) = TextView(this).apply {
        text = s
        setTextSize(TypedValue.COMPLEX_UNIT_SP, sizeSp)
        setTextColor(color)
        gravity = Gravity.CENTER
    }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    companion object {
        private const val WHITE = 0xFFFFFFFF.toInt()
        private const val GREY = 0xFFB0BEC5.toInt()
    }
}
