package com.alekweather.app

import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import java.time.LocalDateTime

/**
 * The bar chart in an expanded rain notification: one bar per hour (or per 15 minutes),
 * times under it, and a key for the colors. The bars come from [NotifyLogic].
 */
object RainGraph {
    // 2:1, the shape a big picture is shown at without being cropped.
    private const val W = 1080
    private const val H = 540
    private const val PAD = 44f

    private class Look(val surface: Int, val ink: Int, val soft: Int, val grid: Int, val levels: List<Int>)

    // Light to heavy is one blue getting stronger against the background; gray is only a chance.
    private val LIGHT = look("#ffffff", "#191919", "#666666", "#e6e6e6", "#c4c4c4", "#79b2f2", "#257de0", "#0f4687")
    private val DARK = look("#191919", "#efefef", "#9c9c9c", "#333333", "#5c5c5c", "#2c6cb5", "#5aa5f3", "#b5d8fc")

    private fun look(surface: String, ink: String, soft: String, grid: String, vararg levels: String) = Look(
        Color.parseColor(surface), Color.parseColor(ink), Color.parseColor(soft), Color.parseColor(grid),
        levels.map { Color.parseColor(it) },
    )

    private val KEY = listOf("Only a chance", "Light", "Moderate", "Heavy")

    /**
     * @param percent the heights are chances: draws 50% and 100% lines and names the highest.
     * @param labelEvery hours between the times along the bottom.
     */
    fun draw(
        context: Context,
        title: String,
        bars: List<NotifyLogic.Bar>,
        percent: Boolean,
        labelEvery: Int,
    ): Bitmap? {
        if (bars.size < 3 || bars.none { it.height > 0f }) return null
        val night = context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK ==
            Configuration.UI_MODE_NIGHT_YES
        val look = if (night) DARK else LIGHT

        val bitmap = Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(look.surface)
        val fill = Paint(Paint.ANTI_ALIAS_FLAG)
        val text = Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = 34f }

        text.color = look.ink
        text.typeface = Typeface.DEFAULT_BOLD
        canvas.drawText(title, PAD, PAD + 30f, text)
        text.typeface = Typeface.DEFAULT

        // The key, only for the colors in use.
        var x = PAD
        val keyY = PAD + 88f
        for (level in bars.filter { it.height > 0f }.map { it.level }.distinct().sorted()) {
            fill.color = look.levels[level]
            canvas.drawRoundRect(RectF(x, keyY - 24f, x + 26f, keyY + 2f), 6f, 6f, fill)
            text.color = look.soft
            canvas.drawText(KEY[level], x + 38f, keyY, text)
            x += 38f + text.measureText(KEY[level]) + 36f
        }

        val left = PAD
        val right = W - PAD - if (percent) 96f else 0f
        val top = PAD + 150f
        val bottom = H - PAD - 48f

        fill.color = look.grid
        if (percent) {
            for (part in listOf(0.5f, 1f)) {
                val y = bottom - (bottom - top) * part
                canvas.drawRect(left, y - 1f, right, y + 1f, fill)
                text.color = look.soft
                canvas.drawText("${(part * 100).toInt()}%", right + 14f, y + 12f, text)
            }
        }
        canvas.drawRect(left, bottom, right, bottom + 2f, fill)

        val step = (right - left) / bars.size
        val gap = minOf(10f, step * 0.18f)
        val tallest = bars.indices.maxByOrNull { bars[it].height } ?: 0
        bars.forEachIndexed { i, bar ->
            val barLeft = left + step * i
            if (bar.height > 0f) {
                fill.color = look.levels[bar.level]
                val y = bottom - (bottom - top) * bar.height.coerceAtMost(1f)
                val r = minOf(10f, bottom - y)
                val shape = Path().apply {
                    addRoundRect(
                        RectF(barLeft + gap / 2, y, barLeft + step - gap / 2, bottom),
                        floatArrayOf(r, r, r, r, 0f, 0f, 0f, 0f), Path.Direction.CW,
                    )
                }
                canvas.drawPath(shape, fill)
            }
            if (percent && i == tallest) {
                text.color = look.ink
                val label = "${(bar.height * 100).toInt()}%"
                val y = bottom - (bottom - top) * bar.height - 10f
                canvas.drawText(label, centered(label, barLeft + step / 2, text, left, right), y, text)
            }
            if (bar.start.minute == 0 && labeled(bar.start, bars, labelEvery)) {
                text.color = look.soft
                val label = NotifyLogic.clock(bar.start.hour)
                // An hour's label sits under its bar; a quarter hour's, where that hour begins.
                val at = if (percent) barLeft + step / 2 else barLeft
                canvas.drawText(label, centered(label, at, text, left, right), bottom + 44f, text)
            }
        }
        return bitmap
    }

    private fun labeled(time: LocalDateTime, bars: List<NotifyLogic.Bar>, every: Int): Boolean {
        val first = bars.first { it.start.minute == 0 }.start
        return java.time.Duration.between(first, time).toHours() % every == 0L
    }

    private fun centered(label: String, at: Float, paint: Paint, min: Float, max: Float): Float {
        val width = paint.measureText(label)
        return (at - width / 2).coerceIn(min, max - width)
    }
}
