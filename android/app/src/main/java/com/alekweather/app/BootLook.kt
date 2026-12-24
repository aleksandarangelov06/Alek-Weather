package com.alekweather.app

import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.util.Base64
import java.io.File
import kotlin.math.roundToInt
import org.json.JSONException
import org.json.JSONObject

/**
 * What the launch screen shows: the page's theme setting, and its plan of the coming hours'
 * weather at the place the app opens to (src/utils/bootWeather.js).
 */
internal class BootLook(private val theme: String, private val plan: String) {
    private val parsed: JSONObject? = try {
        if (plan.isEmpty()) null else JSONObject(plan)
    } catch (e: JSONException) {
        null
    }

    /** The hour this launch falls in; null once the plan has run out. Same rule as boot-sky.js. */
    private val slot: JSONObject? = run {
        val now = System.currentTimeMillis()
        val slots = parsed?.optJSONArray("slots")
        if (slots == null || now >= parsed!!.optLong("until")) return@run null
        (0 until slots.length()).mapNotNull { slots.optJSONObject(it) }.lastOrNull { it.optLong("from") <= now }
    }

    val name: String = parsed?.optString("name").orEmpty().ifEmpty { "Alek Weather" }
    val iconId: String? = slot?.optString("icon")?.takeIf { ICON_ID.matches(it) }
    val sky: String = slot?.let { if (it.isNull("sky")) "" else it.optString("sky") }.orEmpty()

    /** "on" is dark, "off" light; anything else follows the system. */
    fun dark(context: Context): Boolean = when (theme) {
        "on" -> true
        "off" -> false
        else -> (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
            Configuration.UI_MODE_NIGHT_YES
    }

    /** The hour's icon as the page drew it; null when there is none, and the logo stands in. */
    fun icon(context: Context): Bitmap? {
        val id = iconId ?: return null
        return try {
            BitmapFactory.decodeFile(iconFile(context, id).path)
        } catch (e: OutOfMemoryError) {
            null
        }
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
        prefs(context).edit().putString(THEME, theme).putString(PLAN, plan).remove("sky").apply()
    }

    companion object {
        private const val PREFS = "alek-boot"
        private const val THEME = "theme"
        private const val PLAN = "plan"
        private const val ICON_DIR = "boot-icons"

        private val ICON_ID = Regex("[A-Za-z]+")

        // A stop as Chromium serialises a computed gradient: rgb(21, 101, 192) 40%
        private val STOP = Regex("""rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)\s*([\d.]+)%""")

        fun load(context: Context): BootLook {
            val p = prefs(context)
            return BootLook(p.getString(THEME, null) ?: "", p.getString(PLAN, null) ?: "")
        }

        fun saveIcon(context: Context, id: String, image: String) {
            if (!ICON_ID.matches(id)) return
            try {
                val file = iconFile(context, id)
                file.parentFile?.mkdirs()
                // Moved into place whole, so a launch never reads half an icon.
                val tmp = File(file.path + ".tmp")
                tmp.writeBytes(Base64.decode(image, Base64.DEFAULT))
                tmp.renameTo(file)
                // It moved like the picture this replaces; the page saves its motion again next.
                motionFile(context, id).delete()
            } catch (e: java.io.IOException) {
                // Not saved this time; the logo stands in.
            } catch (e: IllegalArgumentException) {
                // Not base64.
            }
        }

        fun saveMotion(context: Context, id: String, motion: String) {
            if (!ICON_ID.matches(id)) return
            try {
                val file = motionFile(context, id)
                file.parentFile?.mkdirs()
                val tmp = File(file.path + ".tmp")
                tmp.writeText(motion)
                tmp.renameTo(file)
            } catch (e: java.io.IOException) {
                // Not saved this time; the icon is shown still.
            }
        }

        fun motionFile(context: Context, id: String) = File(File(context.filesDir, ICON_DIR), "$id.json")

        private fun iconFile(context: Context, id: String) = File(File(context.filesDir, ICON_DIR), "$id.webp")

        private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    }
}
