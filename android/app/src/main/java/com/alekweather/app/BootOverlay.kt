package com.alekweather.app

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.PorterDuff
import android.graphics.Shader
import android.graphics.Typeface
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.Process
import android.provider.Settings
import android.view.Choreographer
import android.view.Gravity
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.View
import android.view.animation.PathInterpolator
import android.widget.FrameLayout
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.roundToInt

@SuppressLint("ViewConstructor")
internal class BootOverlay(
    context: Context,
    look: BootLook,
    @Volatile private var dark: Boolean,
    art: List<BootArt.Drawn?>,
) : FrameLayout(context), SurfaceHolder.Callback {

    private companion object {
        // A clean launch screen: the logo and the name, still, from the first frame
        // (index.html's #boot). The sky fades in when its look arrives; the exit is quick,
        // as it's the last thing between a tap and the app.
        const val SKY_FADE_MS = 400L
        const val FADE_MS = 200f
        const val SWELL = 0.04f

        const val NAME = "Alek Weather"

        /** The name's shadow over a sky: CSS 0 1px 10px, as a Paint radius (sigma 5). */
        const val SHADOW_RADIUS_DP = 7.8f

        val BG_LIGHT = Color.rgb(0xF0, 0xF2, 0xF5)
        val BG_DARK = Color.BLACK
        val TEXT_LIGHT = Color.rgb(0x1A, 0x1A, 0x2E)
        val TEXT_DARK = Color.rgb(0xE6, 0xED, 0xF3)

        val SKY_EASE = PathInterpolator(0.25f, 0.1f, 0.25f, 1f)
        val LIFT = PathInterpolator(0.4f, 0f, 0.2f, 1f)
    }

    private val density = resources.displayMetrics.density

    /** The system animation scale; 0 is animations off, which a page sees as prefers-reduced-motion. */
    private val animScale = Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)

    /** Reduced motion, as on the page: the exit is a plain fade, without the swell. */
    private val still = animScale == 0f

    private val stagePx = px(BootArt.STAGE_DP)
    private val layerLeft = FloatArray(BootArt.LAYERS.size) { px(BootArt.LAYERS[it].left) }
    private val layerTop = FloatArray(BootArt.LAYERS.size) { px(BootArt.LAYERS[it].top) }

    /** Room around the stage for the exit's swell. */
    private val marginPx = px(24f)
    private val gapPx = px(22f)
    private val shadowPadPx = px(12f)

    private val namePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        textSize = 24f * density
        typeface = nameTypeface()
        letterSpacing = -0.01f
    }
    private val nameAscent = -namePaint.fontMetrics.ascent
    private val nameHeight = namePaint.fontMetrics.let { it.descent - it.ascent }
    private val nameWidth = namePaint.measureText(NAME)

    private val surfaceWidth = ceil(max(stagePx, nameWidth + 2f * shadowPadPx) + 2f * marginPx).toInt()
    private val surfaceHeight = ceil(marginPx + stagePx + gapPx + nameHeight + marginPx).toInt()

    private val sky = SkyView(context)
    private val surface = SurfaceView(context)

    // Shared with the drawing thread.
    private val lock = Any()
    private var holder: SurfaceHolder? = null // guarded by lock
    @Volatile private var art: List<BootArt.Drawn?> = art
    @Volatile private var nameColor = 0
    @Volatile private var nameShadow = false
    @Volatile private var nameVersion = 0
    @Volatile private var liftRequested = false
    @Volatile private var released = false

    private val thread = HandlerThread("BootOverlay", Process.THREAD_PRIORITY_DISPLAY).apply { start() }
    private val drawHandler = Handler(thread.looper)
    private val drawer = Drawer()

    private var skyShown = false
    private var skyFade: ValueAnimator? = null
    private var lifting = false

    init {
        // Takes the touches meant for the app until it lifts, as #boot does.
        isClickable = true
        contentDescription = "Loading Alek Weather"
        addView(sky, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        surface.setZOrderOnTop(true)
        surface.holder.setFormat(PixelFormat.TRANSLUCENT)
        surface.holder.addCallback(this)
        addView(surface, LayoutParams(surfaceWidth, surfaceHeight, Gravity.CENTER))
        show(look, first = true)
    }

    /** A newer look from the page (see [BootLook]). */
    fun setLook(look: BootLook) = show(look, first = false)

    /** Fades the screen out, as #boot's exit did; [onGone] runs once it has. */
    fun lift(onGone: () -> Unit) {
        if (lifting) return
        lifting = true
        isClickable = false
        liftRequested = true
        skyFade?.cancel()
        sky.animate()
            .alpha(0f)
            .setDuration(FADE_MS.toLong())
            .setInterpolator(LIFT)
            .withEndAction {
                release()
                onGone()
            }
    }

    override fun onDetachedFromWindow() {
        super.onDetachedFromWindow()
        release()
    }

    override fun surfaceCreated(holder: SurfaceHolder) {
        synchronized(lock) { this.holder = holder }
        drawHandler.post { drawer.wake() }
    }

    override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) = Unit

    override fun surfaceDestroyed(holder: SurfaceHolder) {
        synchronized(lock) { this.holder = null }
    }

    private fun show(look: BootLook, first: Boolean) {
        val dark = look.dark(context)
        if (dark != this.dark) {
            this.dark = dark
            // The clouds dim in dark mode: redrawn off this thread, swapped in when ready.
            Thread({
                val drawn = try {
                    BootArt.renderCached(context, density, dark)
                } catch (e: Exception) {
                    null
                } catch (e: OutOfMemoryError) {
                    null
                }
                if (drawn != null && this.dark == dark && !released) art = drawn
            }, "BootArt").start()
        }
        sky.base = if (dark) BG_DARK else BG_LIGHT
        val stops = look.skyStops()
        if (stops != null) {
            sky.setStops(stops.first, stops.second)
            if (!skyShown) fadeSky(1f, first)
        } else if (skyShown) {
            fadeSky(0f, first)
        }
        skyShown = stops != null
        // White over a sky, with a shadow, as the page's name is.
        nameColor = when {
            stops != null -> Color.WHITE
            dark -> TEXT_DARK
            else -> TEXT_LIGHT
        }
        nameShadow = stops != null
        nameVersion++
    }

    private fun fadeSky(to: Float, now: Boolean) {
        skyFade?.cancel()
        if (now) {
            sky.skyAlpha = to
            return
        }
        skyFade = ValueAnimator.ofFloat(sky.skyAlpha, to).apply {
            duration = SKY_FADE_MS
            interpolator = SKY_EASE
            addUpdateListener { sky.skyAlpha = it.animatedValue as Float }
            start()
        }
    }

    private fun release() {
        if (released) return
        released = true
        thread.quitSafely()
    }

    private fun px(dp: Float) = BootArt.px(dp, density).toFloat()

    private fun nameTypeface(): Typeface {
        val family = Typeface.create("google-sans", Typeface.NORMAL)
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            Typeface.create(family, 500, false)
        } else {
            Typeface.create("sans-serif-medium", Typeface.NORMAL)
        }
    }

    private fun alpha(f: Float) = (f * 255f).roundToInt().coerceIn(0, 255)

    /** Draws the logo and the name on the overlay's own thread: each frame, so a new look or art shows at once. */
    private inner class Drawer : Choreographer.FrameCallback {
        private var choreographer: Choreographer? = null
        private var looping = false
        private var liftAt = 0L
        private val bitmapPaint = Paint(Paint.FILTER_BITMAP_FLAG)
        private var nameCache: Bitmap? = null
        private var nameDrawn = -1

        fun wake() {
            if (released || looping) return
            val c = choreographer ?: Choreographer.getInstance().also { choreographer = it }
            looping = true
            c.postFrameCallback(this)
        }

        override fun doFrame(frameTimeNanos: Long) {
            looping = false
            if (released) return

            var fade = 1f
            var swell = 1f
            if (liftRequested) {
                if (liftAt == 0L) liftAt = frameTimeNanos
                val span = FADE_MS * animScale
                val x = if (span <= 0f) 1f else ((frameTimeNanos - liftAt) / 1_000_000f / span).coerceIn(0f, 1f)
                val p = LIFT.getInterpolation(x)
                fade = 1f - p
                // The stage swells a touch as it goes.
                if (!still) swell = 1f + SWELL * p
            }

            val drew = synchronized(lock) {
                val h = holder ?: return@synchronized false
                val canvas = try {
                    h.lockCanvas()
                } catch (e: RuntimeException) {
                    null
                } ?: return@synchronized false
                try {
                    draw(canvas, fade, swell)
                } finally {
                    try {
                        h.unlockCanvasAndPost(canvas)
                    } catch (e: RuntimeException) {
                        // The surface went with the frame; surfaceCreated wakes this again.
                    }
                }
                true
            }

            // Goes on while there is a surface and something left to show.
            if (drew && fade > 0f) {
                looping = true
                choreographer?.postFrameCallback(this)
            }
        }

        private fun draw(canvas: Canvas, fade: Float, swell: Float) {
            canvas.drawColor(Color.TRANSPARENT, PorterDuff.Mode.CLEAR)
            if (fade <= 0f) return
            val width = canvas.width.toFloat()
            val faded = fade < 1f
            if (faded) canvas.saveLayerAlpha(0f, 0f, width, canvas.height.toFloat(), alpha(fade))
            val stageLeft = (width - stagePx) / 2f
            val stageTop = marginPx
            canvas.save()
            if (swell != 1f) canvas.scale(swell, swell, stageLeft + stagePx / 2f, stageTop + stagePx / 2f)
            drawLogo(canvas, stageLeft, stageTop)
            canvas.restore()
            drawName(canvas, width)
            if (faded) canvas.restore()
        }

        // The logo slide (BootArt's slide 0) fills the stage, each layer at rest.
        private fun drawLogo(canvas: Canvas, stageLeft: Float, stageTop: Float) {
            val drawn = art
            bitmapPaint.alpha = 255
            for (i in BootArt.LAYERS.indices) {
                if (BootArt.LAYERS[i].slide != 0) continue
                val d = drawn[i] ?: continue
                canvas.save()
                canvas.translate(stageLeft + layerLeft[i], stageTop + layerTop[i])
                canvas.drawBitmap(d.bitmap, d.left, d.top, bitmapPaint)
                canvas.restore()
            }
        }

        private fun drawName(canvas: Canvas, width: Float) {
            val bitmap = nameBitmap()
            bitmapPaint.alpha = 255
            canvas.drawBitmap(bitmap, (width - bitmap.width) / 2f, marginPx + stagePx + gapPx - shadowPadPx, bitmapPaint)
        }

        // The name, set once per look rather than every frame.
        private fun nameBitmap(): Bitmap {
            val version = nameVersion
            nameCache?.let { if (nameDrawn == version) return it }
            val paint = Paint(namePaint).apply {
                color = nameColor
                if (nameShadow) setShadowLayer(SHADOW_RADIUS_DP * density, 0f, density, BootArt.rgb(0x000000, 0.28f))
            }
            val bitmap = Bitmap.createBitmap(
                ceil(nameWidth + 2f * shadowPadPx).toInt(),
                ceil(nameHeight + 2f * shadowPadPx).toInt(),
                Bitmap.Config.ARGB_8888,
            )
            Canvas(bitmap).drawText(NAME, shadowPadPx, shadowPadPx + nameAscent, paint)
            nameCache = bitmap
            nameDrawn = version
            return bitmap
        }
    }

    /** The background: the theme's, with the forecast's sky over it (#boot and its ::before). */
    private class SkyView(context: Context) : View(context) {
        var base = 0
            set(value) {
                if (field == value) return
                field = value
                invalidate()
            }
        var skyAlpha = 0f
            set(value) {
                if (field == value) return
                field = value
                invalidate()
            }
        private var colors: IntArray? = null
        private var offsets: FloatArray? = null
        private val paint = Paint()

        fun setStops(colors: IntArray, offsets: FloatArray) {
            if (this.colors contentEquals colors && this.offsets contentEquals offsets) return
            this.colors = colors
            this.offsets = offsets
            shade()
            invalidate()
        }

        override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) = shade()

        private fun shade() {
            val c = colors ?: return
            if (height == 0) return
            paint.shader = LinearGradient(0f, 0f, 0f, height.toFloat(), c, offsets, Shader.TileMode.CLAMP)
        }

        override fun onDraw(canvas: Canvas) {
            canvas.drawColor(base)
            if (colors == null || skyAlpha <= 0f) return
            paint.alpha = (skyAlpha * 255f).roundToInt().coerceIn(0, 255)
            canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), paint)
        }
    }
}

