package com.alekweather.app

import org.json.JSONArray
import org.json.JSONObject

/**
 * Settings > Sources: whose forecast is shown. A port of forecastSource.js,
 * rainCheck.js and startOfHourCodes (weatherCodes.js), so everything outside the app agrees with it.
 */
object ForecastSource {
    const val AUTO = "auto"

    /** The app's source ids, with Open-Meteo's name for each model. */
    private val MODELS = linkedMapOf(
        "ecmwf" to "ecmwf_ifs",
        "noaa" to "gfs_seamless",
        "dwd" to "icon_seamless",
        "gem" to "gem_seamless",
        "ukmo" to "ukmo_seamless",
    )

    fun valid(id: String?): String = if (id != null && id in MODELS) id else AUTO

    /** Whether a weather code has anything falling. */
    fun isWet(code: Int): Boolean = code in 51..67 || code in 71..77 || code in 80..86 || code in 95..99

    /** Null for Automatic. */
    fun model(id: String): String? = MODELS[id]

    /**
     * Lays one model's forecast over Open-Meteo's usual one. Hours and days are taken whole, by
     * whether they have a temperature (15-minute steps, an amount); what the model doesn't have stays as it was.
     */
    fun layModel(data: JSONObject, model: JSONObject) {
        for ((part, has) in listOf("hourly" to "temperature_2m", "daily" to "temperature_2m_max", "minutely_15" to "precipitation")) {
            val to = data.optJSONObject(part) ?: continue
            val from = model.optJSONObject(part) ?: continue
            val toTimes = to.optJSONArray("time")?.strings() ?: continue
            val fromTimes = from.optJSONArray("time")?.strings() ?: continue
            val measure = from.optJSONArray(has) ?: continue
            val rows = matchRows(toTimes, fromTimes) { !measure.isNull(it) }
            for (field in to.keys().asSequence().toList()) {
                if (field == "time") continue
                val target = to.optJSONArray(field) ?: continue
                val source = from.optJSONArray(field) ?: continue
                rows.forEachIndexed { i, row -> if (row != null && !source.isNull(row)) target.put(i, source.get(row)) }
            }
        }
        val current = data.optJSONObject("current") ?: return
        val now = model.optJSONObject("current") ?: return
        if (now.isNull("temperature_2m")) return
        for (field in now.keys()) {
            if (field != "time" && field != "interval" && !now.isNull(field)) current.put(field, now.get(field))
        }
    }

    /** For each of [to]'s times, its row in [from], or null where there is none that [has] a value. */
    fun matchRows(to: List<String>, from: List<String>, has: (Int) -> Boolean): List<Int?> {
        val at = from.withIndex().associate { (i, t) -> t to i }
        return to.map { t -> at[t]?.takeIf(has) }
    }

    /**
     * Open-Meteo stamps an hour's rain, and the code and chance that go with it, at the hour's
     * end; the NWS stamps its hours at their start. This moves the model's to the start.
     */
    fun startOfHour(hourly: JSONObject) {
        hourly.optJSONArray("weather_code")?.let { codes ->
            shiftCodes(codes.ints()).forEachIndexed { i, c -> if (c != null) codes.put(i, c) }
        }
        hourly.optJSONArray("precipitation_probability")?.let { pops ->
            shiftPops(pops.ints()).forEachIndexed { i, p -> if (p != null) pops.put(i, p) }
        }
    }

    fun shiftCodes(codes: List<Int?>): List<Int?> = codes.mapIndexed { i, code ->
        val next = codes.getOrNull(i + 1)
        if (next != null && ((code != null && isWet(code)) || isWet(next))) next else code
    }

    fun shiftPops(pops: List<Int?>): List<Int?> = pops.mapIndexed { i, pop -> pops.getOrNull(i + 1) ?: pop }

