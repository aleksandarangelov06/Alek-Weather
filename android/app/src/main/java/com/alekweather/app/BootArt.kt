package com.alekweather.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import androidx.core.graphics.PathParser
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.Callable
import java.util.concurrent.Future
import java.util.concurrent.FutureTask
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.roundToInt

internal object BootArt {
    const val STAGE_DP = 160f

    class Layer(
        /** The layer's box inside the stage, in dp. */
        val left: Float,
        val top: Float,
        val size: Float,
        val viewBox: RectF,
        /** A transform from the art's own units into the viewBox (the logo cloud's <g>). */
        val group: Matrix? = null,
        val ops: () -> List<Op>,
    )

    sealed class Op(val path: Path)

    class Fill(path: Path, val paint: Paint, val glowSigma: Float = 0f) : Op(path)

    /** An inner shadow along the path's edge, offset by [dy] (the logo cloud's filter). */
    class Inset(path: Path, val dy: Float, val sigma: Float, val color: Int) : Op(path)

    /** A layer drawn: its bitmap, and where that sits in the layer's box, in px. */
    class Drawn(val bitmap: Bitmap, val left: Float, val top: Float)

    private val LOGO_BOX = RectF(-160f, -160f, 160f, 160f)
    private val LOGO_CLOUD_BOX = RectF(0f, 0f, 512f, 512f)
    // The sun's box in the logo, as on the page (.boot-rays in index.html).
    private const val LOGO_SUN_LEFT = STAGE_DP * 0.0432f
    private const val LOGO_SUN_TOP = STAGE_DP * 0.0765f
    private const val LOGO_SUN_DP = STAGE_DP * 0.694f

    val LAYERS: List<Layer> = listOf(
        // The logo: rays, sun, cloud.
        Layer(LOGO_SUN_LEFT, LOGO_SUN_TOP, LOGO_SUN_DP, LOGO_BOX) {
            listOf(Fill(logoRays(), solid(0xFFAB00)))
        },
        Layer(LOGO_SUN_LEFT, LOGO_SUN_TOP, LOGO_SUN_DP, LOGO_BOX) {
            val disc = Path().apply { addCircle(0f, 0f, 90f, Path.Direction.CW) }
            // objectBoundingBox cx/cy 38%, r 62% of the disc's 180-unit box.
            val fill = radial(trs(-21.6f, -21.6f, 0f, 111.6f, 111.6f), s(0f, 0xFFF9C4), s(0.45f, 0xFFD600), s(1f, 0xF57C00))
            listOf(Fill(disc, fill, glowSigma = 10f))
        },
        Layer(0f, 0f, STAGE_DP, LOGO_CLOUD_BOX, group = trs(91.3f, 138.27f, 0f, 12.81f, 12.81f)) {
            val puff = path(BootPaths.LOGO_PUFF)
            val body = path(BootPaths.LOGO_BODY)
            listOf(
                Fill(puff, radial(rs(187.537f, 7.257f, 5.601f, 5.54446f), s(0.309f, 0xE8E8E9), s(1f, 0xD2D2D2))),
                Fill(puff, radial(rs(218.758f, 8.678f, 4.4f, 3.0099f, 2.75776f), s(0f, 0xCDCDCE), s(1f, 0xCDCDCE, 0f))),
                Fill(body, solid(0xD5D4DA)),
                Fill(body, linear(18.86f, 24.032f, 18.86f, 16.519f, s(0f, 0xDED7FA), s(1f, 0xDED7FA, 0f))),
                Inset(body, dy = -1f, sigma = 1f, color = rgb(0xD0C8F4)),
                Fill(body, radial(rs(136.5f, 10.583f, 11.787f, 11.1541f, 11.965f), s(0.179f, 0xFCFBFE), s(1f, 0xFCFBFE, 0f))),
                Fill(body, radial(rs(144.444f, 1.551f, 10.052f, 6.84295f, 7.17037f), s(0f, 0xFCFBFE), s(1f, 0xFCFBFE, 0f))),
                Fill(body, radial(rs(166.654f, 11.702f, 9.208f, 23.8577f, 18.7887f), s(0.815f, 0xCECCD7, 0f), s(1f, 0xCECCD7))),
                Fill(body, radial(rs(-46.79f, 32.892f, 6.486f, 6.46347f, 8.91976f), s(0f, 0xD0C9EE), s(1f, 0xD0C9EE, 0f))),
            )
        },
    )

