package com.alekweather.app

import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.OffsetDateTime
import java.time.format.DateTimeParseException
import java.time.format.TextStyle
import java.util.Locale

/**
 * The decisions behind the weather notifications, free of Android and org.json so they
 * can be unit tested (see NotifyLogicTest). [WeatherCheckWorker] does the fetching and posting.
 */
object NotifyLogic {

    // ---- Quiet hours (the phone's own clock, not the place's) ----

    /** Minutes after midnight: 10 PM to 7 AM unless Settings says otherwise. */
    const val DEFAULT_QUIET_START = 22 * 60
    const val DEFAULT_QUIET_END = 7 * 60

    /** Usually spans midnight. The same start and end is no quiet hours at all. */
    fun inQuietHours(minute: Int, start: Int = DEFAULT_QUIET_START, end: Int = DEFAULT_QUIET_END): Boolean =
        if (start <= end) minute in start until end else minute >= start || minute < end

    // ---- Alerts ----

    /** NWS `severity`, ranked: Extreme 4, Severe 3, Moderate 2, Minor 1, anything else 0. */
    fun alertRank(severity: String?): Int = when (severity?.trim()?.lowercase(Locale.US)) {
        "extreme" -> 4
        "severe" -> 3
        "moderate" -> 2
        "minor" -> 1
        else -> 0
    }

    /** Severe and Extreme alerts go to the loud channel and ignore quiet hours. */
    fun isUrgentAlert(rank: Int): Boolean = rank >= 3

    /**
     * Whether a new message in an alert's thread should make a sound. An extension or a
     * wording change replaces the notification quietly; a new event (a watch becoming a
     * warning) or a higher severity is news.
     */
    fun alertUpdateIsNews(priorEvent: String?, priorRank: Int, event: String, rank: Int): Boolean =
        priorEvent == null || !priorEvent.equals(event, ignoreCase = true) || rank > priorRank

