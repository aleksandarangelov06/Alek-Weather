package com.alekweather.app

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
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
import android.os.SystemClock
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.view.View
import android.view.animation.LinearInterpolator
import android.view.animation.PathInterpolator
import android.widget.FrameLayout
import androidx.core.graphics.ColorUtils
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * The launch screen, over the WebView until the page is ready: the weather where the app
 * opens (see [BootLook]) over the place's name, or the logo when that isn't known. It's laid
 * out exactly as the page's loading screen (.loading-cycle in 18-nowcast-loading.css), and its
 * icon moves as the page's does (see [BootMotion]), so when it fades the same icon is already
 * there underneath.
 */
@SuppressLint("ViewConstructor")
internal class BootOverlay(
    context: Context,
    private var look: BootLook,
    icon: Bitmap?,
    motion: BootMotion?,
    private var art: List<BootArt.Drawn?>?,
) : FrameLayout(context) {

    companion object {
        /** How long the app's icon takes to become the weather's (see [takeOver]). */
        const val TAKE_OVER_MS = 420L

        private const val FADE_MS = 220L
        /** Quicker: the page's icon sets off when it's over. */
        private const val LIFT_MS = 160L

        private const val ICON_DP = 136f
        /** The saved icons have this much room around them (ART_PAD_DP in bootWeather.js). */
        private const val ICON_PAD_DP = 12f
        private const val GAP_DP = 22f
        private const val TEXT_DP = 84f
        private const val TEXT_SIDE_DP = 32f
        private const val TEXT_SIZE_DP = 24f
        private const val LINE_HEIGHT = 1.2f

        /** The studio's name at the bottom, as .loading-cycle-studio on the page. */
        private const val STUDIO = "Alek Studios\u2122"
        private const val STUDIO_SIZE_DP = 12f
        private const val STUDIO_LINE_HEIGHT = 1.35f
        private const val STUDIO_BOTTOM_DP = 56f
        private const val STUDIO_ALPHA = 0.7f

        /** The name's shadow over a sky: CSS 0 1px 14px, as a Paint radius (sigma 7). */
        private const val SHADOW_RADIUS_DP = 11.3f

        private val BG_LIGHT = Color.rgb(0xF0, 0xF2, 0xF5)
        private val BG_DARK = Color.BLACK
        private val TEXT_LIGHT = Color.rgb(0x1A, 0x1A, 0x2E)
        private val TEXT_DARK = Color.rgb(0xE6, 0xED, 0xF3)

        /** The size Android's splash shows an app's icon at. */
        const val SPLASH_ICON_DP = 160f
        private const val NAME_RISE_DP = 10f

        private val EASE = PathInterpolator(0.4f, 0f, 0.2f, 1f)
        private val GLIDE = PathInterpolator(0.3f, 0f, 0.1f, 1f)
    }

    private val density = resources.displayMetrics.density
    /** When the icon's motion began; the page joins in from here. */
    private val startedAt = SystemClock.uptimeMillis()
    private var scene = Scene(context, look, icon, motion)
    @Volatile private var moving = motion != null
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

    /** How long the icon has been moving, in ms; -1 when it's still. Any thread. */
    fun clock(): Double = if (moving) (SystemClock.uptimeMillis() - startedAt).toDouble() else -1.0

    /**
     * The app's icon, in the middle of Android's [splash], becomes the weather's: the two move
     * as one to where the weather's belongs, one fading into the other, and the name follows.
     */
    fun takeOver(splash: View, appIcon: View, onDone: () -> Unit) {
        val scene = scene
        val from = IntArray(2).also(appIcon::getLocationInWindow)
        val here = IntArray(2).also(::getLocationInWindow)
        val dx = from[0] - here[0] + appIcon.width / 2f - scene.iconX
        val dy = from[1] - here[1] + appIcon.height / 2f - scene.iconY
        val shrink = px(ICON_DP) / min(appIcon.width.toFloat(), px(SPLASH_ICON_DP))
        val backdrop = splash.background?.mutate()

        fun part(p: Float, start: Float, end: Float) = EASE.getInterpolation(((p - start) / (end - start)).coerceIn(0f, 1f))
        fun show(p: Float) {
            val way = GLIDE.getInterpolation(p)
            appIcon.translationX = -dx * way
            appIcon.translationY = -dy * way
            appIcon.scaleX = 1f + (shrink - 1f) * way
            appIcon.scaleY = appIcon.scaleX
            appIcon.alpha = 1f - part(p, 0.05f, 0.5f)
            val clear = 1f - part(p, 0f, 0.4f)
            if (backdrop != null) backdrop.alpha = (clear * 255f).roundToInt() else splash.alpha = clear

            scene.icon.translationX = dx * (1f - way)
            scene.icon.translationY = dy * (1f - way)
            scene.icon.scaleX = appIcon.scaleX / shrink
            scene.icon.scaleY = scene.icon.scaleX
            scene.icon.alpha = part(p, 0.15f, 0.6f)
            val named = part(p, 0.45f, 1f)
            scene.name.alpha = named
            scene.name.translationY = px(NAME_RISE_DP) * (1f - named)
        }
        show(0f)
        ValueAnimator.ofFloat(0f, 1f).apply {
            duration = TAKE_OVER_MS
            interpolator = LinearInterpolator()
            addUpdateListener { show(it.animatedValue as Float) }
            addListener(object : AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: Animator) {
                    show(1f)
                    onDone()
                }
            })
            start()
        }
    }

    /** The page's word on what to show. Usually what's already up; otherwise it crossfades. */
    fun setLook(next: BootLook) {
        val same = next.name == look.name && next.iconId == look.iconId && next.sky == look.sky &&
            next.dark(context) == look.dark(context)
        if (lifting || same) return
        look = next
        Thread({
            val icon = next.icon(context)
            val motion = if (ValueAnimator.areAnimatorsEnabled()) BootMotion.load(context, next) else null
            val logo = if (icon != null) null else art ?: try {
                BootArt.renderCached(context, density)
            } catch (e: Exception) {
                null
            } catch (e: OutOfMemoryError) {
                null
            }
            post { if (!lifting && look === next) crossfade(Scene(context, next, icon, motion), logo, motion != null) }
        }, "BootLook").start()
    }

    private fun crossfade(next: Scene, logo: List<BootArt.Drawn?>?, moves: Boolean) {
        if (logo != null) art = logo
        val old = scene
        scene = next
        moving = moves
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
        animate().alpha(0f).setDuration(LIFT_MS).setInterpolator(EASE).withLayer().withEndAction(onGone)
    }

    private fun px(dp: Float) = dp * density

    /** One picture: the sky or the theme's background, the icon or the logo, the name. */
    private inner class Scene(
        context: Context,
        look: BootLook,
        private val picture: Bitmap?,
        private val motion: BootMotion?,
    ) : FrameLayout(context) {
        private val dark = look.dark(context)
        private val base = if (dark) BG_DARK else BG_LIGHT
        private val stops = look.skyStops()
        private val title = look.name

        /** Where the icon's middle is, once laid out. */
        var iconX = 0f
            private set
        var iconY = 0f
            private set

        /** Each the size of the screen, so all of it is measured from the same corner. */
        val icon = Part(::drawIcon)
        val name = Part(::drawName)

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
        private val studioPaint = TextPaint(textPaint).apply {
            textSize = px(STUDIO_SIZE_DP) * resources.configuration.fontScale
            letterSpacing = 0f
            textAlign = Paint.Align.CENTER
            alpha = (STUDIO_ALPHA * 255f).roundToInt()
        }
        private val lineGap = textPaint.fontMetrics.let { textPaint.textSize * LINE_HEIGHT - (it.descent - it.ascent) }

        init {
            setWillNotDraw(false)
            for (part in listOf(icon, name)) addView(part, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        }

        override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
            if (w == 0 || h == 0) return
            stops?.let { (colors, offsets) ->
                skyPaint.shader = LinearGradient(0f, 0f, 0f, h.toFloat(), colors, offsets, Shader.TileMode.CLAMP)
            }
            val width = max(1, (w - 2f * px(TEXT_SIDE_DP)).roundToInt())
            text = StaticLayout.Builder.obtain(title, 0, title.length, textPaint, width)
                .setAlignment(Layout.Alignment.ALIGN_CENTER)
                .setBreakStrategy(Layout.BREAK_STRATEGY_BALANCED)
                .setLineSpacing(lineGap, 1f)
                .setIncludePad(false)
                .build()
                .also { placeIcon(w, h, it) }
        }

        private fun placeIcon(w: Int, h: Int, layout: StaticLayout) {
            val textHeight = max(px(TEXT_DP), layout.lineCount * textPaint.textSize * LINE_HEIGHT)
            iconX = w / 2f
            iconY = (h - px(ICON_DP) - px(GAP_DP) - textHeight) / 2f + px(ICON_DP) / 2f
            val reach = px(ICON_DP) / 2f + px(ICON_PAD_DP)
            box.set(iconX - reach, iconY - reach, iconX + reach, iconY + reach)
            icon.pivotX = iconX
            icon.pivotY = iconY
        }

        override fun onDraw(canvas: Canvas) {
            canvas.drawColor(base)
            if (skyPaint.shader != null) canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), skyPaint)
        }

        private fun drawIcon(canvas: Canvas) {
            if (motion != null) {
                motion.draw(canvas, box, (SystemClock.uptimeMillis() - startedAt).toDouble())
                icon.postInvalidateOnAnimation()
            } else if (picture != null) {
                canvas.drawBitmap(picture, null, box, bitmapPaint)
            } else {
                drawLogo(canvas, iconX - px(ICON_DP) / 2f, iconY - px(ICON_DP) / 2f)
            }
        }

        private fun drawName(canvas: Canvas) {
            val layout = text ?: return
            canvas.save()
            canvas.translate(px(TEXT_SIDE_DP), iconY + px(ICON_DP) / 2f + px(GAP_DP) + lineGap / 2f)
            layout.draw(canvas)
            canvas.restore()
            val font = studioPaint.fontMetrics
            val gap = studioPaint.textSize * STUDIO_LINE_HEIGHT - (font.descent - font.ascent)
            canvas.drawText(STUDIO, width / 2f, height - px(STUDIO_BOTTOM_DP) - gap / 2f - font.descent, studioPaint)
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

    private inner class Part(private val paint: (Canvas) -> Unit) : View(context) {
        override fun onDraw(canvas: Canvas) = paint(canvas)
    }
}