internal class BootLook(val theme: String, val sky: String) {
    /** "on" is dark, "off" light; anything else follows the system. */
    fun dark(context: Context): Boolean = when (theme) {
        "on" -> true
        "off" -> false
        else -> (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
            Configuration.UI_MODE_NIGHT_YES
    }

    /** The sky's colour stops, top to bottom, from its computed CSS gradient; null for none. */
    fun skyStops(): Pair<IntArray, FloatArray>? {
        if (!sky.contains("gradient(")) return null
        val colors = ArrayList<Int>()
        val offsets = ArrayList<Float>()
        for (m in STOP.findAll(sky)) {
            val (r, g, b, a, at) = m.destructured
            val alpha = a.toFloatOrNull() ?: 1f
            colors += Color.argb(
                (alpha * 255f).roundToInt().coerceIn(0, 255),
                r.toInt().coerceIn(0, 255),
                g.toInt().coerceIn(0, 255),
                b.toInt().coerceIn(0, 255),
            )
            offsets += at.toFloat() / 100f
        }
        if (colors.size < 2) return null
        for (i in 1 until offsets.size) if (offsets[i] < offsets[i - 1]) return null
        return colors.toIntArray() to offsets.toFloatArray()
    }

    fun save(context: Context) {
        prefs(context).edit().putString(THEME, theme).putString(SKY, sky).apply()
    }

    companion object {
        private const val PREFS = "alek-boot"
        private const val THEME = "theme"
        private const val SKY = "sky"

        // A stop as Chromium serialises a computed gradient: rgb(21, 101, 192) 40%
        private val STOP = Regex("""rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)\s*([\d.]+)%""")

        fun load(context: Context): BootLook {
            val p = prefs(context)
            return BootLook(p.getString(THEME, null) ?: "", p.getString(SKY, null) ?: "")
        }

        private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    }
}
