package com.alekweather.app

import java.time.LocalDateTime
import java.time.LocalTime
import java.time.OffsetDateTime
import java.time.format.DateTimeParseException
import java.util.Locale

/**
 * The decisions behind the weather notifications, free of Android and org.json so they
 * can be unit tested (see NotifyLogicTest). [WeatherCheckWorker] does the fetching and posting.
 */
object NotifyLogic {

    // ---- Quiet hours (the phone's own clock, not the place's) ----

    const val QUIET_HOUR_START = 22
    const val QUIET_HOUR_END = 7

    fun inQuietHours(hour: Int): Boolean = hour >= QUIET_HOUR_START || hour < QUIET_HOUR_END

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

    /** An ISO 8601 timestamp with offset ("2026-12-07T18:00:00-05:00") as epoch millis. */
    fun epochMillis(iso: String?): Long? {
        if (iso.isNullOrBlank() || iso == "null") return null
        return try {
            OffsetDateTime.parse(iso).toInstant().toEpochMilli()
        } catch (e: DateTimeParseException) {
            null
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

    /** [peakProb] is null when the forecast carried no probabilities. */
    fun likelyEnough(severity: Int, peakProb: Int?): Boolean =
        peakProb == null || severity >= RAIN_SEVERITY || peakProb >= MIN_LIGHT_PROB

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

    /** "Heavy Rain" + this = the notification title. */
    fun whenTitle(hoursAway: Int, clock: String): String = when {
        hoursAway <= 0 -> "Starting Now"
        hoursAway == 1 -> "Within the Hour"
        hoursAway <= 3 -> "in $hoursAway Hours"
        else -> "at $clock"
    }

    /** 15 -> "3 PM". Hours past 23 wrap, since they are offsets from now. */
    fun clock(hour: Int): String {
        val h = ((hour % 24) + 24) % 24
        val h12 = if (h % 12 == 0) 12 else h % 12
        return "$h12 ${if (h < 12) "AM" else "PM"}"
    }

    fun rainBody(
        label: String,
        nowHour: Int,
        startsIn: Int,
        hours: Int,
        openEndedAt: Int?,
        peakProb: Int?,
    ): String = buildString {
        append(label.lowercase(Locale.US).replaceFirstChar { it.uppercase() })
        append(' ')
        append(
            when {
                startsIn <= 0 -> "starting now"
                startsIn == 1 -> "starting within the hour"
                startsIn <= 3 -> "starting in about $startsIn hours"
                else -> "starting around ${clock(nowHour + startsIn)}"
            },
        )
        append(
            when {
                openEndedAt != null -> ", continuing past ${clock(nowHour + openEndedAt)}"
                hours <= 1 -> ", clearing within the hour"
                else -> ", lasting about $hours hours"
            },
        )
        append('.')
        if (peakProb != null && peakProb in 1 until CONFIDENT_PROB) append(" Chance peaks at $peakProb%.")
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

    /** One step of the nowcast: Open-Meteo's precipitation for the 15 minutes ending at [end]. */
    data class Slot(val end: LocalDateTime, val mm: Double?, val snow: Boolean)

    data class SoonRain(val start: LocalDateTime, val minutesAway: Long, val mm: Double, val snow: Boolean)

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
            val peak = (i until minOf(slots.size, i + 4)).maxOf { slots[it].mm ?: 0.0 }
            val away = java.time.Duration.between(now, start).toMinutes().coerceAtLeast(0)
            return SoonRain(start, away, peak, slot.snow || slots.getOrNull(i + 1)?.snow == true)
        }
        return null
    }

    /** Whether [next] is new news, given the start last notified about. */
    fun soonIsNew(priorStart: LocalDateTime?, next: LocalDateTime): Boolean =
        priorStart == null ||
            kotlin.math.abs(java.time.Duration.between(priorStart, next).toMinutes()) >= SOON_SAME_START_MIN

    /** How hard, by the heaviest 15 minutes in its first hour (mm). */
    fun soonIntensity(mm: Double): String = when {
        mm >= 2.0 -> "Heavy"
        mm >= 0.5 -> "Moderate"
        else -> "Light"
    }

    /** Heavy rain or snow may notify in quiet hours, as heavy precipitation does in the hourly rules. */
    fun soonBypassesQuiet(mm: Double): Boolean = mm >= 2.0

    fun soonTitle(soon: SoonRain): String {
        val what = if (soon.snow) "Snow" else "Rain"
        return when {
            soon.minutesAway < 5 -> "$what Starting Now"
            else -> "$what in ${roundToFive(soon.minutesAway)} Minutes"
        }
    }

    fun soonBody(soon: SoonRain, clock: String): String {
        val what = if (soon.snow) "snow" else "rain"
        val intensity = soonIntensity(soon.mm).lowercase(Locale.US)
        val lead = if (soon.minutesAway < 5) "${intensity.replaceFirstChar { it.uppercase() }} $what is starting"
        else "${intensity.replaceFirstChar { it.uppercase() }} $what should start around $clock"
        return "$lead, going by the next hour's forecast."
    }

    /** 13 -> 15, 7 -> 5; never 0, which reads as "now". */
    fun roundToFive(minutes: Long): Long = maxOf(5L, (minutes + 2) / 5 * 5)

    /** 14:05 -> "2:05 PM". */
    fun clockMinute(time: LocalDateTime): String {
        val h = time.hour
        val h12 = if (h % 12 == 0) 12 else h % 12
        return "%d:%02d %s".format(Locale.US, h12, time.minute, if (h < 12) "AM" else "PM")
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
