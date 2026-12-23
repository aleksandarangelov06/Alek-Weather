package com.alekweather.app

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.os.Build
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.view.View
import android.view.animation.PathInterpolator
import android.widget.FrameLayout
import androidx.core.graphics.ColorUtils
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * The launch screen, over the WebView until the page is ready: the weather where the app
 * opens (see [BootLook]) over the place's name, or the logo when that isn't known. It's still,
 * and laid out exactly as the page's loading screen (.loading-cycle in 18-nowcast-loading.css),
 * so when it fades the same icon is already there underneath.
 */
@SuppressLint("ViewConstructor")
internal class BootOverlay(
    context: Context,
    private var look: BootLook,
    icon: Bitmap?,
    private var art: List<BootArt.Drawn?>?,
) : FrameLayout(context) {

    private companion object {
        const val FADE_MS = 220L

        const val ICON_DP = 136f
        /** The saved icons have this much room around them (ART_PAD_DP in bootWeather.js). */
        const val ICON_PAD_DP = 12f
        const val GAP_DP = 22f
        const val TEXT_DP = 84f
        const val TEXT_SIDE_DP = 32f
        const val TEXT_SIZE_DP = 24f
        const val LINE_HEIGHT = 1.2f

        /** The name's shadow over a sky: CSS 0 1px 14px, as a Paint radius (sigma 7). */
        const val SHADOW_RADIUS_DP = 11.3f

        val BG_LIGHT = Color.rgb(0xF0, 0xF2, 0xF5)
        val BG_DARK = Color.BLACK
        val TEXT_LIGHT = Color.rgb(0x1A, 0x1A, 0x2E)
        val TEXT_DARK = Color.rgb(0xE6, 0xED, 0xF3)

        val EASE = PathInterpolator(0.4f, 0f, 0.2f, 1f)
    }

    private val density = resources.displayMetrics.density
    private var scene = Scene(context, look, icon)
    private var lifting = false

    /** Whether the status and navigation bars sit on something light, for their icons. */
    val topIsLight get() = ColorUtils.calculateLuminance(scene.topColor) > MainActivity.LIGHT_ICON_THRESHOLD
    val bottomIsLight get() = ColorUtils.calculateLuminance(scene.bottomColor) > MainActivity.LIGHT_ICON_THRESHOLD

    init {
        // Takes the touches meant for the app until it lifts, as #boot does.
        isClickable = true
        contentDescription = "Loading ${look.name}"
        addView(scene, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    }

    /** The page's word on what to show. Usually what's already up; otherwise it crossfades. */
    fun setLook(next: BootLook) {
        val same = next.name == look.name && next.iconId == look.iconId && next.sky == look.sky &&
            next.dark(context) == look.dark(context)
        if (lifting || same) return
        look = next
        Thread({
            val icon = next.icon(context)
            val logo = if (icon != null) null else art ?: try {
                BootArt.renderCached(context, density)
            } catch (e: Exception) {
                null
            } catch (e: OutOfMemoryError) {
                null
            }
            post { if (!lifting && look === next) crossfade(Scene(context, next, icon), logo) }
        }, "BootLook").start()
    }

    private fun crossfade(next: Scene, logo: List<BootArt.Drawn?>?) {
        if (logo != null) art = logo
        val old = scene
        scene = next
        contentDescription = "Loading ${look.name}"
        next.alpha = 0f
        addView(next, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        next.animate().alpha(1f).setDuration(FADE_MS).setInterpolator(EASE).withLayer()
            .withEndAction { removeView(old) }
    }

    /** Fades the screen out; [onGone] runs once it has. */
    fun lift(onGone: () -> Unit) {
        if (lifting) return
        lifting = true
        isClickable = false
        animate().alpha(0f).setDuration(FADE_MS).setInterpolator(EASE).withLayer().withEndAction(onGone)
    }

    private fun px(dp: Float) = dp * density

    /** One still picture: the sky or the theme's background, the icon or the logo, the name. */
    private inner class Scene(context: Context, look: BootLook, private val icon: Bitmap?) : View(context) {
        private val dark = look.dark(context)
        private val base = if (dark) BG_DARK else BG_LIGHT
        private val stops = look.skyStops()
        private val name = look.name

        val topColor = stops?.first?.first()?.let { ColorUtils.compositeColors(it, base) } ?: base
        val bottomColor = stops?.first?.last()?.let { ColorUtils.compositeColors(it, base) } ?: base

        private val skyPaint = Paint()
        private val bitmapPaint = Paint(Paint.FILTER_BITMAP_FLAG)
        private val box = RectF()
        private var text: StaticLayout? = null

        // White over a sky, with a shadow, as the page's text is. The WebView scales the page's
        // text by the system's font size, so this follows it too.
        private val textPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            textSize = px(TEXT_SIZE_DP) * resources.configuration.fontScale
            typeface = nameTypeface()
            letterSpacing = -0.4f / TEXT_SIZE_DP
            color = if (stops != null) Color.WHITE else if (dark) TEXT_DARK else TEXT_LIGHT
            if (stops != null) setShadowLayer(px(SHADOW_RADIUS_DP), 0f, density, BootArt.rgb(0x000000, 0.18f))
        }
        private val lineGap = textPaint.fontMetrics.let { textPaint.textSize * LINE_HEIGHT - (it.descent - it.ascent) }

        override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
            if (w == 0 || h == 0) return
            stops?.let { (colors, offsets) ->
                skyPaint.shader = LinearGradient(0f, 0f, 0f, h.toFloat(), colors, offsets, Shader.TileMode.CLAMP)
            }
            val width = max(1, (w - 2f * px(TEXT_SIDE_DP)).roundToInt())
            text = StaticLayout.Builder.obtain(name, 0, name.length, textPaint, width)
                .setAlignment(Layout.Alignment.ALIGN_CENTER)
                .setBreakStrategy(Layout.BREAK_STRATEGY_BALANCED)
                .setLineSpacing(lineGap, 1f)
                .setIncludePad(false)
                .build()
        }

        override fun onDraw(canvas: Canvas) {
            canvas.drawColor(base)
            if (skyPaint.shader != null) canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), skyPaint)
            val layout = text ?: return

            val size = px(ICON_DP)
            val textTop = size + px(GAP_DP)
            val textHeight = max(px(TEXT_DP), layout.lineCount * textPaint.textSize * LINE_HEIGHT)
            val left = (width - size) / 2f
            val top = (height - textTop - textHeight) / 2f

            if (icon != null) {
                val pad = px(ICON_PAD_DP)
                box.set(left - pad, top - pad, left + size + pad, top + size + pad)
                canvas.drawBitmap(icon, null, box, bitmapPaint)
            } else {
                drawLogo(canvas, left, top)
            }

            canvas.save()
            canvas.translate(px(TEXT_SIDE_DP), top + textTop + lineGap / 2f)
            layout.draw(canvas)
            canvas.restore()
        }

        private fun drawLogo(canvas: Canvas, left: Float, top: Float) {
            val drawn = art ?: return
            canvas.save()
            canvas.translate(left, top)
            canvas.scale(ICON_DP / BootArt.STAGE_DP, ICON_DP / BootArt.STAGE_DP)
            BootArt.LAYERS.forEachIndexed { i, layer ->
                val d = drawn[i] ?: return@forEachIndexed
                canvas.drawBitmap(d.bitmap, px(layer.left) + d.left, px(layer.top) + d.top, bitmapPaint)
            }
            canvas.restore()
        }

        private fun nameTypeface(): Typeface {
            val family = Typeface.create("google-sans", Typeface.NORMAL)
            return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                Typeface.create(family, 600, false)
            } else {
                Typeface.create("sans-serif-medium", Typeface.NORMAL)
            }
        }
    }
}