    fun px(dp: Float, density: Float): Int = (dp * density).roundToInt()

    /** Every layer, drawn for this screen density; null where a layer has nothing to draw. */
    fun render(density: Float): List<Drawn?> {
        return LAYERS.map { draw(it, density) }
    }

    /** [renderCached] on a thread of its own, to overlap the WebView's start; null if memory ran out. */
    fun renderAsync(context: Context, density: Float): Future<List<Drawn?>?> {
        val app = context.applicationContext
        val task = FutureTask<List<Drawn?>?>(
            Callable {
                try {
                    renderCached(app, density)
                } catch (e: OutOfMemoryError) {
                    null
                }
            },
        )
        Thread(task, "BootArt").start()
        return task
    }

    // ---- Saved copies ----
    // Drawing the layers (their glows are software blurs) is the slow part of putting the
    // launch screen up. The result only changes with the art and the screen density,
    // so it's saved after the first draw and read back on later launches.

    private const val CACHE_DIR = "boot-art"
    private const val INDEX = "index.txt"

    /** [render], from the copy saved on an earlier launch when there is one. */
    fun renderCached(context: Context, density: Float): List<Drawn?> {
        val dir = cacheDir(context, density)
        try {
            load(dir)?.let { return it }
        } catch (e: Exception) {
            // A damaged copy: draw afresh, and it's saved over.
        }
        val drawn = render(density)
        // Saved off this thread, so the launch screen doesn't wait on it.
        Thread({
            try {
                save(context, dir, drawn)
            } catch (e: Exception) {
                // Not saved this time; the next launch draws again.
            }
        }, "BootArtSave").start()
        return drawn
    }

    /** One folder per art version (the app's install) and density. */
    private fun cacheDir(context: Context, density: Float): File {
        val installed = try {
            context.packageManager.getPackageInfo(context.packageName, 0).lastUpdateTime
        } catch (e: Exception) {
            0L
        }
        val key = "$installed-${(density * 100).roundToInt()}"
        return File(File(context.cacheDir, CACHE_DIR), key)
    }

    private fun load(dir: File): List<Drawn?>? {
        val index = File(dir, INDEX)
        if (!index.isFile) return null
        val lines = index.readLines()
        if (lines.firstOrNull() != "layers=${LAYERS.size}") return null
        val out = MutableList<Drawn?>(LAYERS.size) { null }
        val opts = BitmapFactory.Options().apply { inPreferredConfig = Bitmap.Config.ARGB_8888 }
        for (line in lines.drop(1)) {
            val (i, left, top) = line.split(' ').takeIf { it.size == 3 } ?: return null
            val n = i.toIntOrNull()?.takeIf { it in out.indices } ?: return null
            val bitmap = BitmapFactory.decodeFile(File(dir, "$n.png").path, opts) ?: return null
            out[n] = Drawn(bitmap, left.toFloat(), top.toFloat())
        }
        return out
    }

