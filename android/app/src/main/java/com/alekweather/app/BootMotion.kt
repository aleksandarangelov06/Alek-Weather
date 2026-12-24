package com.alekweather.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.util.Base64
import java.io.IOException
import kotlin.math.min
import kotlin.math.roundToInt
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/**
 * The launch icon in the pieces that move on their own, and how each moves, as the page saved
 * them (src/utils/bootMotion.js). It plays the page's own animations, so the page's icon can
 * take over in step.
 */
internal class BootMotion private constructor(
    private val view: RectF,
    private val tracks: List<Track>,
    private val layers: List<Layer>,
) {
    /** One loop of an animation: evenly spaced samples of its transform and opacity. */
    private class Track(
        val delay: Float,
        val period: Float,
        val transform: FloatArray?,
        val opacity: FloatArray?,
        val to: Matrix,
        val from: Matrix,
    ) {
        /** This frame's movement, in the icon's units, and opacity. */
        val move = Matrix()
        var alpha = 1f
        private val step = Matrix()
        private val six = FloatArray(6)
        private val nine = FloatArray(9)

        fun seek(ms: Double) {
            val into = (ms - delay).mod(period.toDouble()) / period
            if (opacity != null) {
                val at = into * (opacity.size - 1)
                val i = min(at.toInt(), opacity.size - 2)
                alpha = mix(opacity[i], opacity[i + 1], (at - i).toFloat())
            }
            if (transform != null) {
                val at = into * (transform.size / 6 - 1)
                val i = min(at.toInt(), transform.size / 6 - 2)
                for (n in 0 until 6) six[n] = mix(transform[i * 6 + n], transform[i * 6 + 6 + n], (at - i).toFloat())
                step.set(six, nine)
                move.set(to)
                move.preConcat(step)
                move.preConcat(from)
            }
        }

        private fun mix(a: Float, b: Float, t: Float) = a + (b - a) * t
    }

    private class Layer(val motions: IntArray, val at: RectF, val image: Bitmap)

    private val paint = Paint(Paint.FILTER_BITMAP_FLAG)

    /** Draws the icon as it is [ms] into its motion, filling [box]. */
    fun draw(canvas: Canvas, box: RectF, ms: Double) {
        for (track in tracks) track.seek(ms)
        canvas.save()
        canvas.translate(box.left, box.top)
        canvas.scale(box.width() / view.width(), box.height() / view.height())
        canvas.translate(-view.left, -view.top)
        for (layer in layers) {
            var alpha = 1f
            for (i in layer.motions) alpha *= tracks[i].alpha
            paint.alpha = (alpha * 255f).roundToInt().coerceIn(0, 255)
            if (paint.alpha == 0) continue
            canvas.save()
            for (i in layer.motions) if (tracks[i].transform != null) canvas.concat(tracks[i].move)
            canvas.drawBitmap(layer.image, null, layer.at, paint)
            canvas.restore()
        }
        canvas.restore()
    }

    companion object {
        /** Null when this icon has none saved, or it can't be read: it's then shown still. */
        fun load(context: Context, look: BootLook): BootMotion? {
            val file = look.iconId?.let { BootLook.motionFile(context, it) } ?: return null
            return try {
                if (file.exists()) parse(JSONObject(file.readText())) else null
            } catch (e: IOException) {
                null
            } catch (e: JSONException) {
                null
            } catch (e: IllegalArgumentException) {
                null
            } catch (e: OutOfMemoryError) {
                null
            }
        }

        private fun parse(json: JSONObject): BootMotion? {
            val v = floats(json.getJSONArray("view"))
            val tracks = objects(json.getJSONArray("motions")).map { t ->
                Track(
                    delay = t.getDouble("delay").toFloat(),
                    period = t.getDouble("period").toFloat(),
                    transform = t.optJSONArray("transform")?.let(::floats),
                    opacity = t.optJSONArray("opacity")?.let(::floats),
                    to = matrix(t.getJSONArray("to")),
                    from = matrix(t.getJSONArray("from")),
                )
            }
            val layers = objects(json.getJSONArray("layers")).map { l ->
                val bytes = Base64.decode(l.getString("image"), Base64.DEFAULT)
                val image = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return null
                val at = floats(l.getJSONArray("at"))
                val motions = floats(l.getJSONArray("motions")).map { it.toInt() }.toIntArray()
                Layer(motions, RectF(at[0], at[1], at[0] + at[2], at[1] + at[3]), image)
            }
            val sound = v.size == 4 && v[2] > 0f && v[3] > 0f && layers.isNotEmpty() &&
                layers.all { l -> l.motions.all { it in tracks.indices } } &&
                tracks.all { t ->
                    t.period > 0f && (t.opacity == null || t.opacity.size >= 2) &&
                        (t.transform == null || (t.transform.size >= 12 && t.transform.size % 6 == 0))
                }
            return if (sound) BootMotion(RectF(v[0], v[1], v[0] + v[2], v[1] + v[3]), tracks, layers) else null
        }

        private fun objects(a: JSONArray) = (0 until a.length()).map { a.getJSONObject(it) }

        private fun floats(a: JSONArray) = FloatArray(a.length()) { a.getDouble(it).toFloat() }

        private fun matrix(a: JSONArray) = Matrix().apply {
            val six = floats(a)
            if (six.size != 6) throw JSONException("not a matrix")
            set(six, FloatArray(9))
        }

        /** Sets this from CSS's matrix(a, b, c, d, e, f). */
        private fun Matrix.set(six: FloatArray, nine: FloatArray) {
            nine[0] = six[0]; nine[1] = six[2]; nine[2] = six[4]
            nine[3] = six[1]; nine[4] = six[3]; nine[5] = six[5]
            nine[6] = 0f; nine[7] = 0f; nine[8] = 1f
            setValues(nine)
        }
    }
}
