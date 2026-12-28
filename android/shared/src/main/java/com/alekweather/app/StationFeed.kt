package com.alekweather.app

import java.time.Instant
import java.time.OffsetDateTime
import org.json.JSONArray
import org.json.JSONObject

/**
 * The same airport reports from Iowa State's feed: the NWS's can run an hour behind.
 * A port of freshReports.js.
 */
object StationFeed {
    private const val URL = "https://mesonet.agron.iastate.edu/api/1/currents.json"
    private const val METERS_PER_MILE = 1609.344
    private const val METERS_PER_FOOT = 0.3048

    private val WEATHER = listOf(
        "TS" to "thunderstorms", "GR" to "hail", "FZRA" to "freezing_rain", "FZDZ" to "freezing_drizzle",
        "SN|SG" to "snow", "RA" to "rain", "DZ" to "drizzle", "FG|BR" to "fog",
        "FU" to "smoke", "HZ" to "haze", "DU|SA|DS" to "dust",
    ).map { (code, name) -> Regex(code) to name }
    /** Left to the NWS's wording. */
    private val UNSURE = Regex("PL|GS|UP|IC")
    private val NEARBY = Regex("^[+-]?VC")

    /** The feed drops the K from the ids of the lower 48. */
    private fun feedId(id: String) = if (Regex("K[A-Z0-9]{3}").matches(id)) id.drop(1) else id

    /** Each station's latest report, in the NWS's shape. Empty when the feed doesn't answer. */
    fun latest(ids: List<String>, get: (String) -> String): Map<String, JSONObject> {
        if (ids.isEmpty()) return emptyMap()
        return try {
            val rows = JSONObject(get("$URL?${ids.joinToString("&") { "station=${feedId(it)}" }}")).optJSONArray("data")
            val out = HashMap<String, JSONObject>()
            for (i in 0 until (rows?.length() ?: 0)) {
                val r = rows?.optJSONObject(i) ?: continue
                val id = ids.firstOrNull { feedId(it) == r.optString("station") } ?: continue
                if (r.optString("network").endsWith("ASOS")) asNws(r)?.let { out[id] = it }
            }
            out
        } catch (e: Exception) {
            emptyMap()
        }
    }

    private fun asNws(r: JSONObject): JSONObject? {
        val words = weatherIn(r.text("wxcodes")) ?: return null
        val at = r.text("utc_valid").ifEmpty { return null }
        fun number(key: String) = r.optDouble(key).takeIf { it.isFinite() }
        fun value(v: Double?) = JSONObject().put("value", v ?: JSONObject.NULL)
        val toC = { f: Double -> (f - 32) * 5 / 9 }
        val layers = JSONArray()
        for (n in 1..4) {
            val amount = r.text("skyc$n").trim().ifEmpty { null } ?: continue
            layers.put(JSONObject().put("amount", amount).put("base", value(number("skyl$n")?.times(METERS_PER_FOOT))))
        }
        val present = JSONArray()
        for ((weather, intensity) in words) present.put(JSONObject().put("weather", weather).put("intensity", intensity ?: JSONObject.NULL))
        return JSONObject()
            .put("timestamp", at)
            // Any words mean it looked, so with no weather it's dry.
            .put("textDescription", if (layers.length() > 0 || number("vsby") != null) "Observed" else "")
            .put("presentWeather", present)
            .put("temperature", value(number("tmpf")?.let(toC)))
            .put("dewpoint", value(number("dwpf")?.let(toC)))
            .put("relativeHumidity", value(number("relh")))
            .put("heatIndex", value(number("feel")?.let(toC)))
            .put("visibility", value(number("vsby")?.times(METERS_PER_MILE)))
            .put("cloudLayers", layers)
    }

    /** "-RA BR" as the NWS's words, each with its intensity. Null when the feed can't be sure of them. */
    fun weatherIn(text: String): List<Pair<String, String?>>? {
        val codes = text.split(Regex("\\s+")).filter { it.isNotEmpty() && !NEARBY.containsMatchIn(it) }
        if (codes.any { UNSURE.containsMatchIn(it) }) return null
        return codes.flatMap { c ->
            val intensity = when (c[0]) { '-' -> "light"; '+' -> "heavy"; else -> null }
            WEATHER.filter { it.first.containsMatchIn(c) }.map { it.second to intensity }
        }
    }

    /** Whichever report is newer, as the NWS's service would send it. */
    fun newer(nws: String?, fresh: JSONObject): String {
        val own = nws?.let { JSONObject(it).optJSONObject("properties") }
        val at = time(own)
        if (nws != null && at != null && time(fresh)?.isAfter(at) != true) return nws
        own?.optJSONObject("elevation")?.let { fresh.put("elevation", it) }
        return JSONObject().put("properties", fresh).toString()
    }

    private fun time(obs: JSONObject?): Instant? = try {
        OffsetDateTime.parse(obs?.optString("timestamp").orEmpty()).toInstant()
    } catch (e: Exception) {
        null
    }

    private fun JSONObject.text(key: String) = if (isNull(key)) "" else optString(key)
}
