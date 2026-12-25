package com.alekweather.app

import android.appwidget.AppWidgetManager
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.RadioButton
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import kotlin.math.min

class WidgetConfigActivity : AppCompatActivity() {

    private var widgetId = AppWidgetManager.INVALID_APPWIDGET_ID
    private lateinit var kind: WidgetKind
    private var look = WidgetLook.DEFAULT
    private var style = WidgetStyle.SKY
    private var theme = WidgetTheme.SYSTEM
    /** The Details widget's tiles, in the order they are listed. Fewer than four while choosing. */
    private var picked = WidgetReading.DEFAULT
    private var snapshot: WidgetSnapshot? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setResult(RESULT_CANCELED)

        widgetId = intent?.extras?.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
            ?: AppWidgetManager.INVALID_APPWIDGET_ID
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish()
            return
        }
        kind = WidgetKind.of(this, widgetId) ?: WidgetKind.NOW3
        val reconfigure = WidgetPrefs.has(this, widgetId)
        look = WidgetPrefs.look(this, widgetId)
        style = WidgetPrefs.style(this, widgetId)
        theme = WidgetPrefs.theme(this, widgetId)
        picked = WidgetPrefs.readings(this, widgetId)
        snapshot = WidgetSnapshot.from(WidgetData.cache(this)) ?: WidgetRenderer.sample(this)

        setContentView(R.layout.activity_widget_config)
        findViewById<View>(R.id.back).setOnClickListener { finish() }

        options().forEach { (s, row) -> row.setOnClickListener { style = s; refresh() } }
        looks().forEach { (l, seg) -> seg.setOnClickListener { look = l; refresh() } }
        themes().forEach { (t, seg) -> seg.setOnClickListener { theme = t; refresh() } }

        if (kind == WidgetKind.DETAILS) {
            findViewById<View>(R.id.readings_section).visibility = View.VISIBLE
            readings().forEach { (r, chip) -> chip.text = r.label; chip.setOnClickListener { toggle(r) } }
        }

        val store = NotifyStore(this)
        findViewById<TextView>(R.id.home_title).text =
            if (store.latitude == null) "No Home place yet" else "Home place · ${store.placeName ?: "Saved"}"
        findViewById<TextView>(R.id.home_desc).text =
            if (store.latitude == null) "Open Alek Weather and pick a Home place" else "Change your Home place in Saved places"

        findViewById<TextView>(R.id.save).apply {
            text = if (reconfigure) "Save" else "Add widget"
            setOnClickListener { save() }
        }
        refresh()
    }

    private fun options() = listOf(
        WidgetStyle.SKY to findViewById<View>(R.id.option_sky),
        WidgetStyle.COLOR to findViewById<View>(R.id.option_color),
        WidgetStyle.FROST to findViewById<View>(R.id.option_frost),
    )

    private fun radios() = mapOf(
        WidgetStyle.SKY to findViewById<RadioButton>(R.id.radio_sky),
        WidgetStyle.COLOR to findViewById<RadioButton>(R.id.radio_color),
        WidgetStyle.FROST to findViewById<RadioButton>(R.id.radio_frost),
    )

    private fun looks() = listOf(
        WidgetLook.DEFAULT to findViewById<TextView>(R.id.look_default),
        WidgetLook.ANDROID to findViewById<TextView>(R.id.look_android),
    )

    private fun themes() = listOf(
        WidgetTheme.SYSTEM to findViewById<TextView>(R.id.theme_system),
        WidgetTheme.LIGHT to findViewById<TextView>(R.id.theme_light),
        WidgetTheme.DARK to findViewById<TextView>(R.id.theme_dark),
    )

    private fun readings() = listOf(
        WidgetReading.WIND to findViewById<TextView>(R.id.reading_wind),
        WidgetReading.HUMIDITY to findViewById<TextView>(R.id.reading_humidity),
        WidgetReading.UV to findViewById<TextView>(R.id.reading_uv),
        WidgetReading.AIR to findViewById<TextView>(R.id.reading_air),
        WidgetReading.RAIN to findViewById<TextView>(R.id.reading_rain),
        WidgetReading.PRESSURE to findViewById<TextView>(R.id.reading_pressure),
        WidgetReading.DEW to findViewById<TextView>(R.id.reading_dew),
    )

    private fun toggle(r: WidgetReading) {
        picked = when {
            r in picked -> picked - r
            picked.size < WidgetReading.COUNT -> WidgetReading.values().filter { it in picked || it == r }
            else -> return // full: one has to go first, as the line above them says
        }
        refresh()
    }

    private fun refresh() {
        val radios = radios()
        for ((s, row) in options()) {
            val on = s == style
            radios[s]?.isChecked = on
            row.isSelected = on
            row.setBackgroundResource(if (on) R.drawable.cfg_option_selected else R.drawable.cfg_option)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) row.stateDescription = if (on) "Selected" else "Not selected"
        }
        findViewById<View>(R.id.theme_section).visibility = if (style == WidgetStyle.COLOR) View.VISIBLE else View.GONE
        for ((t, seg) in themes()) mark(seg, t == theme)
        for ((l, seg) in looks()) mark(seg, l == look)
        val android = look == WidgetLook.ANDROID
        findViewById<TextView>(R.id.look_desc).text =
            if (android) "Material You, like the app's Android style" else "The app's own look"
        findViewById<TextView>(R.id.color_desc).text = when {
            !android -> "The app's navy, or its light version"
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> "Colors from your wallpaper"
            else -> "Material colors, light or dark"
        }
        findViewById<ImageView>(R.id.color_swatch)
            .setImageResource(if (android) R.drawable.cfg_swatch_material else R.drawable.cfg_swatch_navy)
        if (kind == WidgetKind.DETAILS) showReadings()
        showPreview()
    }

    private fun showReadings() {
        val left = WidgetReading.COUNT - picked.size
        for ((r, chip) in readings()) {
            val on = r in picked
            mark(chip, on)
            if (!on) chip.setBackgroundResource(R.drawable.cfg_segment)
            chip.isEnabled = on || left > 0
            chip.alpha = if (on || left > 0) 1f else 0.5f
        }
        findViewById<TextView>(R.id.readings_desc).text =
            if (left == 0) "Turn one off to choose another" else "Choose $left more"
        findViewById<View>(R.id.save).apply {
            isEnabled = left == 0
            alpha = if (left == 0) 1f else 0.5f
        }
    }

    private fun mark(seg: TextView, on: Boolean) {
        seg.isSelected = on
        seg.setBackgroundResource(if (on) R.drawable.cfg_segment_on else 0)
        seg.setTextColor(getColor(if (on) R.color.cfg_text else R.color.cfg_sub))
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) seg.stateDescription = if (on) "Selected" else "Not selected"
    }

    private fun showPreview() {
        val host = findViewById<FrameLayout>(R.id.preview)
        host.removeAllViews()
        val views = WidgetRenderer.build(this, kind, look, style, theme, snapshot, clickable = false, picked = picked)
        val widget = views.apply(applicationContext, host)

        val density = resources.displayMetrics.density
        val w = kind.designWidth * density
        val h = kind.designHeight * density
        // Screen minus this screen's side padding and the preview frame's.
        val available = resources.displayMetrics.widthPixels - 64 * density
        val scale = min(1f, available / w)

        widget.layoutParams = FrameLayout.LayoutParams(w.toInt(), h.toInt())
        widget.pivotX = 0f
        widget.pivotY = 0f
        widget.scaleX = scale
        widget.scaleY = scale
        host.layoutParams = host.layoutParams.apply {
            width = (w * scale).toInt()
            height = (h * scale).toInt()
        }
        host.clipChildren = true
        (host.parent as? ViewGroup)?.clipChildren = true
        host.addView(widget)
    }

    private fun save() {
        WidgetPrefs.save(this, widgetId, look, style, theme, picked)
        WidgetRenderer.update(this, kind, widgetId)
        WidgetRefreshWorker.schedule(this)
        if (WidgetData.cache(this) == null) WidgetRefreshWorker.refreshNow(this)
        setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId))
        finish()
    }
}
