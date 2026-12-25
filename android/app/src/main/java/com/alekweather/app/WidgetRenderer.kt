package com.alekweather.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.os.Build
import android.text.StaticLayout
import android.text.TextPaint
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import androidx.annotation.RequiresApi
import java.time.LocalDateTime
import org.json.JSONObject
import kotlin.math.roundToInt

object WidgetRenderer {

    /** A text color: a resource the launcher resolves (Material You), or a fixed one. */
    class Ink(val res: Int = 0, val fixed: Int = 0) {
        fun resolve(context: Context): Int = if (res != 0) context.getColor(res) else fixed
    }

    class Palette(
        val bg: Int?,
        val text: Ink,
        val sub: Ink,
        val rain: Ink,
        /** An alert's name where it has no badge. */
        val bad: Ink,
        /** Dark text on a light card: fog's mid-tone icon and the deeper temperature colors. */
        val lightSurface: Boolean,
    )

    private fun bright(bg: Int?) = Palette(
        bg = bg,
        text = Ink(fixed = 0xffffffff.toInt()),
        sub = Ink(fixed = 0xdbffffff.toInt()),
        rain = Ink(fixed = 0xffa5d8ff.toInt()),
        bad = Ink(fixed = 0xffff8a8a.toInt()),
        lightSurface = false,
    )

    fun palette(context: Context, look: WidgetLook, style: WidgetStyle, theme: WidgetTheme): Palette = when (style) {
        WidgetStyle.SKY -> bright(null)
        WidgetStyle.FROST -> bright(R.drawable.bg_frost)
        WidgetStyle.COLOR -> if (look == WidgetLook.ANDROID) material(context, theme) else navy(context, theme)
    }

    private fun navy(context: Context, theme: WidgetTheme): Palette = when (theme) {
        WidgetTheme.LIGHT -> Palette(
            R.drawable.bg_navy_light, Ink(R.color.nl_text), Ink(R.color.nl_sub), Ink(R.color.nl_rain), Ink(R.color.nl_bad),
            lightSurface = true,
        )
        WidgetTheme.DARK -> Palette(
            R.drawable.bg_navy_dark, Ink(R.color.nd_text), Ink(R.color.nd_sub), Ink(R.color.nd_rain), Ink(R.color.nd_bad),
            lightSurface = false,
        )
        WidgetTheme.SYSTEM -> Palette(
            R.drawable.bg_navy_sys, Ink(R.color.ns_text), Ink(R.color.ns_sub), Ink(R.color.ns_rain), Ink(R.color.ns_bad),
            lightSurface = !isNight(context),
        )
    }

    private fun material(context: Context, theme: WidgetTheme): Palette = when (theme) {
        WidgetTheme.LIGHT -> Palette(
            R.drawable.bg_m3_light, Ink(R.color.wl_text), Ink(R.color.wl_sub), Ink(R.color.wl_rain), Ink(R.color.wl_bad),
            lightSurface = true,
        )
        WidgetTheme.DARK -> Palette(
            R.drawable.bg_m3_dark, Ink(R.color.wd_text), Ink(R.color.wd_sub), Ink(R.color.wd_rain), Ink(R.color.wd_bad),
            lightSurface = false,
        )
        WidgetTheme.SYSTEM -> Palette(
            R.drawable.bg_m3_sys, Ink(R.color.ws_text), Ink(R.color.ws_sub), Ink(R.color.ws_rain), Ink(R.color.ws_bad),
            lightSurface = !isNight(context),
        )
    }