    /** Whether a point is inside a polygon's outer ring and outside its holes; points are x to y. */
    fun inPolygon(rings: List<List<Pair<Double, Double>>>, x: Double, y: Double): Boolean {
        val inRing = { ring: List<Pair<Double, Double>> ->
            var inside = false
            var j = ring.size - 1
            for (i in ring.indices) {
                val (xi, yi) = ring[i]
                val (xj, yj) = ring[j]
                if ((yi > y) != (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside
                j = i
            }
            inside
        }
        return rings.isNotEmpty() && inRing(rings[0]) && rings.drop(1).none(inRing)
    }

    /** An ISO 8601 timestamp with offset ("2026-12-07T18:00:00-05:00") as epoch millis. */
    fun epochMillis(iso: String?): Long? {
        if (iso.isNullOrBlank() || iso == "null") return null
        return try {
            OffsetDateTime.parse(iso).toInstant().toEpochMilli()
        } catch (e: DateTimeParseException) {
            null
        }
    }

    /** "7 PM", "7:15 PM", and with the weekday when it isn't [today]: "7 PM Tuesday". */
    fun moment(time: LocalDateTime, today: LocalDate): String {
        val clock = if (time.minute == 0) clock(time.hour) else clockMinute(time)
        return if (time.toLocalDate() == today) clock else "$clock ${dayName(time)}"
    }

    fun dayName(time: LocalDateTime): String = time.dayOfWeek.getDisplayName(TextStyle.FULL, Locale.US)

    private fun offsetTime(iso: String?): OffsetDateTime? = try {
        iso?.let { OffsetDateTime.parse(it) }
    } catch (e: DateTimeParseException) {
        null
    }

    /**
     * "Until 7 PM", or "From 1 AM Tuesday until 7 PM Tuesday" for one that hasn't begun.
     * NWS timestamps carry the place's own offset, so these are the place's clock.
     */
    fun alertWhen(onset: String?, ends: String?, now: Instant): String? {
        val end = offsetTime(ends) ?: return null
        val today = now.atOffset(end.offset).toLocalDate()
        val until = moment(end.toLocalDateTime(), today)
        val start = offsetTime(onset)
        if (start == null || !start.toInstant().isAfter(now)) return "Until $until"
        return "From ${moment(start.toLocalDateTime(), today)} until $until"
    }

    private val WHAT = Regex("""WHAT\s*\.\.\.(.*?)(?=\n\s*\n|\n\s*\*\s|$)""", RegexOption.DOT_MATCHES_ALL)
    private val HAZARD = Regex("""HAZARD\s*\.\.\.(.*?)(?=\n\s*\n|\n\s*(?:SOURCE|IMPACT)|$)""", RegexOption.DOT_MATCHES_ALL)
    private val IMPACT = Regex("""IMPACT\s*\.\.\.(.*?)(?=\n\s*\n|\n\s*\*\s|$)""", RegexOption.DOT_MATCHES_ALL)

    private fun unwrap(text: String): String = text.replace(Regex("\\s+"), " ").trim()

    private fun sentence(text: String): String = if (text.last() in ".!?") text else "$text."

    /** What the alert says will happen: its WHAT section, or a warning's HAZARD and IMPACT. */
    fun alertWhat(description: String?): String? {
        if (description.isNullOrBlank()) return null
        val find = { r: Regex -> r.find(description)?.groupValues?.get(1)?.let(::unwrap)?.ifEmpty { null } }
        find(WHAT)?.let { return sentence(it) }
        val hazard = find(HAZARD) ?: return null
        return listOfNotNull(hazard, find(IMPACT)).joinToString(" ") { sentence(it) }
    }

    /** Cut at a word, since a notification has room for only so much. */
    fun clip(text: String, max: Int): String =
        if (text.length <= max) text else text.take(max).substringBeforeLast(' ') + "…"

    /** The line under the title; the NWS headline only when the alert has no such section. */
    fun alertBody(whenText: String?, what: String?, headline: String?, area: String?): String = when {
        what != null -> listOfNotNull(whenText?.let { "$it." }, what).joinToString(" ")
        !headline.isNullOrBlank() -> headline
        else -> listOfNotNull(whenText?.let { "$it." }, area?.ifBlank { null }).joinToString(" ")
    }

    /** Expanded: the same line, then the first paragraph of what to do. */
    fun alertExpanded(body: String, instruction: String?): String {
        val todo = instruction?.trim()?.split(Regex("""\n\s*\n"""))?.firstOrNull()?.let(::unwrap)?.ifEmpty { null }
        return clip(body, 450) + (todo?.let { "\n\n" + clip(it, 350) } ?: "")
    }

    enum class Hazard { TORNADO, STORM, FLOOD, FIRE, WINTER, HEAT, FREEZE, WIND, AIR, FOG, OTHER }

    /** The hazard an NWS event is about, for its icon. */
    fun hazardOf(event: String): Hazard {
        val e = event.lowercase(Locale.US)
        val has = { words: List<String> -> words.any { it in e } }
        return when {
            "tornado" in e -> Hazard.TORNADO
            "thunderstorm" in e || "hail" in e -> Hazard.STORM
            has(listOf("flood", "rainfall", "surf", "surge", "rip current", "tsunami", "seiche")) -> Hazard.FLOOD
            has(listOf("fire", "red flag")) -> Hazard.FIRE
            has(listOf("winter", "snow", "blizzard", "ice storm", "icy", "icing", "freezing rain", "sleet", "avalanche")) -> Hazard.WINTER
            "heat" in e -> Hazard.HEAT
            has(listOf("freeze", "frost", "cold", "chill")) -> Hazard.FREEZE
            has(listOf("air quality", "air stagnation", "smoke", "ashfall", "dust")) -> Hazard.AIR
            "fog" in e -> Hazard.FOG
            has(listOf("wind", "gale", "hurricane", "typhoon", "tropical storm", "small craft")) -> Hazard.WIND
            else -> Hazard.OTHER
        }
    }

    // ---- Rain ----

    /** Severity of plain "Rain"; anything lighter needs a decent chance to be worth a buzz. */
    const val RAIN_SEVERITY = 46
    const val MIN_LIGHT_PROB = 40

    /** Severity at which precipitation notifies even during quiet hours. */
    const val QUIET_BYPASS_SEVERITY = 70

    /** At or above this chance, the forecast speaks for itself. */
    const val CONFIDENT_PROB = 90

    /**
     * Rain is first announced when it starts within this long. Checks are about an hour
     * apart, so the notice comes roughly 1.5 to 2.5 hours ahead: time to get home.
     */
    const val RAIN_LEAD_MIN = 150

    /**
     * The hour to notify about, or null when nothing starts within [RAIN_LEAD_MIN]. [hours]
     * are severities from the current hour on, 0 for dry, and [minute] is how far into it we are.
     * It is the worst hour of the spells that start in time, except that severe weather waits
     * until it is itself that close: a storm late in a long rain gets its own notice then.
     */
    fun rainPeak(hours: List<Int>, minute: Int): Int? {
        val reach = (RAIN_LEAD_MIN + minute) / 60
        var last: Int? = null
        var peak: Int? = null
        for (j in hours.indices) {
            if (hours[j] <= 0) continue
            // Past the lead time, only the rest of a spell that began within it.
            if (j > reach && (last == null || j - last > NEW_EVENT_GAP_HOURS)) break
            last = j
            if (j > reach && hours[j] >= QUIET_BYPASS_SEVERITY) continue
            if (peak == null || hours[j] > hours[peak]) peak = j
        }
        return peak
    }

    /** [peakProb] is null when the forecast carried no probabilities. */
    fun likelyEnough(severity: Int, peakProb: Int?): Boolean =
        peakProb == null || severity >= RAIN_SEVERITY || peakProb >= MIN_LIGHT_PROB

    /** Under a decent chance, the worst of a spell is only a possibility and is worded as one. */
    fun onlyPossible(worstProb: Int?): Boolean = worstProb != null && worstProb < MIN_LIGHT_PROB

    /**
     * What a spell counts as. Something heavy that is only possible stays under plain rain, so it
     * waits out quiet hours, and is news again once it turns likely.
     */
    fun spellSeverity(severity: Int, unsure: Boolean): Int =
        if (unsure) minOf(severity, RAIN_SEVERITY - 1) else severity

    /** One wet spell, in the place's local time; [end] is the hour after the last wet one. */
    data class RainEvent(val start: LocalDateTime, val end: LocalDateTime, val severity: Int) {
        fun encode(): String = "$start|$end|$severity"
    }

    fun decodeRain(raw: String?): RainEvent? {
        val parts = raw?.split('|') ?: return null
        if (parts.size != 3) return null
        return try {
            RainEvent(LocalDateTime.parse(parts[0]), LocalDateTime.parse(parts[1]), parts[2].toInt())
        } catch (e: DateTimeParseException) {
            null
        } catch (e: NumberFormatException) {
            null
        }
    }

    /** A dry stretch at least this long between two spells makes the second one new. */
    const val NEW_EVENT_GAP_HOURS = 2L

    /**
     * Whether [next] deserves a notification given the spell last notified about, and the
     * spell to remember afterwards. The same spell (overlapping, or within the gap) only
     * notifies again if it got worse; its remembered span grows with each forecast so a
     * long spell doesn't look new halfway through.
     */
    fun rainDecision(prior: RainEvent?, next: RainEvent): Pair<Boolean, RainEvent> {
        if (prior == null ||
            !next.start.isBefore(prior.end.plusHours(NEW_EVENT_GAP_HOURS)) ||
            !next.end.isAfter(prior.start)
        ) {
            return true to next
        }
        val merged = RainEvent(
            minOf(prior.start, next.start),
            maxOf(prior.end, next.end),
            maxOf(prior.severity, next.severity),
        )
        return (next.severity > prior.severity) to merged
    }

    /** Settings' "Amount" for both kinds of rain notice: the least severity worth one. */
    const val LEVEL_ANY = "any"
    const val LEVEL_MODERATE = "moderate"
    const val LEVEL_STORMS = "storms"

    /** Rain Showers and up; Heavy Snow Showers and up (heavy snow, downpours, ice, thunder). */
    fun minSeverity(level: String): Int = when (level) {
        LEVEL_MODERATE -> 45
        LEVEL_STORMS -> 63
        else -> 0
    }

    /** Whether rain starting soon at [start] is this spell, so the two share one notification. */
    fun sameRain(event: RainEvent?, start: LocalDateTime?): Boolean =
        event != null && start != null &&
            !start.isBefore(event.start.minusHours(1)) && start.isBefore(event.end)

    private val HEAVY = mapOf(65 to "Rain", 82 to "Rain Showers", 75 to "Snow", 76 to "Snow", 86 to "Snow Showers")
    private val SNOW = setOf(68, 71, 73, 75, 76, 77, 85, 86)
    private val RAIN = setOf(51, 53, 55, 61, 63, 65, 80, 81, 82)

    /**
     * What to call a whole spell. [turnAt] is the place in its hours where rain turns to snow or
     * the other way about, and [turnTo] what it turns to. [partlyHeavy]: the name leaves out
     * that some of it is heavy, so the text has to say when.
     */
    data class SpellName(val label: String, val turnAt: Int? = null, val turnTo: String? = null, val partlyHeavy: Boolean = false)

    /**
     * Names a spell by all its hours, not only the worst: "Heavy Rain" when most are, and rain
     * and snow told apart. Storms and ice keep the worst hour's name, as what to watch for.
     * [codes] are its hours in order, null for a dry one; [worst] is the hardest one's.
     */
    fun spellName(codes: List<Int?>, worst: Int, worstLabel: String): SpellName {
        val wet = codes.filterNotNull()
        if (wet.isEmpty() || wet.any { it !in SNOW && it !in RAIN }) return SpellName(worstLabel)
        val heavy = wet.count { it in HEAVY }
        if (wet.any { it in SNOW } && wet.any { it in RAIN }) {
            val snowFirst = wet.first() in SNOW
            val at = codes.indexOfFirst { it != null && (it in SNOW) != snowFirst }
            val stays = codes.drop(at).filterNotNull().all { (it in SNOW) != snowFirst }
            if (!stays) return SpellName("Rain and Snow", partlyHeavy = heavy > 0)
            return SpellName(if (snowFirst) "Snow" else "Rain", at, if (snowFirst) "Rain" else "Snow", heavy > 0)
        }
        val plain = HEAVY[worst]
        return if (plain == null || heavy * 2 > wet.size) SpellName(worstLabel) else SpellName(plain, partlyHeavy = true)
    }

    /**
     * Clock times only: a notification may be read hours after it was posted.
     * @param turn when it turns to rain or snow, and which.
     */
    fun rainTitle(
        label: String, underway: Boolean, event: RainEvent, openEnded: Boolean, turn: Pair<LocalDateTime, String>? = null,
    ): String = when {
        turn != null -> "$label ${if (underway) "Until ${clock(turn.first.hour)}" else "at ${clock(event.start.hour)}"}, Then ${turn.second}"
        !underway -> "$label at ${clock(event.start.hour)}"
        openEnded -> "$label Past ${clock(event.end.hour)}"
        else -> "$label Until ${clock(event.end.hour)}"
    }

    /**
     * @param openEnded the spell runs to the edge of the hours looked at, so its end isn't known.
     * @param heaviestAt when it peaks, if that is well after it starts.
     */
    fun rainBody(
        underway: Boolean,
        event: RainEvent,
        openEnded: Boolean,
        heaviestAt: LocalDateTime?,
        peakProb: Int?,
        turn: Pair<LocalDateTime, String>? = null,
        unsure: Boolean = false,
    ): String = buildString {
        val end = clock(event.end.hour)
        if (underway) {
            append(if (openEnded) "Expected to last past $end." else "Expected to end around $end.")
        } else {
            append("${if (unsure) "Could start" else "Starts"} around ${clock(event.start.hour)} and ")
            append(if (openEnded) "last${if (unsure) "" else "s"} past $end." else "end${if (unsure) "" else "s"} around $end.")
        }
        // Under way, the title has it.
        if (turn != null && !underway) append(" Turns to ${turn.second.lowercase()} around ${clock(turn.first.hour)}.")
        if (heaviestAt != null) append(" Heaviest around ${clock(heaviestAt.hour)}.")
        if (peakProb != null && peakProb in 1 until CONFIDENT_PROB) append(" Chance peaks at $peakProb%.")
    }

    /** 15 -> "3 PM". Hours past 23 wrap, since they are offsets from now. */
    fun clock(hour: Int): String {
        val h = ((hour % 24) + 24) % 24
        val h12 = if (h % 12 == 0) 12 else h % 12
        return "$h12 ${if (h < 12) "AM" else "PM"}"
    }

    // ---- Rain starting soon (the 15-minute nowcast) ----

    /** mm in one 15-minute step that counts as falling, not a trace. */
    const val SOON_WET_MM = 0.1

    /** A single wet step needs this much to count on its own; otherwise it needs a wet neighbor. */
    const val SOON_LONE_MM = 0.3

    /** Notify when the start is at most this far off. */
    const val SOON_NOTIFY_MIN = 45

    /** Look this far ahead; a start between [SOON_NOTIFY_MIN] and this books a run for later. */
    const val SOON_LOOKAHEAD_MIN = 120

    /** Book that later run this long before the start. */
    const val SOON_LEAD_MIN = 30

    /** Starts closer than this to the last one notified are the same rain. */
    const val SOON_SAME_START_MIN = 90L

    /** While a notice is up and the rain hasn't begun, look again this often. */
    const val SOON_RECHECK_MIN = 15L

    /** This long after the rain was due, a notice about it leaves the tray. */
    const val SOON_STALE_MIN = 60L

    /** What is falling, mildest first. */
    enum class Kind(val title: String) {
        RAIN("Rain"), SNOW("Snow"), ICE("Freezing Rain"), STORM("Thunderstorms");

        val severe: Boolean get() = this == ICE || this == STORM
    }

    /** One step of the nowcast: Open-Meteo's precipitation for the 15 minutes ending at [end]. */
    data class Slot(val end: LocalDateTime, val mm: Double?, val kind: Kind = Kind.RAIN)

    /** [mm] is the heaviest 15 minutes of its first hour, [kind] the worst thing in it. */
    data class SoonRain(val start: LocalDateTime, val minutesAway: Long, val mm: Double, val kind: Kind)

    /**
     * Where rain begins in the next [SOON_LOOKAHEAD_MIN] minutes after a dry spell, or null
     * if it's already falling, stays dry, or only flickers. [slots] are in time order and
     * [now] is the place's local time.
     */
    fun soonRain(slots: List<Slot>, now: LocalDateTime): SoonRain? {
        val wet = { s: Slot? -> s?.mm != null && s.mm >= SOON_WET_MM }
        // The step covering right now: the first that hasn't ended yet.
        val current = slots.indexOfFirst { it.end.isAfter(now) }
        if (current == -1) return null
        if (wet(slots[current])) return null
        // Rain that just stopped is more likely to be a gap in it than a new start.
        if (current > 0 && wet(slots[current - 1])) return null
        val horizon = now.plusMinutes(SOON_LOOKAHEAD_MIN.toLong())
        for (i in current + 1 until slots.size) {
            val slot = slots[i]
            val start = slot.end.minusMinutes(15)
            if (start.isAfter(horizon)) return null
            if (!wet(slot)) continue
            val lasts = wet(slots.getOrNull(i + 1)) || (slot.mm ?: 0.0) >= SOON_LONE_MM
            if (!lasts) continue
            val firstHour = slots.subList(i, minOf(slots.size, i + 4))
            val peak = firstHour.maxOf { it.mm ?: 0.0 }
            val away = java.time.Duration.between(now, start).toMinutes().coerceAtLeast(0)
            return SoonRain(start, away, peak, firstHour.filter { wet(it) }.maxOf { it.kind })
        }
        return null
    }

    /** Nothing falling, just past or due in the next hour: a notice still up was wrong. */
    fun soonFizzled(slots: List<Slot>, now: LocalDateTime): Boolean {
        val current = slots.indexOfFirst { it.end.isAfter(now) }
        if (current == -1) return false
        val near = slots.subList(maxOf(0, current - 1), minOf(slots.size, current + 5))
        return near.none { (it.mm ?: 0.0) >= SOON_WET_MM }
    }

    /** Whether it is heavy enough for Settings' "Amount". Snow measures far less water. */
    fun soonMeets(soon: SoonRain, level: String): Boolean {
        val snow = soon.kind == Kind.SNOW
        return when (level) {
            LEVEL_MODERATE -> soon.kind.severe || soon.mm >= if (snow) 0.25 else 0.5
            LEVEL_STORMS -> soon.kind.severe || soon.mm >= if (snow) 0.6 else 2.0
            else -> true
        }
    }

    /** Whether [next] is new news, given the start last notified about. */
    fun soonIsNew(priorStart: LocalDateTime?, next: LocalDateTime): Boolean =
        priorStart == null ||
            kotlin.math.abs(java.time.Duration.between(priorStart, next).toMinutes()) >= SOON_SAME_START_MIN

    /** Heavy in 15 minutes. For snow that is about an inch of it an hour, as in SettledForecast. */
    private fun heavyMm(kind: Kind) = if (kind == Kind.SNOW) 0.9 else 2.0

    /** How hard, by the heaviest 15 minutes in its first hour (mm). */
    fun soonIntensity(mm: Double, kind: Kind = Kind.RAIN): String = when {
        mm >= heavyMm(kind) -> "Heavy"
        mm >= 0.5 -> "Moderate"
        else -> "Light"
    }

    /** Heavy rain or snow, ice and thunder may notify in quiet hours, as in the hourly rules. */
    fun soonBypassesQuiet(soon: SoonRain): Boolean = soon.mm >= 2.0 || soon.kind.severe

    fun soonTitle(soon: SoonRain): String = "${soon.kind.title} Around ${clockMinute(soon.start)}"

    /** @param stormsLater the hourly forecast has thunderstorms in the same spell. */
    fun soonBody(soon: SoonRain, stormsLater: Boolean): String = buildString {
        append(soonIntensity(soon.mm, soon.kind))
        append(when (soon.kind) { Kind.SNOW -> " snow"; Kind.ICE -> " freezing rain"; else -> " rain" })
        append(" in its first hour, by the latest 15-minute forecast.")
        if (stormsLater && soon.kind != Kind.STORM) append(" Thunderstorms are possible too.")
    }

    /** 14:05 -> "2:05 PM". */
    fun clockMinute(time: LocalDateTime): String {
        val h = time.hour
        val h12 = if (h % 12 == 0) 12 else h % 12
        return "%d:%02d %s".format(Locale.US, h12, time.minute, if (h < 12) "AM" else "PM")
    }

    // ---- The graph in an expanded rain notification ----

    /** @param height 0 to 1. @param level 0 a slight chance only, 1 light, 2 moderate, 3 heavy. */
    data class Bar(val start: LocalDateTime, val height: Float, val level: Int)

    /** An hour's color by what is forecast to fall ([severity] 0 is nothing). */
    fun barLevel(severity: Int): Int = when {
        severity <= 0 -> 0
        severity < 45 -> 1
        severity < 60 -> 2
        else -> 3
    }

    /** The nowcast from [now] on, against 2 mm in 15 minutes (heavy) or its own peak. */
    fun soonBars(slots: List<Slot>, now: LocalDateTime): List<Bar> {
        val ahead = slots.filter { it.end.isAfter(now) }
        val top = maxOf(2.0, ahead.maxOfOrNull { it.mm ?: 0.0 } ?: 0.0)
        return ahead.map {
            val mm = it.mm ?: 0.0
            val level = if (mm >= heavyMm(it.kind)) 3 else if (mm >= 0.5) 2 else 1
            // The lightest rain that counts still has to be visible.
            val height = if (mm < SOON_WET_MM) 0f else maxOf(0.08f, (mm / top).toFloat())
            Bar(it.end.minusMinutes(15), height, level)
        }
    }

    // ---- Freeze, heat, wind and air quality ----

    const val FREEZE_F = 32.0
    const val HEAT_FEELS_F = 100.0
    const val WIND_GUST_MPH = 45.0
    const val BAD_AQI = 101.0

    /** The first freeze is the first in this many days, which works in either hemisphere. */
    const val FREEZE_LOOKBACK_DAYS = 60

    /** A forecast freeze that didn't happen shouldn't silence the real one for long. */
    const val FREEZE_GAP_HOURS = 14 * 24L

    /** Hours in a row past a threshold; [end] is the hour after the last. */
    data class Stretch(
        val start: LocalDateTime,
        val end: LocalDateTime,
        val peakAt: LocalDateTime,
        val peak: Double,
    )

    /**
     * The first stretch at or past [threshold] in the next [within] hours, or null.
     * @param below look for values at or under the threshold instead.
     */
    fun stretch(
        hours: List<Pair<LocalDateTime, Double?>>,
        now: LocalDateTime,
        threshold: Double,
        within: Long = 24,
        below: Boolean = false,
    ): Stretch? {
        val past = { v: Double? -> v != null && if (below) v <= threshold else v >= threshold }
        val ahead = hours.filter { it.first.plusHours(1).isAfter(now) && it.first.isBefore(now.plusHours(within)) }
        val run = ahead.dropWhile { !past(it.second) }.takeWhile { past(it.second) }
        if (run.isEmpty()) return null
        val worst = if (below) run.minByOrNull { it.second!! }!! else run.maxByOrNull { it.second!! }!!
        return Stretch(run.first().first, run.last().first.plusHours(1), worst.first, worst.second!!)
    }

    /** A stretch this soon after the last one notified is the same weather. */
    const val STRETCH_GAP_HOURS = 6L

    fun stretchIsNew(lastEnd: LocalDateTime?, next: Stretch, gapHours: Long = STRETCH_GAP_HOURS): Boolean =
        lastEnd == null || !next.start.isBefore(lastEnd.plusHours(gapHours))

    fun freezeBody(low: String, at: LocalDateTime): String =
        "Down to $low around ${clock(at.hour)}. Cover tender plants and bring pets inside."

    fun heatBody(feels: String, at: LocalDateTime): String =
        "Feels like up to $feels around ${clock(at.hour)}. Drink water and take breaks from the heat."

    fun windBody(gust: String, at: LocalDateTime): String =
        "Gusts up to $gust, strongest around ${clock(at.hour)}. Secure anything loose outside."

    fun airBody(aqi: Int, at: LocalDateTime): String {
        val who = when {
            aqi > 300 -> "Hazardous: stay indoors"
            aqi > 200 -> "Very unhealthy: avoid being active outside"
            aqi > 150 -> "Unhealthy: cut back on time outside"
            else -> "Unhealthy for sensitive groups: take it easier outside"
        }
        return "Air quality index up to $aqi around ${clock(at.hour)}. $who."
    }

    // ---- What to wear (the same bands and wording as OUTFITS in src/utils/briefing.js) ----

    private val OUTFITS = listOf(
        100.0 to "Stay cool, drink water",
        90.0 to "T-shirt and shorts",
        80.0 to "T-shirt weather",
        70.0 to "Light clothes",
        60.0 to "Light layers",
        50.0 to "Light jacket",
        40.0 to "Warm jacket",
        30.0 to "Coat and layers",
        20.0 to "Heavy layers",
        10.0 to "Heavy layers, hat and gloves",
        Double.NEGATIVE_INFINITY to "Warmest layers, limit time outside",
    )

    /** Index into the bands, warmest first, for a feels-like temperature in °F. */
    fun outfitRank(feels: Double): Int = OUTFITS.indexOfFirst { feels >= it.first }

    fun outfitBand(feels: Double): String = OUTFITS[outfitRank(feels)].second

    /**
     * What to wear for a day, as the Briefing card says it: the morning first and named as
     * such, then what changes later if it changes a lot, then an umbrella or boots.
     * "Light layers in the morning, coat and layers by the evening, bring an umbrella"
     * @param accessory "umbrella", "boots" or null
     * @param sure whether that rain or snow is likely, or only possible
     */
    fun outfitText(
        morningFeels: Double?,
        afternoonFeels: Double?,
        eveningFeels: Double?,
        accessory: String?,
        sure: Boolean,
    ): String? {
        if (morningFeels == null || morningFeels.isNaN()) return null
        val base = outfitRank(morningFeels)
        val lower = { s: String -> s.replaceFirstChar { it.lowercase() } }
        var text = OUTFITS[base].second
        val later = afternoonFeels?.takeUnless { it.isNaN() }?.let { outfitRank(it) }
        val evening = eveningFeels?.takeUnless { it.isNaN() }?.let { outfitRank(it) }
        if (later != null && base - later >= 2) {
            text = "$text in the morning, ${lower(OUTFITS[later].second)} by the afternoon"
        } else if (evening != null && evening - base >= 2) {
            text = "$text in the morning, ${lower(OUTFITS[evening].second)} by the evening"
        }
        text += when (accessory) {
            "boots" -> if (sure) ", wear boots" else ", boots just in case"
            "umbrella" -> if (sure) ", bring an umbrella" else ", an umbrella just in case"
            else -> ""
        }
        return text
    }

    // ---- Tomorrow's summary ----

    /** " with rain", or " with a 30% chance of rain" when that is all it is. */
    fun tomorrowWet(noun: String, prob: Int?): String =
        if (prob == null || prob >= MIN_LIGHT_PROB) " with $noun"
        else " with ${if (prob == 8 || prob == 11 || prob == 18) "an" else "a"} $prob% chance of $noun"

    /** Minutes after midnight; 6 PM unless the person picks another time. */
    const val DEFAULT_SUMMARY_AT = 18 * 60

    /** How late a delayed run may still send the summary. */
    const val SUMMARY_GRACE_MIN = 180

    /** A run booked for the summary may wake a little early; the hourly fallback may not. */
    const val SUMMARY_EARLY_MIN = 5

    fun clampSummaryAt(minutes: Int): Int = minutes.coerceIn(0, 24 * 60 - 1)

    fun summaryDue(nowMinute: Int, summaryAt: Int, early: Int = 0): Boolean =
        nowMinute >= summaryAt - early && nowMinute < summaryAt + SUMMARY_GRACE_MIN

    /** Seconds from [now] to the next [summaryAt]; always in the future. */
    fun secondsUntil(now: LocalTime, summaryAt: Int): Long {
        var delay = summaryAt * 60L - now.toSecondOfDay()
        if (delay <= 0) delay += 24 * 60 * 60
        return delay
    }
}
