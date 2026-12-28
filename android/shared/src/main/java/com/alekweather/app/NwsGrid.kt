package com.alekweather.app

import java.time.Duration
import java.time.Instant
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.time.ZoneId
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import org.json.JSONArray
import org.json.JSONObject

/**
 * The NWS's gridded forecast: how far it goes hour by hour, and its rain and snow amounts.
 * A port of nwsFieldHorizons (useWeather.js), nwsGrid.js and nwsAmounts.js.
 */
object NwsGrid {
    private const val MAX_SPAN_HOURS = 24 * 14
    private const val BLOCK_SPAN_HOURS = 6
    private const val HOURLY_SPAN_HOURS = 2
    private const val HOURLY_RUN_HOURS = 3
    private const val MM_PER_INCH = 25.4
    private const val SNOW_BELOW_F = 36
    /** How much of a block goes evenly; the rest follows the model. */
    private const val EVEN = 0.5

    private val FIELD_ELEMENTS = mapOf(
        "temperature_2m" to listOf("temperature"),
        "apparent_temperature" to listOf("apparentTemperature", "heatIndex", "windChill"),
        "relative_humidity_2m" to listOf("relativeHumidity"),
        "wind_speed_10m" to listOf("windSpeed"),
        "wind_direction_10m" to listOf("windDirection"),
        "wind_gusts_10m" to listOf("windGust"),
        "precipitation_probability" to listOf("probabilityOfPrecipitation"),
        "weather_code" to listOf("weather", "skyCover"),
    )

    private class Entry(val from: Instant, val hours: Int, val value: Any)

    private fun entries(grid: JSONObject, element: String): List<Entry> {
        val values = grid.optJSONObject(element)?.optJSONArray("values") ?: return emptyList()
        return (0 until values.length()).mapNotNull { i ->
            val entry = values.optJSONObject(i)?.takeIf { !it.isNull("value") } ?: return@mapNotNull null
            val parts = entry.optString("validTime").split('/')
            if (parts.size != 2) return@mapNotNull null
            try {
                val hours = (Duration.parse(parts[1]).toMinutes() / 60.0).roundToInt()
                Entry(OffsetDateTime.parse(parts[0]).toInstant(), min(MAX_SPAN_HOURS, max(1, hours)), entry.get("value"))
            } catch (e: Exception) {
                null
            }
        }
    }

    private fun key(from: Instant, hour: Int, zone: ZoneId): String =
        LocalDateTime.ofInstant(from.plusSeconds(hour * 3600L), zone).toString().take(13) + ":00"

    /** Per field, the local hour from which the NWS forecasts in blocks. Left out if it never does. */
    fun horizons(grid: JSONObject, zone: ZoneId): Map<String, String> {
        val now = LocalDateTime.now(zone).toString().take(13) + ":00"
        val out = HashMap<String, String>()
        for ((field, elements) in FIELD_ELEMENTS) {
            val finest = HashMap<String, Int>()
            for (element in elements) {
                val spans = HashMap<String, Int>()
                for (e in entries(grid, element)) for (h in 0 until e.hours) spans[key(e.from, h, zone)] = e.hours
                for ((k, span) in spans) finest[k] = min(finest[k] ?: span, span)
            }
            horizon(finest.toSortedMap().toList(), now)?.let { out[field] = it }
        }
        return out
    }

    /** [spans]: each hour with the length of the stretch it's forecast in, in order. */
    fun horizon(spans: List<Pair<String, Int>>, now: String): String? {
        var lastHourly: String? = null
        var run = 0
        for ((k, span) in spans) {
            run = if (span <= HOURLY_SPAN_HOURS) run + 1 else 0
            if (run >= HOURLY_RUN_HOURS) lastHourly = k
        }
        return spans.firstOrNull { (k, span) -> k >= now && span >= BLOCK_SPAN_HOURS && (lastHourly == null || k > lastHourly) }?.first
    }

    /** The hours the amounts cover, by when they start. */
    class Covered(val rain: Set<Int>, val snow: Set<Int>)

    /** One stretch's total, in inches, with the rows of the hours it has here. */
    class Block(val rows: List<Int>, val hours: Int, val inches: Double)

    /** Lays the grid's amounts over [hourly], stamped at the end of their hour as the model's are. */
    fun layAmounts(hourly: JSONObject, grid: JSONObject, zone: ZoneId): Covered {
        val times = hourly.optJSONArray("time") ?: return Covered(emptySet(), emptySet())
        val at = (0 until times.length()).associateBy { times.optString(it) }
        val codes = hourly.optJSONArray("weather_code")
        val temps = hourly.optJSONArray("temperature_2m")
        fun code(i: Int) = codes?.optInt(i, -1) ?: -1
        fun put(field: String, element: String, fits: (Int) -> Boolean, fallback: (Int) -> Boolean): Set<Int> {
            val row = hourly.optJSONArray(field) ?: return emptySet()
            val blocks = entries(grid, element).mapNotNull { e ->
                val value = (e.value as? Number)?.toDouble() ?: return@mapNotNull null
                val rows = (0 until e.hours).mapNotNull { at[key(e.from, it, zone)] }.filter { it + 1 < row.length() }
                Block(rows, e.hours, value / MM_PER_INCH)
            }
            val shared = share(numbers(row), blocks, fits, fallback)
            for ((i, inches) in shared) row.put(i + 1, inches)
            return shared.keys
        }
        return Covered(
            rain = put("precipitation", "quantitativePrecipitation", { ForecastSource.isWet(code(it)) }, { false }),
            snow = put("snowfall", "snowfallAmount", { SettledForecast.isSnowCode(code(it)) }, {
                (temps?.optDouble(it) ?: Double.NaN) <= SNOW_BELOW_F
            }),
        )
    }

    /**
     * Each covered hour's inches: a block's total goes to its hours that [fits], else to those
     * that [fallback], else to all, leaning toward the ones the [model] has most of it in.
     */
    fun share(model: List<Double>, blocks: List<Block>, fits: (Int) -> Boolean, fallback: (Int) -> Boolean): Map<Int, Double> {
        val out = HashMap<Int, Double>()
        for (block in blocks) {
            val all = block.rows
            if (all.isEmpty()) continue
            val to = all.filter(fits).ifEmpty { all.filter(fallback) }.ifEmpty { all }
            val sum = to.sumOf { model[it + 1] }
            val total = block.inches * all.size / block.hours
            for (i in all) out[i] = 0.0
            for (i in to) {
                val lean = if (sum > 0) model[i + 1] / sum else 1.0 / to.size
                out[i] = total * (EVEN / to.size + (1 - EVEN) * lean)
            }
        }
        return out
    }

    private fun numbers(row: JSONArray): List<Double> =
        List(row.length()) { i -> row.optDouble(i).takeIf { it.isFinite() && it > 0 } ?: 0.0 }
}
