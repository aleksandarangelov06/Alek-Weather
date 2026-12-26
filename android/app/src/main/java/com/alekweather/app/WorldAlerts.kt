package com.alekweather.app

import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeParseException
import java.util.Locale
import org.json.JSONArray
import org.json.JSONObject

/**
 * Weather alerts outside the US: Canada (ECCC), Norway (MET Norway) and Germany (DWD),
 * for one spot, in the shape of the NWS feed so WeatherCheckWorker treats them alike. A
 * port of src/utils/worldAlerts.js: keep the ids and event names in step, since a tapped
 * notification finds its alert on the page by them.
 */
object WorldAlerts {
    /** [key] is the hazard without its level, so "Wind Advisory" and "Wind Warning" are one thread. */
    class Alert(val key: String, val feature: JSONObject)

    private class Box(val south: Double, val north: Double, val west: Double, val east: Double) {
        operator fun contains(p: Pair<Double, Double>) = p.first in south..north && p.second in west..east
    }

    /** Rough boxes: they only pick who to ask, and the alert's own area decides. */
    enum class Source(private vararg val boxes: Any) {
        ECCC(Box(41.6, 83.2, -141.1, -52.5)),
        METNO(Box(57.9, 71.3, 4.4, 31.3), Box(74.0, 81.0, 10.0, 34.0)),
        DWD(Box(47.2, 55.1, 5.8, 15.1));

        val prefix get() = "${name.lowercase(Locale.US)}:"
        fun covers(lat: Double, lon: Double) = boxes.any { (lat to lon) in (it as Box) }
    }

    fun fetch(source: Source, lat: Double, lon: Double, get: (String) -> String): List<Alert> {
        val la = "%.4f".format(Locale.US, lat)
        val lo = "%.4f".format(Locale.US, lon)
        val url = when (source) {
            Source.ECCC -> "https://api.weather.gc.ca/collections/weather-alerts/items?f=json&lang=en&limit=100&bbox=" +
                listOf(lon - 0.01, lat - 0.01, lon + 0.01, lat + 0.01).joinToString(",") { "%.4f".format(Locale.US, it) }
            Source.METNO -> "https://api.met.no/weatherapi/metalerts/2.0/current.json?lat=$la&lon=$lo&lang=en"
            // The layer's own axis order for the point: latitude first.
            Source.DWD -> "https://maps.dwd.de/geoserver/dwd/ows?service=WFS&version=2.0.0&request=GetFeature" +
                "&typeName=dwd:Warnungen_Gemeinden&outputFormat=application/json" +
                "&CQL_FILTER=INTERSECTS(THE_GEOM,POINT($la%20$lo))"
        }
        val features = JSONObject(get(url)).optJSONArray("features") ?: return emptyList()
        return (0 until features.length()).mapNotNull { features.optJSONObject(it) }.mapNotNull { f ->
            when (source) {
                Source.ECCC -> if (covers(f, lat, lon)) canada(f) else null
                Source.METNO -> if (f.isNull("geometry") || covers(f, lat, lon)) norway(f) else null
                Source.DWD -> germany(f)
            }
        }
    }

    private fun covers(feature: JSONObject, lat: Double, lon: Double): Boolean {
        val geometry = feature.optJSONObject("geometry") ?: return false
        val coords = geometry.optJSONArray("coordinates") ?: return false
        val polygons = when (geometry.optString("type")) {
            "Polygon" -> listOf(coords)
            "MultiPolygon" -> (0 until coords.length()).mapNotNull { coords.optJSONArray(it) }
            else -> return false
        }
        return polygons.any { NotifyLogic.inPolygon(rings(it), lon, lat) }
    }

    private fun rings(polygon: JSONArray): List<List<Pair<Double, Double>>> =
        (0 until polygon.length()).mapNotNull { polygon.optJSONArray(it) }.map { ring ->
            (0 until ring.length()).mapNotNull { ring.optJSONArray(it) }.map { it.optDouble(0) to it.optDouble(1) }
        }

    private fun JSONObject.text(key: String): String? =
        if (isNull(key)) null else optString(key).trim().ifEmpty { null }

    private fun titleCase(s: String): String =
        s.split(' ').joinToString(" ") { w -> w.replaceFirstChar { it.uppercase() } }

    // ---- Canada ----

    private fun canada(f: JSONObject): Alert? {
        val p = f.optJSONObject("properties") ?: return null
        if (Regex("ended|cancel", RegexOption.IGNORE_CASE).containsMatchIn(p.text("status_en") ?: "")) return null
        val event = titleCase(p.text("alert_name_en") ?: return null)
        val type = p.text("alert_type")
        val severity = when (p.text("risk_colour_en")?.lowercase(Locale.US)) {
            "red" -> "Extreme"
            "orange" -> "Severe"
            "yellow" -> "Moderate"
            else -> when {
                event.contains("tornado warning", true) -> "Extreme"
                event.contains("severe thunderstorm warning", true) || event.contains("hurricane warning", true) -> "Severe"
                type == "warning" || type == "watch" -> "Moderate"
                else -> "Minor"
            }
        }
        return alert(
            Source.ECCC, "ec-${f.optString("id")}", event, event, severity,
            area = p.text("feature_name_en"),
            description = p.text("alert_text_en"),
            instruction = null,
            onset = null,
            ends = p.text("event_end_datetime") ?: p.text("expiration_datetime"),
            zone = ZoneId.systemDefault(),
        )
    }