    /**
     * Each date's high and low from its own hours, midnight to midnight, and for today what it is
     * now. A date short of hours keeps its own. A port of dailyRangeFromHours in useWeather.js.
     */
    fun dayRanges(data: JSONObject, now: java.time.LocalDateTime) {
        val daily = data.optJSONObject("daily") ?: return
        val hourly = data.optJSONObject("hourly") ?: return
        val dates = daily.optJSONArray("time")?.strings() ?: return
        val highs = daily.optJSONArray("temperature_2m_max") ?: return
        val lows = daily.optJSONArray("temperature_2m_min") ?: return
        val times = hourly.optJSONArray("time")?.strings() ?: return
        val temps = hourly.optJSONArray("temperature_2m") ?: return
        val current = data.optJSONObject("current")?.optDouble("temperature_2m")?.takeIf { it.isFinite() }
        dates.forEachIndexed { i, date ->
            val hours = times.indices.filter { times[it].startsWith(date) }.map { temps.optDouble(it) }.filter { it.isFinite() }
            val ends = listOf(highs.optDouble(i), lows.optDouble(i)).filter { it.isFinite() }
            val range = dayRange(hours, ends, current.takeIf { date == now.toLocalDate().toString() }) ?: return@forEachIndexed
            highs.put(i, range.first)
            lows.put(i, range.second)
        }
    }

    /** The high and low, or null when there is too little to say. 23 hours is a whole day when the clocks go forward. */
    fun dayRange(hours: List<Double>, ends: List<Double>, now: Double?): Pair<Double, Double>? {
        val range = if (hours.size >= 23) hours else ends
        if (range.size < 2) return null
        val all = range + listOfNotNull(now)
        return all.max() to all.min()
    }

    // ---- Automatic's second opinion on light rain ----

    /** Drizzle, light rain, light showers. Never heavier, frozen or thundery. */
    private val LIGHT_RAIN = setOf(51, 61, 80)
    private const val CLOUDY = 3
    /** From here rain is likely enough to stand on its own. */
    private const val LIKELY_POP = 50
    private const val AGREE = 2
    private const val WET_IN = 0.01
    /** The radar and stations have the say this far ahead. */
    private const val SOON_HOURS = 2L
    private const val DAYS = 3

    /** An alert's hours, "2026-08-08T13:00" on the place's clock; null is open-ended. */
    class Span(val from: String?, val to: String?) {
        fun covers(hour: String): Boolean = (from == null || from <= hour) && (to == null || to >= hour)
    }

    /** Whether too few models have rain in an hour, given each one's inches. A missing one might have. */
    fun outvoted(amounts: List<Double?>): Boolean = amounts.count { it == null || it >= WET_IN } < AGREE

    fun doubtful(hour: String, now: java.time.LocalDateTime, code: Int?, pop: Int?, alerts: List<Span>): Boolean {
        val soon = "${now.plusHours(SOON_HOURS).withSecond(0).withNano(0)}".take(16)
        return hour > soon && code in LIGHT_RAIN && pop != null && pop < LIKELY_POP && alerts.none { it.covers(hour) }
    }

    /**
     * Turns outvoted light rain in [hourly] to cloud. [covered]: the hours the NWS spoke for.
     * [ask] fetches the models' amounts, only when an hour is in doubt.
     */
    fun checkLightRain(
        hourly: JSONObject, now: java.time.LocalDateTime, covered: Set<String>, alerts: List<Span>, ask: (String) -> String,
    ) {
        val times = hourly.optJSONArray("time")?.strings() ?: return
        val codes = hourly.optJSONArray("weather_code") ?: return
        val pops = hourly.optJSONArray("precipitation_probability")?.ints() ?: return
        val was = codes.ints()
        val doubted = times.indices.filter { times[it] in covered && doubtful(times[it], now, was.getOrNull(it), pops.getOrNull(it), alerts) }
        if (doubted.isEmpty()) return
        val models = JSONObject(
            ask("hourly=precipitation&precipitation_unit=inch&timezone=auto&forecast_days=$DAYS&models=${MODELS.values.joinToString(",")}"),
        ).optJSONObject("hourly") ?: return
        val at = models.optJSONArray("time")?.strings()?.withIndex()?.associate { (i, t) -> t to i } ?: return
        for (i in doubted) {
            // An hour's amount is stamped at its end.
            val end = at[times.getOrNull(i + 1) ?: continue] ?: continue
            val amounts = MODELS.values.map { m ->
                models.optJSONArray("precipitation_$m")?.let { a -> if (a.isNull(end)) null else a.optDouble(end) }
            }
            if (outvoted(amounts)) codes.put(i, CLOUDY)
        }
    }

    private fun JSONArray.strings(): List<String> = List(length()) { optString(it) }

    private fun JSONArray.ints(): List<Int?> = List(length()) { if (isNull(it)) null else optDouble(it).toInt() }
}