    private fun isNight(context: Context): Boolean =
        (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

    /** A widget's size on the home screen, in dp. */
    class Size(val width: Int, val height: Int)

    private fun WidgetKind.designSize() = Size(designWidth, designHeight)

    /**
     * The size the launcher gives a placed widget: the narrow, tall end of its range in portrait,
     * the wide, short end in landscape. The design size when the launcher hasn't said.
     */
    private fun sizeOf(context: Context, manager: AppWidgetManager, kind: WidgetKind, id: Int): Size {
        val o = manager.getAppWidgetOptions(id)
        val landscape = context.resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
        val w = o.getInt(if (landscape) AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH else AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH)
        val h = o.getInt(if (landscape) AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT else AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT)
        if (w <= 0 || h <= 0) return kind.designSize()
        // The Weather icon only scales; the rest fill their height to the last dp.
        return Size(w, if (kind == WidgetKind.ICON) h else h - SPARE_DP)
    }

    fun updateAll(context: Context) {
        val snap = WidgetSnapshot.from(WidgetData.cache(context))
        val manager = AppWidgetManager.getInstance(context)
        for (kind in WidgetKind.values()) {
            for (id in kind.ids(context)) manager.updateAppWidget(id, build(context, manager, kind, id, snap))
        }
    }

    fun update(context: Context, kind: WidgetKind, id: Int) {
        val snap = WidgetSnapshot.from(WidgetData.cache(context))
        val manager = AppWidgetManager.getInstance(context)
        manager.updateAppWidget(id, build(context, manager, kind, id, snap))
    }

    private fun build(context: Context, manager: AppWidgetManager, kind: WidgetKind, id: Int, snap: WidgetSnapshot?): RemoteViews =
        build(
            context, kind, WidgetPrefs.look(context, id), WidgetPrefs.style(context, id), WidgetPrefs.theme(context, id), snap,
            clickable = true, size = sizeOf(context, manager, kind, id), picked = WidgetPrefs.readings(context, id),
        )

    /** Also used by the setup screen for its live preview, with [clickable] off, at the design size. */
    fun build(
        context: Context,
        kind: WidgetKind,
        look: WidgetLook,
        style: WidgetStyle,
        theme: WidgetTheme,
        snap: WidgetSnapshot?,
        clickable: Boolean,
        size: Size = kind.designSize(),
        picked: List<WidgetReading> = WidgetReading.DEFAULT,
    ): RemoteViews {
        if (kind == WidgetKind.ICON) return buildIcon(context, snap, clickable, size)
        val pal = palette(context, look, style, theme)
        val v = RemoteViews(context.packageName, kind.layout)
        val root = android.R.id.background
        val bg = pal.bg ?: snap?.let { WeatherCodes.skyBackground(it.code, it.isDay) } ?: R.drawable.bg_sky_partly_day
        v.setInt(root, "setBackgroundResource", bg)
        if (clickable) v.setOnClickPendingIntent(root, openApp(context))

        refreshButton(context, v, pal, kind, clickable)

        if (snap == null) {
            v.setViewVisibility(R.id.content, View.GONE)
            v.setViewVisibility(R.id.empty, View.VISIBLE)
            v.setTextViewText(
                R.id.empty,
                if (NotifyStore(context).latitude == null) "Open Alek Weather and pick a Home place" else context.getString(R.string.widget_loading),
            )
            v.ink(context, R.id.empty, pal.text)
            return v
        }
        v.setViewVisibility(R.id.empty, View.GONE)
        v.setViewVisibility(R.id.content, View.VISIBLE)

        val fmt = WidgetFormat(NotifyStore(context).units)
        val label = WeatherCodes.label(snap.code)
        v.setContentDescription(
            root,
            "${snap.place}, ${fmt.temp(snap.tempF)}, $label" + (snap.precipNote?.let { ", ${it.full}" } ?: "") + (snap.alert?.let { ", ${it.event} in effect" } ?: ""),
        )

        val alert = snap.alert
        val fs = context.resources.configuration.fontScale
        val pen = Pen(context, look, pal, fmt)
        val range = fmt.hiLo(snap.hiF, snap.loF)
        v.tint(context, R.id.reading, pal.text)
        now(context, v, kind, pal, fmt, snap, label, clickable)
        val say = snap.precipNote?.full ?: label

        when (kind) {
            WidgetKind.COMPACT -> {
                v.text(context, R.id.hilo, range, pal.sub)
                val lines = pen.lines(say, 15.5f, size.width - SIDES_DP)
                v.show(R.id.hilo, alert == null && size.height >= COMPACT_CHROME_DP + (COMPACT_TEXT_DP + SAY_LINE_DP * lines) * fs)
                // Short: the feels line and the arrow go before the words do.
                val name = alert?.let { pen.wrap(it.event, 14f, size.width - SIDES_DP - BADGE_DP, 3) }
                val under = size.height - COMPACT_PADDING_DP - READING_DP * fs
                val need = if (name != null) maxOf(BADGE_DP.toFloat(), ALERT_LINE_DP * name * fs) else SAY_LINE_DP * lines * fs
                val feels = under >= COMPACT_ROW_DP + need
                v.show(R.id.feels_row, feels)
                val left = under - if (feels) COMPACT_ROW_DP else 0
                v.setInt(R.id.alert_name, "setMaxLines", (left / (ALERT_LINE_DP * fs)).toInt().coerceIn(1, 3))
                v.setInt(R.id.say, "setMaxLines", (left / (SAY_LINE_DP * fs)).toInt().coerceIn(1, 2))
                snap.feelsF?.takeIf { pen.lines("Feels like ${fmt.temp(it)}", 14f, size.width - COMPACT_FEELS_DP) > 1 }?.let {
                    v.setTextViewText(R.id.feels, "Feels ${fmt.temp(it)}")
                }
                // Tall enough: the next hours along the bottom. What's left grows the reading.
                val chart = CHART_DP + growth(fs) + TIMES_DP * fs + CHART_CHROME_DP + BANDS_DP
                val points = if (size.height - kind.designHeight * fs >= chart) roomFor(size.width, fs) else 0
                pen.hours(v, snap, points.takeIf { it >= MIN_POINTS } ?: 0, size.width - SIDES_DP, CHART_DP, bands = true)
                val room = size.height - if (points >= MIN_POINTS) chart else 0f
                val scale = minOf(size.width.toFloat() / kind.designWidth, room / (kind.designHeight * fs))
                hero(context, v, look, fmt.temp(snap.tempF), scale, tempSp = 54f, iconDp = 50f, room = size.width - SIDES_DP)
            }
            WidgetKind.NOW3 -> {
                val columns = ((size.width - NOW3_LEFT_DP) / maxOf(NOW3_DAY_DP.toFloat(), TODAY_DP * fs)).toInt().coerceIn(2, WidgetSnapshot.MAX_DAYS)
                pen.days(v, snap, columns, size.height - SIDES_DP.toFloat(), iconDp = 28)
                // Large text or a short widget: the words matter more than the picture.
                val words = NOW3_TEXT_DP + SAY_LINE_DP * pen.lines(say, 15.5f, NOW3_SAY_DP)
                if (size.height < NOW3_CHROME_DP + words * fs) v.show(R.id.icon, false)
                // Shorter still: the feels line goes too, then the words' second line.
                val line = if (alert != null) ALERT_LINE_DP else SAY_LINE_DP
                val need = line * (if (alert != null) pen.wrap(alert.event, 13.5f, NOW3_SAY_DP, 3) else pen.lines(say, 15.5f, NOW3_SAY_DP)) * fs
                val under = size.height - SIDES_DP - READING_DP * fs
                val feelsDp = NOW3_FEELS_GAP_DP + FEELS_DP * fs
                val feels = under >= feelsDp + need
                v.show(R.id.feels, feels)
                val fit = ((under - if (feels) feelsDp else 0f) / (line * fs)).toInt()
                v.setInt(R.id.alert_name, "setMaxLines", fit.coerceIn(1, 3))
                v.setInt(R.id.say, "setMaxLines", fit.coerceIn(1, 2))
                hero(
                    context, v, look, fmt.temp(snap.tempF), size.height / (kind.designHeight * fs), tempSp = 54f, iconDp = 44f,
                    // The icon sits above the reading here, not beside it.
                    room = NOW3_READING_DP + 44, max = NOW3_MAX_HERO,
                )
            }
            WidgetKind.HOURLY -> {
                val reading = hero(context, v, look, fmt.temp(snap.tempF), 1f, tempSp = 42f, iconDp = 40f, room = HERO_ROOM_DP)
                // The row holds two lines, so a long say line takes both.
                if (pen.lines(say, 15.5f, (size.width - HOURLY_ROW_DP - reading).toInt()) > 1) v.show(R.id.feels, false)
                val points = points(size.width, fs)
                val text = TIMES_DP * fs + CHART_CHROME_DP + growth(fs)
                val bands = size.height >= HOURLY_CHROME_DP + HOURLY_CHART_DP + text + BANDS_DP
                // Tall enough: the coming days below the hours.
                val room = size.height - HOURLY_CHROME_DP - HOURLY_CHART_DP - text - BANDS_DP - DAYS_GAP_DP
                val days = room >= dayText(fs, wet = true, iconDp = 24)
                // Not tall enough for them: the line gets the room.
                val spare = if (days || !bands) 0 else (room + DAYS_GAP_DP).toInt().coerceIn(0, MAX_STRETCH_DP)
                // Too short for the full chart: it flattens, then goes.
                val chart = minOf(HOURLY_CHART_DP + spare, (size.height - HOURLY_CHROME_DP - text).toInt())
                pen.hours(v, snap, if (chart >= MIN_CHART_DP) points else 0, size.width - SIDES_DP, chart, bands)
                v.show(R.id.days, days)
                if (days) pen.days(v, snap, columns(size.width), room, iconDp = 24)
            }
            WidgetKind.DETAILS -> {
                v.text(context, R.id.hilo, range, pal.sub)
                v.show(R.id.hilo, alert == null)
                hero(context, v, look, fmt.temp(snap.tempF), 1f, tempSp = 52f, iconDp = 46f, room = HERO_ROOM_DP)
                // Large text or a short grid leaves out the sun, then the second row; a tall one adds the hours.
                val tile = TILE_TEXT_DP * fs + TILE_CHROME_DP
                val sun = SUN_CHROME_DP + SUN_TEXT_DP * fs
                val chart = CHART_DP + growth(fs) + TIMES_DP * fs + CHART_CHROME_DP + BANDS_DP + DETAILS_GAP_DP
                var room = size.height - DETAILS_CHROME_DP - heroHeight(fs) - tile
                val second = room >= tile + DETAILS_GAP_DP
                if (second) room -= tile + DETAILS_GAP_DP
                val sunny = snap.sun != null && room >= sun
                if (sunny) room -= sun
                pen.hours(v, snap, if (room >= chart) points(size.width, fs) else 0, size.width - SIDES_DP, CHART_DP, bands = true)
                v.show(R.id.row_2, second)
                pen.tiles(v, R.id.row_1, picked.take(2), snap)
                pen.tiles(v, R.id.row_2, if (second) picked.drop(2).take(2) else emptyList(), snap)
                v.show(R.id.sun, sunny)
                if (sunny) pen.sun(v, snap.sun!!, snap.now, size.width - SIDES_DP)
            }
            WidgetKind.COMBO -> {
                v.text(context, R.id.hilo, range, pal.sub)
                hero(context, v, look, fmt.temp(snap.tempF), 1f, tempSp = 54f, iconDp = 46f, room = HERO_ROOM_DP)
                if (alert != null) {
                    pen.fill(v, R.id.alert_fill, pal.text, SOFT)
                    v.text(context, R.id.alert_until, until(alert, snap.now), pal.sub)
                }
                val chart = if (alert != null) ALERT_CHART_DP else CHART_DP
                val top = COMBO_CHROME_DP + (if (alert != null) ALERT_DP else 0) + heroHeight(fs)
                val hoursDp = chart + growth(fs) + TIMES_DP * fs + CHART_CHROME_DP
                val room = size.height - top
                // A short grid gives up the bands so the days aren't cut, then the hours, or the days if only the hours fit.
                val bands = room - hoursDp - BANDS_DP >= dayText(fs, wet = true, iconDp = 24) - DAY_SLACK_DP
                val least = dayText(fs, wet = false, iconDp = 24) - DAY_SLACK_DP
                val hours = room - hoursDp >= least || room < least
                val days = room >= least
                pen.hours(v, snap, if (hours) points(size.width, fs) else 0, size.width - SIDES_DP, chart, bands)
                v.show(R.id.days, days)
                if (days) pen.days(v, snap, columns(size.width), room - (if (hours) hoursDp else 0f) - (if (bands) BANDS_DP else 0), iconDp = 24)
            }
            WidgetKind.ICON -> Unit // built by buildIcon, above
        }
        return v
    }

    private fun buildIcon(context: Context, snap: WidgetSnapshot?, clickable: Boolean, size: Size): RemoteViews {
        val v = RemoteViews(context.packageName, R.layout.widget_icon)
        v.setInt(R.id.plate, "setBackgroundResource", AppIcon.plate(context))
        val plate = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            minOf(size.width, size.height).coerceIn(ICON_MIN_DP, ICON_MAX_DP).toFloat()
        } else {
            ICON_MIN_DP.toFloat()
        }
        val s = plate / ICON_MAX_DP
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            v.square(R.id.plate, plate)
            v.square(R.id.icon, 34 * s)
        }
        // Too small for words: a red dot says an alert is in effect, and a tap opens it.
        val alert = snap?.alert
        v.show(R.id.alert_dot, alert != null)
        v.show(R.id.temp, snap != null)
        if (clickable) {
            v.setOnClickPendingIntent(android.R.id.background, if (alert != null) alertIntent(context, alert) else openApp(context))
        }
        if (snap == null) {
            v.setImageViewResource(R.id.icon, R.drawable.wx_sun_cloud)
            v.setContentDescription(android.R.id.background, context.getString(R.string.app_name))
            return v
        }
        v.setImageViewResource(R.id.icon, WeatherCodes.icon(snap.code, snap.isDay, lightSurface = false))
        val temp = WidgetFormat(NotifyStore(context).units).temp(snap.tempF)
        // The plate doesn't grow with the system font size, so neither does this.
        val sp = 16 * s / context.resources.configuration.fontScale
        v.setImageViewBitmap(R.id.temp, number(context, WidgetLook.DEFAULT, temp, sp, medium = true, color = 0xffffffff.toInt()))
        v.setContentDescription(
            android.R.id.background,
            "${context.getString(R.string.app_name)}, $temp, ${WeatherCodes.label(snap.code)}" +
                (alert?.let { ", ${it.event} in effect" } ?: ""),
        )
        return v
    }

    /** What every kind says about right now: how it feels, then what comes next or the alert. */
    private fun now(
        context: Context, v: RemoteViews, kind: WidgetKind, pal: Palette, fmt: WidgetFormat, snap: WidgetSnapshot,
        label: String, clickable: Boolean,
    ) {
        val alert = snap.alert
        // The Big combo has room for both; elsewhere the alert takes the line's place.
        val swap = alert != null && kind != WidgetKind.COMBO
        v.setImageViewResource(R.id.icon, WeatherCodes.icon(snap.code, snap.isDay, pal.lightSurface))
        v.show(R.id.icon, !swap || kind == WidgetKind.COMPACT)
        v.text(context, R.id.feels, snap.age ?: snap.feelsF?.let { "Feels like ${fmt.temp(it)}" } ?: "", pal.sub)
        // The Hourly widget's one row has the alert's name there.
        v.show(R.id.feels, !(swap && kind == WidgetKind.HOURLY))
        v.text(context, R.id.say, snap.precipNote?.full ?: label, pal.text)
        v.show(R.id.say, !swap)
        // Set either way: launchers reuse the views from the last render.
        val row = if (kind == WidgetKind.NOW3) R.id.alert_name else R.id.alert
        v.show(row, alert != null)
        if (alert == null) return
        v.text(context, R.id.alert_name, alert.event, if (kind == WidgetKind.NOW3) pal.bad else pal.text)
        if (clickable) v.setOnClickPendingIntent(row, alertIntent(context, alert))
    }

    private fun until(alert: WidgetSnapshot.Alert, now: LocalDateTime): String {
        val u = alert.until ?: return ""
        val day = if (u.toLocalDate() != now.toLocalDate()) {
            u.dayOfWeek.getDisplayName(java.time.format.TextStyle.SHORT, java.util.Locale.US) + " "
        } else {
            ""
        }
        return "Until $day${WidgetFormat.clockText(u)}"
    }

    /** How many points the hour chart has room for, with their times apart. */
    private fun roomFor(width: Int, fontScale: Float) = ((width - SIDES_DP) / maxOf(HOUR_DP.toFloat(), TIME_WIDTH_DP * fontScale)).toInt()

    private fun points(width: Int, fontScale: Float) = roomFor(width, fontScale).coerceIn(MIN_POINTS, MAX_POINTS)

    private fun columns(width: Int) = ((width - SIDES_DP) / DAY_DP).coerceIn(3, WidgetSnapshot.MAX_DAYS)

    /** What the system font size adds to the hour chart, for its numbers. */
    private fun growth(fontScale: Float) = NUMBER_DP * (fontScale - 1)

    private fun heroHeight(fontScale: Float) = HERO_CHROME_DP + HERO_TEXT_DP * fontScale

    /** A day column's height without its bar. */
    private fun dayText(fontScale: Float, wet: Boolean, iconDp: Int) = DAY_CHROME_DP + iconDp + (DAY_TEXT_DP + if (wet) DAY_POP_DP else 0) * fontScale

    /** Shown from 20%: below that a number on every slot is noise. */
    private fun pop(p: Int?): String = if (p != null && p >= 20) "$p%" else ""

    /**
     * The big temperature and icon at [scale] times their design size, between 1 and [MAX_HERO].
     * [room] is the width in dp they share; a longer reading ("104°") shrinks to fit it.
     * Set on every render, small or not: launchers reuse the views from the last one.
     * Returns the width in dp they take.
     */
    private fun hero(
        context: Context, v: RemoteViews, look: WidgetLook, temp: String, scale: Float, tempSp: Float, iconDp: Float, room: Int,
        max: Float = MAX_HERO,
    ): Float {
        val s = scale.coerceIn(1f, max)
        val icon = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) iconDp * s else iconDp
        val bmp = reading(context, look, temp, tempSp * s, (room - icon).coerceAtLeast(MIN_READING_DP))
        v.setImageViewBitmap(R.id.reading, bmp)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) v.square(R.id.icon, icon)
        return bmp.width / context.resources.displayMetrics.density + icon
    }

    /**
     * [text] in the look's hero face (Space Grotesk, or the system's for Android), white for the view to tint and trimmed to its ink. A picture
     * because launchers don't load an app's fonts. The font file holds digits, "°" and "-" only.
     */
    private fun reading(context: Context, look: WidgetLook, text: String, sp: Float, maxDp: Float): Bitmap {
        val metrics = context.resources.displayMetrics
        val paint = face(context, look, sp, medium = false, spacing = -0.05f)
        val ink = Rect()
        paint.getTextBounds(text, 0, text.length, ink)
        val max = maxDp * metrics.density
        if (ink.width() > max) {
            paint.textSize *= max / ink.width()
            paint.getTextBounds(text, 0, text.length, ink)
        }
        // A pixel all round for the soft edges.
        val bmp = Bitmap.createBitmap(metrics, ink.width() + 2, ink.height() + 2, Bitmap.Config.ARGB_8888)
        Canvas(bmp).drawText(text, 1f - ink.left, 1f - ink.top, paint)
        return bmp
    }

    private fun face(context: Context, look: WidgetLook, sp: Float, medium: Boolean, spacing: Float) =
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = 0xffffffff.toInt()
            if (look == WidgetLook.ANDROID) {
                typeface = Typeface.create(if (medium) "sans-serif-medium" else "sans-serif", Typeface.NORMAL)
                letterSpacing = -0.015f
            } else {
                typeface = context.resources.getFont(if (medium) R.font.space_grotesk_digits_medium else R.font.space_grotesk_digits)
                letterSpacing = spacing
            }
            textSize = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, sp, context.resources.displayMetrics)
        }

    /**
     * A small temperature in the look's number face, with its digits in the middle of the
     * picture and the degree sign hanging past them, so a column of them lines up. White for
     * the view to tint.
     */
    private fun number(
        context: Context, look: WidgetLook, text: String, sp: Float, medium: Boolean, color: Int = 0xffffffff.toInt(),
    ): Bitmap {
        val paint = face(context, look, sp, medium, spacing = -0.02f).apply { this.color = color }
        val digits = text.removeSuffix("°")
        val width = paint.measureText(digits)
        val sign = paint.measureText("°")
        // One height for every number, whichever digits it has.
        val ink = Rect()
        paint.getTextBounds("0°", 0, 2, ink)
        val bmp = Bitmap.createBitmap(
            context.resources.displayMetrics, (width + sign * 2).roundToInt() + 2, ink.height() + 2, Bitmap.Config.ARGB_8888,
        )
        Canvas(bmp).drawText(text, (bmp.width - width) / 2, 1f - ink.top, paint)
        return bmp
    }

    /** Draws the parts that repeat: the hour chart, the day columns and the reading tiles. */
    private class Pen(val context: Context, val look: WidgetLook, val pal: Palette, val fmt: WidgetFormat) {
        private val metrics = context.resources.displayMetrics
        private val density = metrics.density
        private val fs = context.resources.configuration.fontScale

        private fun bitmap(w: Float, h: Float): Bitmap = Bitmap.createBitmap(
            metrics, (w * density).roundToInt().coerceAtLeast(1), (h * density).roundToInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888,
        )

        /** A white shape in [ink], faded to [alpha]: the color can still follow dark mode. */
        fun fill(v: RemoteViews, id: Int, ink: Ink, alpha: Float) {
            v.tint(context, id, ink)
            v.setInt(id, "setImageAlpha", (alpha * 255).roundToInt())
        }

        /** Temperatures on a line at every other hour, over the sky in bands. Hidden at 0 [points]. */
        fun hours(v: RemoteViews, snap: WidgetSnapshot, points: Int, width: Int, chartDp: Int, bands: Boolean) {
            val n = minOf(points, (snap.hours.size + 1) / 2)
            v.show(R.id.hours_block, n >= MIN_POINTS)
            v.removeAllViews(R.id.hours)
            v.removeAllViews(R.id.bands)
            if (n < MIN_POINTS) return

            val shown = List(n) { snap.hours[it * 2] }
            val lo = shown.minOf { it.tempF }
            val hi = shown.maxOf { it.tempF }
            val number = NUMBER_DP * fs
            val height = chartDp + growth(fs)
            val travel = height - number - DOT_DROP_DP - DOT_DP / 2 - 1
            val tops = shown.map { (if (hi > lo) (hi - it.tempF) / (hi - lo) * travel else travel / 2.0).toFloat() }
            val line = line(tops.map { it + number + DOT_DROP_DP }, width.toFloat(), height)
            v.setImageViewBitmap(R.id.chart_line, line)
            v.tint(context, R.id.chart_line, pal.sub)

            shown.forEachIndexed { i, h ->
                val c = RemoteViews(context.packageName, R.layout.cell_hour)
                c.setImageViewBitmap(R.id.temp, number(context, look, fmt.temp(h.tempF), 16.5f, medium = true))
                c.tint(context, R.id.temp, pal.text)
                c.setViewPadding(R.id.temp, 0, px(tops[i] + 2 * fs), 0, 0)
                // Its picture is the chart's full height, which holds every cell to the same one.
                c.setImageViewBitmap(R.id.dot, dot(tops[i] + number + DOT_DROP_DP, height, tempColor(h.tempF, pal.lightSurface)))
                c.text(context, R.id.time, h.label, if (i == 0) pal.text else pal.sub)
                v.addView(R.id.hours, c)
            }

            v.show(R.id.bands, bands)
            if (!bands) return
            val skies = SkyBand.forPoints(snap.hours, n)
            var start = 0
            while (start < n) {
                var end = start + 1
                // Partly cloudy by day and by night are one stretch to the reader.
                while (end < n && skies[end].label == skies[start].label) end++
                v.addView(R.id.bands, band(skies[start], end - start, (end - start) * width.toFloat() / n))
                start = end
            }
        }

        private fun px(dp: Float) = (dp * density).roundToInt()

        private fun line(ys: List<Float>, width: Float, height: Float): Bitmap {
            val bmp = bitmap(width, height)
            val canvas = Canvas(bmp)
            canvas.scale(density, density)
            val step = width / ys.size
            val path = Path()
            ys.forEachIndexed { i, y -> if (i == 0) path.moveTo(step / 2, y) else path.lineTo(step * (i + 0.5f), y) }
            val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = 0xffffffff.toInt()
                alpha = 140
                style = Paint.Style.STROKE
                strokeWidth = 2f
                strokeJoin = Paint.Join.ROUND
            }
            canvas.drawPath(path, paint)
            // A gap around each dot, so it stands clear on any background.
            val gap = Paint(Paint.ANTI_ALIAS_FLAG).apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR) }
            ys.forEachIndexed { i, y -> canvas.drawCircle(step * (i + 0.5f), y, DOT_DP / 2 + 2.5f, gap) }
            return bmp
        }

        private fun dot(y: Float, height: Float, color: Int): Bitmap {
            val bmp = bitmap(DOT_DP + 1, height)
            val canvas = Canvas(bmp)
            canvas.scale(density, density)
            canvas.drawCircle((DOT_DP + 1) / 2, y, DOT_DP / 2, Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color })
            return bmp
        }

        private fun band(sky: SkyBand, points: Int, width: Float): RemoteViews {
            val c = RemoteViews(context.packageName, BANDS[points - 1])
            fill(c, R.id.fill, Ink(fixed = sky.color), sky.share)
            c.setImageViewResource(R.id.glyph, sky.icon)
            c.tint(context, R.id.glyph, pal.text)
            c.setContentDescription(R.id.fill, sky.label)
            val fits = textWidth(sky.label, 12.5f) + BAND_CHROME_DP <= width
            c.show(R.id.label, fits)
            if (fits) {
                c.text(context, R.id.label, sky.label, pal.text)
            } else {
                // Only the picture, in the middle.
                val side = px(((width - 2 - 16) / 2).coerceAtLeast(0f))
                c.setViewPadding(R.id.band_row, side, 0, 0, 0)
            }
            return c
        }

        /** One line or two, for [text] in [dp] of width. */
        fun lines(text: String, sp: Float, dp: Int): Int = if (textWidth(text, sp) > dp) 2 else 1

        /** How many lines [text] wraps to in [dp] of width, up to [max]. */
        fun wrap(text: String, sp: Float, dp: Int, max: Int): Int =
            StaticLayout.Builder.obtain(text, 0, text.length, textPaint(sp), px(dp.toFloat()).coerceAtLeast(1)).build().lineCount.coerceAtMost(max)

        private fun textWidth(text: String, sp: Float): Float = textPaint(sp).measureText(text) / density

        private fun textPaint(sp: Float) = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            textSize = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, sp, metrics)
        }

        /** The first [count] days from today, in columns [height] dp tall. The bars go when there is no room. */
        fun days(v: RemoteViews, snap: WidgetSnapshot, count: Int, height: Float, iconDp: Int) {
            v.removeAllViews(R.id.days)
            val days = snap.days.take(count)
            if (days.isEmpty()) return
            val min = days.minOf { it.loF }
            val max = days.maxOf { it.hiF }
            // Short: the chance of rain goes first, then the picture shrinks, so the low is never cut.
            val wet = days.any { pop(it.pop).isNotEmpty() } && height >= dayText(fs, wet = true, iconDp) - DAY_SLACK_DP
            val resizes = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
            val picture = minOf(iconDp, (height - dayText(fs, wet, 0) + DAY_SLACK_DP).toInt())
            val pictured = picture >= if (resizes) MIN_DAY_ICON_DP else iconDp
            val track = height - dayText(fs, wet, iconDp)
            for ((i, d) in days.withIndex()) {
                val c = RemoteViews(context.packageName, R.layout.cell_day_col)
                c.text(context, R.id.day, d.label, pal.text)
                c.setImageViewResource(R.id.icon, WeatherCodes.icon(d.code, true, pal.lightSurface))
                c.show(R.id.icon, pictured)
                if (pictured && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) c.square(R.id.icon, picture.toFloat())
                c.text(context, R.id.pop, pop(d.pop), pal.rain)
                c.show(R.id.pop, wet)
                c.setImageViewBitmap(R.id.hi, number(context, look, fmt.temp(d.hiF), 17f, medium = true))
                c.tint(context, R.id.hi, pal.text)
                c.setImageViewBitmap(R.id.lo, number(context, look, fmt.temp(d.loF), 15f, medium = false))
                c.tint(context, R.id.lo, pal.sub)
                c.show(R.id.bar, track >= MIN_TRACK_DP)
                if (track >= MIN_TRACK_DP) c.setImageViewBitmap(R.id.bar, bar(d, min, max, track, if (i == 0) snap.tempF else null))
                v.addView(R.id.days, c)
            }
        }

        /** A day's range on the scale every column shares, with a dot at [now] on today's. */
        private fun bar(d: WidgetSnapshot.Day, min: Double, max: Double, height: Float, now: Double?): Bitmap {
            val w = TRACK_DP
            val r = w / 2
            val bmp = bitmap(w, height)
            val canvas = Canvas(bmp)
            canvas.scale(bmp.width / w, bmp.height / height)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG)
            paint.color = pal.text.resolve(context)
            paint.alpha = (SOFT * 255).roundToInt()
            canvas.drawRoundRect(RectF(0f, 0f, w, height), r, r, paint)

            val span = (max - min).takeIf { it > 0 } ?: 1.0
            var top = ((max - d.hiF) / span * height).toFloat()
            var bottom = ((max - d.loF) / span * height).toFloat()
            // At least a full circle, within the track.
            if (bottom - top < w) {
                top = ((top + bottom - w) / 2).coerceIn(0f, height - w)
                bottom = top + w
            }
            val light = pal.lightSurface
            paint.color = 0xffffffff.toInt()
            paint.shader = LinearGradient(
                0f, top, 0f, bottom,
                IntArray(5) { tempColor(d.hiF + (d.loF - d.hiF) * it / 4, light) }, null, Shader.TileMode.CLAMP,
            )
            canvas.drawRoundRect(RectF(0f, top, w, bottom), r, r, paint)
            if (now == null) return bmp
            // Its middle stays a radius inside the pill, so at either end it shares the round end's center.
            val part = if (d.hiF > d.loF) ((d.hiF - now) / (d.hiF - d.loF)).coerceIn(0.0, 1.0).toFloat() else 0.5f
            val y = top + r + (bottom - top - w) * part
            paint.shader = null
            paint.color = 0x47000000
            canvas.drawCircle(r, y, 4.4f, paint)
            paint.color = 0xffffffff.toInt()
            canvas.drawCircle(r, y, 3.3f, paint)
            return bmp
        }

        fun tiles(v: RemoteViews, row: Int, picked: List<WidgetReading>, snap: WidgetSnapshot) {
            v.removeAllViews(row)
            for (r in picked) {
                val t = tile(r, snap)
                val c = RemoteViews(context.packageName, R.layout.cell_detail)
                if (t.notable) {
                    fill(c, R.id.tile, Ink(fixed = 0xfff0be3c.toInt()), if (pal.lightSurface) 0.38f else 0.30f)
                } else {
                    fill(c, R.id.tile, pal.text, if (pal.lightSurface) 0.08f else SOFT)
                }
                c.text(context, R.id.label, r.label, pal.sub)
                c.text(context, R.id.value, t.value, pal.text)
                c.text(context, R.id.unit, t.note, pal.text)
                v.addView(row, c)
            }
        }

        /** [notable] readings get the warm tile. */
        private inner class Tile(val value: String, val note: String = "", val notable: Boolean = false)

        private fun tile(r: WidgetReading, snap: WidgetSnapshot): Tile = when (r) {
            WidgetReading.WIND -> snap.windMph?.let { mph ->
                val (value, unit) = fmt.wind(mph)
                val from = snap.windDeg?.let { " ${WidgetFormat.direction(it)}" } ?: ""
                val gust = snap.gustMph?.takeIf { it - mph >= 5 && it >= GUSTY_MPH }
                Tile(value, unit.trim() + from + (gust?.let { ", gusts ${fmt.wind(it).first}" } ?: ""), (gust ?: 0.0) >= STRONG_GUST_MPH || mph >= WINDY_MPH)
            }
            // Muggy goes by the dew point: 90% on a cold morning is nothing to feel.
            WidgetReading.HUMIDITY -> snap.humidity?.let { h ->
                val muggy = snap.dewF != null && snap.dewF >= MUGGY_DEW_F
                Tile("$h%", if (muggy) "Muggy" else if (h < 30) "Dry" else "", muggy)
            }
            // getUVLabel's bands.
            WidgetReading.UV -> snap.uv?.roundToInt()?.let { uv ->
                Tile("$uv", when { uv <= 2 -> "Low"; uv <= 5 -> "Moderate"; uv <= 7 -> "High"; uv <= 10 -> "Very high"; else -> "Extreme" }, uv >= 8)
            }
            // AirQuality.jsx's bands, with "Unhealthy for Sensitive Groups" cut to fit a tile.
            WidgetReading.AIR -> snap.aqi?.let { a ->
                val note = when {
                    a <= 50 -> "Good"
                    a <= 100 -> "Moderate"
                    a <= 150 -> "Sensitive"
                    a <= 200 -> "Unhealthy"
                    a <= 300 -> "Very bad"
                    else -> "Hazardous"
                }
                Tile("$a", note, a > 100)
            }
            WidgetReading.RAIN -> snap.rainChanceToday?.let { Tile("$it%", "today") }
            WidgetReading.PRESSURE -> snap.pressureHpa?.let {
                Tile(fmt.pressure(it).first, when (snap.pressureTrend) { 1 -> "Rising"; -1 -> "Falling"; else -> "Steady" })
            }
            WidgetReading.DEW -> snap.dewF?.let { Tile(fmt.temp(it), if (it >= MUGGY_DEW_F) "Muggy" else "", it >= MUGGY_DEW_F) }
        } ?: Tile("-")

        fun sun(v: RemoteViews, sun: WidgetSnapshot.SunDay, now: LocalDateTime, width: Int) {
            val part = sun.progress(now)
            fill(v, R.id.sun_track, pal.text, if (pal.lightSurface) 0.08f else SOFT)
            val w = width.toFloat()
            val bmp = bitmap(w, SUN_DP)
            val canvas = Canvas(bmp)
            canvas.scale(density, density)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xfff5b83d.toInt() }
            val mid = SUN_DP / 2
            // The dot stays whole at either end, and is gone while the sun is down.
            val x = mid + (w - SUN_DP) * part
            if (part > 0f) canvas.drawRoundRect(RectF(0f, mid - 3, if (part < 1f) x else w, mid + 3), 3f, 3f, paint)
            if (part > 0f && part < 1f) {
                canvas.drawCircle(x, mid, mid, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xffffffff.toInt() })
                canvas.drawCircle(x, mid, mid - 3, paint)
            }
            v.setImageViewBitmap(R.id.sun_bar, bmp)
            v.text(context, R.id.sunrise, "Sunrise ${WidgetFormat.clockText(sun.rise)}", pal.sub)
            v.text(context, R.id.sunset, "Sunset ${WidgetFormat.clockText(sun.set)}", pal.sub)
        }
    }

    // TEMP_STOPS and TEMP_STOPS_LIGHT from weatherCodes.js.
    private val STOPS = arrayOf(
        10 to 0x5ab4ff, 32 to 0x4cc6ff, 45 to 0x36d3b4, 60 to 0x46d583,
        75 to 0xf7bd50, 85 to 0xff8560, 95 to 0xf9608c, 110 to 0xcc5de8,
    )
    private val STOPS_LIGHT = arrayOf(
        10 to 0x2563eb, 32 to 0x0083b8, 45 to 0x0b8f86, 60 to 0x0d9048,
        75 to 0xb57614, 85 to 0xc94f32, 95 to 0xc0265a, 110 to 0x9333ea,
    )

    private fun tempColor(f: Double, light: Boolean): Int {
        val stops = if (light) STOPS_LIGHT else STOPS
        if (f <= stops.first().first) return 0xff000000.toInt() or stops.first().second
        if (f >= stops.last().first) return 0xff000000.toInt() or stops.last().second
        for (i in 0 until stops.size - 1) {
            val (t0, c0) = stops[i]
            val (t1, c1) = stops[i + 1]
            if (f <= t1) {
                val t = (f - t0) / (t1 - t0)
                fun ch(shift: Int): Int {
                    val a = (c0 shr shift) and 0xff
                    val b = (c1 shr shift) and 0xff
                    return (a + t * (b - a)).roundToInt()
                }
                return (0xff shl 24) or (ch(16) shl 16) or (ch(8) shl 8) or ch(0)
            }
        }
        return 0xff000000.toInt() or stops.last().second
    }

    private fun RemoteViews.show(id: Int, shown: Boolean) = setViewVisibility(id, if (shown) View.VISIBLE else View.GONE)

    private fun RemoteViews.text(context: Context, id: Int, text: String, ink: Ink) {
        setTextViewText(id, text)
        ink(context, id, ink)
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private fun RemoteViews.square(id: Int, dp: Float) {
        setViewLayoutWidth(id, dp, TypedValue.COMPLEX_UNIT_DIP)
        setViewLayoutHeight(id, dp, TypedValue.COMPLEX_UNIT_DIP)
    }

    private fun RemoteViews.ink(context: Context, id: Int, ink: Ink) {
        if (ink.res != 0 && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            setColorStateList(id, "setTextColor", ink.res)
        } else {
            setTextColor(id, ink.resolve(context))
        }
    }

    /** Colors a white picture. The launcher resolves the color where it can, so it follows dark mode. */
    private fun RemoteViews.tint(context: Context, id: Int, ink: Ink) {
        if (ink.res != 0 && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            setColor(id, "setColorFilter", ink.res)
        } else {
            setInt(id, "setColorFilter", ink.resolve(context))
        }
    }

    /** The refresh button, a spinner while a tap's fetch is out. Hidden until there is a place to fetch. */
    private fun refreshButton(context: Context, v: RemoteViews, pal: Palette, kind: WidgetKind, clickable: Boolean) {
        val hasPlace = NotifyStore(context).latitude != null
        v.setViewVisibility(R.id.refresh_button, if (hasPlace || !clickable) View.VISIBLE else View.GONE)
        v.tint(context, R.id.refresh, pal.text)
        val busy = clickable && WidgetRefresh.pending(context)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            if (pal.text.res != 0) {
                v.setColorStateList(R.id.refresh_spinner, "setIndeterminateTintList", pal.text.res)
            } else {
                v.setColorStateList(R.id.refresh_spinner, "setIndeterminateTintList", ColorStateList.valueOf(pal.text.fixed))
            }
            v.setViewVisibility(R.id.refresh, if (busy) View.GONE else View.VISIBLE)
            v.setViewVisibility(R.id.refresh_spinner, if (busy) View.VISIBLE else View.GONE)
        } else {
            // The spinner can't take the palette's color before Android 12, so the arrow dims.
            v.setInt(R.id.refresh, "setImageAlpha", if (busy) 90 else 255)
        }
        if (clickable) v.setOnClickPendingIntent(R.id.refresh_button, refreshIntent(context, kind))
    }

    private fun refreshIntent(context: Context, kind: WidgetKind): PendingIntent {
        val intent = Intent(context, kind.provider).setAction(AlekWidgetProvider.ACTION_REFRESH)
        return PendingIntent.getBroadcast(
            context, REFRESH_REQUEST + kind.ordinal, intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }

    private const val REFRESH_REQUEST = 1000

    // How a widget spends its room (see build). In dp, matching the layouts; TEXT, TIMES and
    // NUMBER heights grow with the system font size.
    /** Kept free: launchers can give a widget a dp or two less than they say, and text heights round up. */
    internal const val SPARE_DP = 3
    /** The 16dp either side. */
    private const val SIDES_DP = 32
    private const val HOUR_DP = 44
    /** "12 AM" with air around it. */
    private const val TIME_WIDTH_DP = 40
    private const val MIN_POINTS = 3
    private const val MAX_POINTS = 8
    /** The hour chart's height: its numbers, line and dots. */
    private const val CHART_DP = 46
    private const val HOURLY_CHART_DP = 48
    private const val ALERT_CHART_DP = 40
    /** The flattest the hour chart gets. */
    private const val MIN_CHART_DP = 34
    private const val NUMBER_DP = 16
    private const val DOT_DP = 11f
    /** From the bottom of a number's row to the middle of its dot. */
    private const val DOT_DROP_DP = 9.5f
    private const val TIMES_DP = 15
    private const val CHART_CHROME_DP = 11
    private const val BANDS_DP = 26
    /** Around a band's name: its padding, picture and gap, and a little air. */
    private const val BAND_CHROME_DP = 39
    private val BANDS = intArrayOf(
        R.layout.band_1, R.layout.band_2, R.layout.band_3, R.layout.band_4,
        R.layout.band_5, R.layout.band_6, R.layout.band_7, R.layout.band_8,
    )

    /** Room for one more day, in a wide widget and in the Now + 3-day's narrower half. */
    private const val DAY_DP = 58
    private const val NOW3_DAY_DP = 43
    private const val NOW3_LEFT_DP = 168
    private const val NOW3_READING_DP = 118
    private const val NOW3_MAX_HERO = 1.25f
    private const val DAY_CHROME_DP = 22
    private const val DAY_TEXT_DP = 40
    private const val DAY_POP_DP = 16
    /** The margin that goes with the bar when a day column has no room for one. */
    private const val DAY_SLACK_DP = 6
    private const val MIN_DAY_ICON_DP = 16
    private const val TRACK_DP = 12f
    private const val MIN_TRACK_DP = 16f

    /** "Today" with air around it. */
    private const val TODAY_DP = 40
    /** The Now + 3-day's left half: its padding and picture, its reading and feels line, and its width. */
    private const val NOW3_CHROME_DP = 81
    private const val NOW3_TEXT_DP = 54
    private const val NOW3_SAY_DP = 124

    // The Compact widget the same way, and what's beside its feels line.
    private const val COMPACT_CHROME_DP = 78
    private const val COMPACT_TEXT_DP = 55
    private const val COMPACT_FEELS_DP = 60
    private const val COMPACT_PADDING_DP = 34
    private const val COMPACT_ROW_DP = 40
    /** An alert's badge and the gap after it. */
    private const val BADGE_DP = 35
    /** One line of what comes next, and of an alert's name. */
    private const val SAY_LINE_DP = 18.5f
    private const val ALERT_LINE_DP = 17f
    /** The big temperature at its design size, and the feels line. */
    private const val READING_DP = 39
    private const val FEELS_DP = 17
    private const val NOW3_FEELS_GAP_DP = 9

    private const val HERO_CHROME_DP = 37
    private const val HERO_TEXT_DP = 40
    private const val HOURLY_CHROME_DP = 72
    /** Around the Hourly's reading and picture: padding, gaps and the refresh arrow. */
    private const val HOURLY_ROW_DP = 82
    private const val MAX_STRETCH_DP = 90
    private const val DAYS_GAP_DP = 12
    private const val COMBO_CHROME_DP = 44
    private const val ALERT_DP = 52
    private const val DETAILS_CHROME_DP = 23
    private const val DETAILS_GAP_DP = 8
    private const val TILE_TEXT_DP = 38
    private const val TILE_CHROME_DP = 15
    private const val SUN_DP = 14f
    private const val SUN_CHROME_DP = 27
    private const val SUN_TEXT_DP = 15

    /** The Weather icon's round plate. */
    private const val ICON_MIN_DP = 52
    private const val ICON_MAX_DP = 64

    /** The big temperature and icon's share of a wide widget; what comes next takes the rest. */
    private const val HERO_ROOM_DP = 160
    private const val MIN_READING_DP = 40f
    /** How far the big temperature and icon grow, at most. */
    private const val MAX_HERO = 1.5f

    /** How strong the soft fills are: day tracks, tiles and the alert's bar. */
    private const val SOFT = 0.14f

    // Gusts are named from 15 mph; wind gets the warm tile from 20, or gusts from 30.
    private const val WINDY_MPH = 20
    private const val GUSTY_MPH = 15
    private const val STRONG_GUST_MPH = 30
    private const val MUGGY_DEW_F = 68

    /** Request code for the alert tap, apart from openApp's 0, so neither replaces the other. */
    private val ALERT_REQUEST = "widget-alert".hashCode()

    /**
     * Opens the app on [alert]'s sheet, the way a tapped alert notification does
     * (WeatherNotifier.EXTRA_OPEN, then useNotificationOpen in the page). The widget's place
     * is the notifications' place, so the target is the same.
     */
    private fun alertIntent(context: Context, alert: WidgetSnapshot.Alert): PendingIntent {
        val store = NotifyStore(context)
        val open = JSONObject().put("kind", "alert").put("event", alert.event)
            .putOpt("id", alert.id)
            .putOpt("lat", store.latitude)
            .putOpt("lon", store.longitude)
            .putOpt("name", store.placeName)
        val intent = Intent(context, MainActivity::class.java)
            .putExtra(WeatherNotifier.EXTRA_OPEN, open.toString())
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        return PendingIntent.getActivity(
            context, ALERT_REQUEST, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }

    private fun openApp(context: Context): PendingIntent {
        val intent = Intent(context, MainActivity::class.java)
            .setAction(Intent.ACTION_MAIN)
            .addCategory(Intent.CATEGORY_LAUNCHER)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
        return PendingIntent.getActivity(
            context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }

    /** A believable forecast for the setup screen's preview when nothing is cached yet. */
    fun sample(context: Context): WidgetSnapshot {
        val now = LocalDateTime.now()
        val base = now.withMinute(0)
        val pops = listOf(null, null, 20, 70, 80, 60, 40, 20) + List(7) { null }
        val hours = listOf(
            54.0 to 2, 55.0 to 2, 55.0 to 2, 54.0 to 61, 52.0 to 61, 51.0 to 63, 50.0 to 61, 49.0 to 61,
            48.0 to 3, 47.0 to 3, 46.0 to 3, 45.0 to 3, 44.0 to 3, 43.0 to 2, 43.0 to 2,
        ).mapIndexed { i, (t, c) ->
            WidgetSnapshot.Hour(if (i == 0) "Now" else WidgetFormat.hour(base.plusHours(i.toLong())), t, c, true, pops[i])
        }
        val days = listOf(
            Triple(61, 57.0, 41.0), Triple(61, 49.0, 39.0), Triple(0, 46.0, 33.0), Triple(2, 50.0, 35.0),
            Triple(3, 53.0, 38.0), Triple(61, 51.0, 42.0), Triple(1, 48.0, 36.0),
        ).mapIndexed { i, (c, hi, lo) ->
            WidgetSnapshot.Day(
                if (i == 0) "Today" else
                    now.toLocalDate().plusDays(i.toLong()).dayOfWeek.getDisplayName(java.time.format.TextStyle.SHORT, java.util.Locale.US),
                c, hi, lo, when (i) { 0 -> 80; 1, 5 -> 60; else -> null },
            )
        }
        return WidgetSnapshot(
            place = NotifyStore(context).placeName ?: "Home",
            now = now,
            age = null,
            tempF = 54.0, feelsF = 51.0, code = 2, isDay = true,
            humidity = 48, dewF = 35.0, windMph = 9.0, gustMph = 18.0, windDeg = 315.0,
            pressureHpa = 1019.6, pressureTrend = 1, uv = 3.0,
            hiF = 57.0, loF = 41.0, rainChanceToday = 80,
            hours = hours, days = days, aqi = 34, alert = null,
            precipNote = WidgetSnapshot.PrecipNote("Rain", "from", WidgetFormat.hour(base.plusHours(3))),
            sun = WidgetSnapshot.SunDay(now.withHour(7).withMinute(22), now.withHour(16).withMinute(48)),
        )
    }
}