    // ---- Norway ----

    private val METNO_EVENTS = mapOf(
        "snow" to "Snowfall", "blowingSnow" to "Blowing Snow", "ice" to "Icy Roads", "wind" to "Wind",
        "gale" to "Gale", "rain" to "Rainfall", "rainFlood" to "Flood", "flood" to "Flood",
        "stormSurge" to "Storm Surge", "lightning" to "Thunderstorm", "forestFire" to "Forest Fire Danger",
        "avalanches" to "Avalanche", "polarLow" to "Polar Low", "icing" to "Ship Icing",
    )

    private fun norway(f: JSONObject): Alert? {
        val p = f.optJSONObject("properties") ?: return null
        if (p.text("geographicDomain") == "marine") return null
        val name = METNO_EVENTS[p.text("event")]
            ?: titleCase(p.text("eventAwarenessName") ?: p.text("event") ?: return null)
        val color = (p.text("riskMatrixColor") ?: p.text("awareness_level")?.split(';')?.getOrNull(1))
            ?.trim()?.lowercase(Locale.US)
        val interval = f.optJSONObject("when")?.optJSONArray("interval")
        return alert(
            Source.METNO, "metno-${p.text("id") ?: f.optString("id")}", name,
            "$name ${if (color == "yellow") "Advisory" else "Warning"}", p.text("severity"),
            area = p.text("area"),
            description = listOfNotNull(p.text("description"), p.text("consequences")).joinToString("\n\n"),
            instruction = p.text("instruction"),
            onset = interval?.optString(0),
            ends = p.text("eventEndingTime") ?: interval?.optString(1),
            zone = ZoneId.of("Europe/Oslo"),
        )
    }

    // ---- Germany ----

    private val DWD_GROUPS = mapOf(
        "THUNDERSTORM" to "Thunderstorm", "WIND" to "Wind", "TORNADO" to "Tornado", "RAIN" to "Rainfall",
        "HAIL" to "Hail", "SNOWFALL" to "Snowfall", "SNOWDRIFT" to "Blowing Snow", "FOG" to "Fog",
        "FROST" to "Frost", "GLAZE" to "Icy Roads", "THAW" to "Thaw",
        "POWERLINEVIBRATION" to "Power Line Icing", "UV" to "UV", "HEAT" to "Heat",
    )

    private fun germany(f: JSONObject): Alert? {
        val p = f.optJSONObject("properties") ?: return null
        if (p.text("MSGTYPE") == "Cancel" || p.text("STATUS") == "Test") return null
        val notice = (p.text("EVENT") ?: "").uppercase(Locale.US)
        if (notice.startsWith("TEST")) return null
        // An early notice that severe weather may come: a watch, in the NWS's words.
        val early = notice.startsWith("VORABINFORMATION")
        val group = (p.text("EC_GROUP") ?: "").split(';')[0].trim().uppercase(Locale.US)
        val severity = p.text("SEVERITY") ?: "Unknown"
        val key = DWD_GROUPS[group] ?: titleCase(p.text("EVENT")?.lowercase(Locale.GERMAN) ?: return null)
        val name = when {
            group == "GLAZE" && p.text("EC_II")?.toIntOrNull() in 85..87 -> "Freezing Rain"
            key == "Thunderstorm" && (severity == "Severe" || severity == "Extreme") -> "Severe Thunderstorm"
            key == "Wind" && severity == "Extreme" -> "Extreme Wind"
            else -> key
        }
        return alert(
            Source.DWD, "dwd-${p.text("IDENTIFIER") ?: f.optString("id")}-${p.text("WARNCELLID") ?: ""}", key,
            "$name ${if (early) "Watch" else if (severity == "Minor") "Advisory" else "Warning"}",
            if (early) "Moderate" else severity,
            area = p.text("AREADESC"),
            description = p.text("DESCRIPTION"),
            instruction = p.text("INSTRUCTION"),
            onset = p.text("ONSET"),
            ends = p.text("EXPIRES"),
            zone = ZoneId.of("Europe/Berlin"),
        )
    }

    private fun alert(
        source: Source, id: String, key: String, event: String, severity: String?,
        area: String?, description: String?, instruction: String?, onset: String?, ends: String?, zone: ZoneId,
    ) = Alert(
        source.prefix + key,
        JSONObject().put("id", id).put(
            "properties",
            JSONObject()
                .put("event", event)
                .put("severity", severity ?: "Unknown")
                .put("headline", if (area != null) "$event in effect for $area" else event)
                // These services have no WHAT section; their text opens with it.
                .put("description", description?.ifBlank { null }?.let { "WHAT...$it" })
                .put("instruction", instruction)
                .put("areaDesc", area)
                .put("onset", local(onset, zone))
                .put("ends", local(ends, zone)),
        ),
    )

    /** The feeds are in UTC; NotifyLogic reads clock times off the timestamp's own offset. */
    private fun local(iso: String?, zone: ZoneId): String? = try {
        iso?.let { OffsetDateTime.parse(it).atZoneSameInstant(zone).toOffsetDateTime().toString() }
    } catch (e: DateTimeParseException) {
        null
    }
}