    private fun save(context: Context, dir: File, drawn: List<Drawn?>) {
        val root = File(context.cacheDir, CACHE_DIR)
        val tmp = File(root, "${dir.name}.tmp").apply { deleteRecursively(); mkdirs() }
        val index = StringBuilder("layers=${drawn.size}\n")
        drawn.forEachIndexed { i, d ->
            if (d == null) return@forEachIndexed
            FileOutputStream(File(tmp, "$i.png")).use { d.bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
            index.append("$i ${d.left} ${d.top}\n")
        }
        // The index last, so a half-written folder never loads.
        File(tmp, INDEX).writeText(index.toString())
        dir.deleteRecursively()
        tmp.renameTo(dir)
        // Copies from an earlier install go now.
        val installedPrefix = dir.name.substringBefore('-') + "-"
        root.listFiles()?.forEach { if (!it.name.startsWith(installedPrefix)) it.deleteRecursively() }
    }

    private fun draw(layer: Layer, density: Float): Drawn? {
        val ops = layer.ops()
        val box = px(layer.size, density).toFloat()
        val vb = layer.viewBox
        val toPx = Matrix().apply {
            setScale(box / vb.width(), box / vb.height())
            preTranslate(-vb.left, -vb.top)
            layer.group?.let { preConcat(it) }
        }

        val bounds = RectF()
        val r = RectF()
        for (op in ops) {
            op.path.computeBounds(r, true)
            if (op is Fill && op.glowSigma > 0f) r.inset(-3f * op.glowSigma, -3f * op.glowSigma)
            bounds.union(r)
        }
        toPx.mapRect(bounds)
        val left = floor(bounds.left) - 1f
        val top = floor(bounds.top) - 1f
        val width = (ceil(bounds.right) + 1f - left).toInt()
        val height = (ceil(bounds.bottom) + 1f - top).toInt()
        if (width <= 0 || height <= 0) return null

        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.translate(-left, -top)
        canvas.concat(toPx)
        for (op in ops) {
            when (op) {
                is Fill -> fill(canvas, op)
                is Inset -> inset(canvas, op)
            }
        }
        return Drawn(bitmap, left, top)
    }

    private fun fill(canvas: Canvas, op: Fill) {
        if (op.glowSigma > 0f) {
            val glow = Paint(op.paint).apply { maskFilter = BlurMaskFilter(blurRadius(op.glowSigma), BlurMaskFilter.Blur.NORMAL) }
            canvas.drawPath(op.path, glow)
        }
        canvas.drawPath(op.path, op.paint)
    }

    private fun inset(canvas: Canvas, shadow: Inset) {
        val area = RectF()
        shadow.path.computeBounds(area, true)
        val pad = 4f * shadow.sigma + abs(shadow.dy)
        area.inset(-pad, -pad)
        val shifted = Path(shadow.path).apply { offset(0f, shadow.dy) }
        val outside = Path().apply {
            addRect(area, Path.Direction.CW)
            this.op(shifted, Path.Op.DIFFERENCE)
        }
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = shadow.color
            maskFilter = BlurMaskFilter(blurRadius(shadow.sigma), BlurMaskFilter.Blur.NORMAL)
        }
        canvas.save()
        canvas.clipPath(shadow.path)
        canvas.drawPath(outside, paint)
        canvas.restore()
    }

    /** BlurMaskFilter takes a radius; Skia turns that into sigma as 0.57735 * radius + 0.5. */
    private fun blurRadius(sigma: Float) = ((sigma - 0.5f) / 0.57735f).coerceAtLeast(0.01f)

    private fun logoRays() = Path().apply {
        val bar = Path().apply { addRoundRect(RectF(-11f, -152f, 11f, -104f), 11f, 11f, Path.Direction.CW) }
        for (k in 0 until 8) addPath(bar, Matrix().apply { setRotate(45f * k) })
    }

    private fun path(d: String): Path = PathParser.createPathFromPathData(d)

    fun rgb(hex: Int, alpha: Float = 1f): Int = ((alpha * 255f).roundToInt() shl 24) or (hex and 0xFFFFFF)

    private class Stop(val offset: Float, val color: Int)

    private fun s(offset: Float, hex: Int, alpha: Float = 1f) = Stop(offset, rgb(hex, alpha))

    private fun fillPaint() = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }

    private fun solid(hex: Int) = fillPaint().apply { color = rgb(hex) }

    private fun linear(x1: Float, y1: Float, x2: Float, y2: Float, vararg stops: Stop) = fillPaint().apply {
        shader = LinearGradient(
            x1, y1, x2, y2,
            IntArray(stops.size) { stops[it].color },
            FloatArray(stops.size) { stops[it].offset },
            Shader.TileMode.CLAMP,
        )
    }

    /** A unit-circle radial gradient placed by [matrix] (the SVG's gradientTransform). */
    private fun radial(matrix: Matrix, vararg stops: Stop) = fillPaint().apply {
        shader = RadialGradient(
            0f, 0f, 1f,
            IntArray(stops.size) { stops[it].color },
            FloatArray(stops.size) { stops[it].offset },
            Shader.TileMode.CLAMP,
        ).apply { setLocalMatrix(matrix) }
    }

    /** SVG `translate(tx ty) rotate(deg) scale(sx sy)`. */
    private fun trs(tx: Float, ty: Float, deg: Float, sx: Float, sy: Float) = Matrix().apply {
        setTranslate(tx, ty)
        preRotate(deg)
        preScale(sx, sy)
    }

    /** SVG `rotate(deg cx cy) scale(sx sy)`. */
    private fun rs(deg: Float, cx: Float, cy: Float, sx: Float, sy: Float = sx) = Matrix().apply {
        setRotate(deg, cx, cy)
        preScale(sx, sy)
    }
}
