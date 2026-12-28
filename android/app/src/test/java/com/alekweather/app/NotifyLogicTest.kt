package com.alekweather.app

import com.alekweather.app.NotifyLogic.RainEvent
import java.time.LocalDateTime
import java.time.LocalTime
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class NotifyLogicTest {

    private fun at(day: Int, hour: Int) = LocalDateTime.of(2026, 12, day, hour, 0)

    // ---- Quiet hours ----

    @Test fun quietHoursRunFromTenAtNightToSevenInTheMorning() {
        assertTrue(NotifyLogic.inQuietHours(22 * 60))
        assertTrue(NotifyLogic.inQuietHours(3 * 60))
        assertTrue(NotifyLogic.inQuietHours(6 * 60))
        assertFalse(NotifyLogic.inQuietHours(7 * 60))
        assertFalse(NotifyLogic.inQuietHours(21 * 60))
    }

    @Test fun quietHoursCanBeMovedAndNeedNotSpanMidnight() {
        assertTrue(NotifyLogic.inQuietHours(23 * 60 + 30, 23 * 60 + 30, 6 * 60))
        assertFalse(NotifyLogic.inQuietHours(23 * 60 + 29, 23 * 60 + 30, 6 * 60))
        assertTrue(NotifyLogic.inQuietHours(3 * 60, 60, 9 * 60))
        assertFalse(NotifyLogic.inQuietHours(23 * 60, 60, 9 * 60))
        assertFalse(NotifyLogic.inQuietHours(60, 60, 60))
    }

    @Test fun inPolygonMindsTheHoles() {
        val square = { a: Double, b: Double -> listOf(a to a, b to a, b to b, a to b, a to a) }
        val rings = listOf(square(0.0, 10.0), square(4.0, 6.0))
        assertTrue(NotifyLogic.inPolygon(rings, 2.0, 2.0))
        assertFalse(NotifyLogic.inPolygon(rings, 5.0, 5.0))
        assertFalse(NotifyLogic.inPolygon(rings, 12.0, 5.0))
        assertFalse(NotifyLogic.inPolygon(emptyList(), 5.0, 5.0))
    }

    // ---- Alerts ----

    @Test fun alertRankFollowsNwsSeverity() {
        assertEquals(4, NotifyLogic.alertRank("Extreme"))
        assertEquals(3, NotifyLogic.alertRank("severe"))
        assertEquals(2, NotifyLogic.alertRank("Moderate"))
        assertEquals(1, NotifyLogic.alertRank("Minor"))
        assertEquals(0, NotifyLogic.alertRank("Unknown"))
        assertEquals(0, NotifyLogic.alertRank(null))
    }

    @Test fun onlySevereAndExtremeAlertsAreUrgent() {
        assertTrue(NotifyLogic.isUrgentAlert(NotifyLogic.alertRank("Severe")))
        assertTrue(NotifyLogic.isUrgentAlert(NotifyLogic.alertRank("Extreme")))
        assertFalse(NotifyLogic.isUrgentAlert(NotifyLogic.alertRank("Moderate")))
    }

    @Test fun anExtensionReplacesQuietlyButAnUpgradeIsNews() {
        assertFalse(NotifyLogic.alertUpdateIsNews("Winter Storm Warning", 3, "Winter Storm Warning", 3))
        assertFalse(NotifyLogic.alertUpdateIsNews("Winter Storm Warning", 3, "winter storm warning", 2))
        assertTrue(NotifyLogic.alertUpdateIsNews("Winter Storm Watch", 2, "Winter Storm Warning", 2))
        assertTrue(NotifyLogic.alertUpdateIsNews("Flood Advisory", 1, "Flood Advisory", 2))
        assertTrue(NotifyLogic.alertUpdateIsNews(null, 0, "Flood Advisory", 1))
    }

    @Test fun epochMillisReadsNwsTimestamps() {
        assertEquals(1_796_684_400_000L, NotifyLogic.epochMillis("2026-12-07T18:00:00-05:00"))
        assertNull(NotifyLogic.epochMillis(""))
        assertNull(NotifyLogic.epochMillis("null"))
        assertNull(NotifyLogic.epochMillis("tomorrow evening"))
    }

    // ---- Rain: how likely ----

    @Test fun lightStuffNeedsADecentChance() {
        // Light Drizzle (18) at 12% is noise; at 40% it's worth a mention.
        assertFalse(NotifyLogic.likelyEnough(18, 12))
        assertTrue(NotifyLogic.likelyEnough(18, 40))
        // Rain and heavier notify whatever the chance.
        assertTrue(NotifyLogic.likelyEnough(NotifyLogic.RAIN_SEVERITY, 10))
        // No probabilities at all: the weather code decides.
        assertTrue(NotifyLogic.likelyEnough(18, null))
    }

    // ---- Rain: same spell or a new one ----

    @Test fun theFirstSpellNotifies() {
        val next = RainEvent(at(7, 14), at(7, 17), 46)
        assertEquals(true to next, NotifyLogic.rainDecision(null, next))
    }

    @Test fun theSameSpellStaysQuietAndKeepsItsWidestSpan() {
        val prior = RainEvent(at(7, 14), at(7, 17), 46)
        val (notify, remember) = NotifyLogic.rainDecision(prior, RainEvent(at(7, 15), at(7, 19), 25))
        assertFalse(notify)
        assertEquals(RainEvent(at(7, 14), at(7, 19), 46), remember)
    }

    @Test fun theSameSpellTurningWorseNotifiesAgain() {
        val prior = RainEvent(at(7, 14), at(7, 17), 46)
        val (notify, remember) = NotifyLogic.rainDecision(prior, RainEvent(at(7, 15), at(7, 17), 95))
        assertTrue(notify)
        assertEquals(95, remember.severity)
    }

    @Test fun aSecondSpellAfterADryGapNotifiesEvenIfNoWorse() {
        val morning = RainEvent(at(7, 8), at(7, 10), 46)
        // Ends 10 AM; two dry hours later it's a new spell.
        assertTrue(NotifyLogic.rainDecision(morning, RainEvent(at(7, 12), at(7, 14), 46)).first)
        // One dry hour is still the same spell.
        assertFalse(NotifyLogic.rainDecision(morning, RainEvent(at(7, 11), at(7, 13), 46)).first)
    }

    @Test fun aSpellMovedEarlierThanTheOneNotifiedIsNew() {
        val prior = RainEvent(at(7, 17), at(7, 19), 46)
        assertTrue(NotifyLogic.rainDecision(prior, RainEvent(at(7, 13), at(7, 15), 46)).first)
    }

    @Test fun rainEventsRoundTrip() {
        val event = RainEvent(at(7, 14), at(7, 17), 46)
        assertEquals(event, NotifyLogic.decodeRain(event.encode()))
        // The old once-a-day format reads as nothing remembered.
        assertNull(NotifyLogic.decodeRain("2026-12-07|46"))
        assertNull(NotifyLogic.decodeRain(null))
    }

    // ---- Rain: wording ----

    @Test fun clockWrapsPastMidnight() {
        assertEquals("3 PM", NotifyLogic.clock(15))
        assertEquals("12 AM", NotifyLogic.clock(24))
        assertEquals("1 AM", NotifyLogic.clock(25))
        assertEquals("12 PM", NotifyLogic.clock(12))
    }

    @Test fun rainTitlesUseTheClockSoTheyDontGoStale() {
        val event = RainEvent(at(7, 15), at(7, 18), 60)
        assertEquals("Heavy Rain at 3 PM", NotifyLogic.rainTitle("Heavy Rain", false, event, false))
        assertEquals("Heavy Rain Until 6 PM", NotifyLogic.rainTitle("Heavy Rain", true, event, false))
        assertEquals("Heavy Rain Past 6 PM", NotifyLogic.rainTitle("Heavy Rain", true, event, true))
    }

    @Test fun aSpellIsNamedByAllItsHours() {
        fun name(vararg codes: Int?, worst: Int = 65) = NotifyLogic.spellName(codes.toList(), worst, "Worst")
        assertEquals("Worst", name(65, 65, 61).label)
        assertEquals(NotifyLogic.SpellName("Rain", partlyHeavy = true), name(61, 65, null, 61))
        assertEquals("Snow Showers", name(85, 86, 85, worst = 86).label)
        assertEquals(NotifyLogic.SpellName("Rain", 3, "Snow", true), name(65, 63, null, 71, 71))
        assertEquals("Rain and Snow", name(61, 71, 61, worst = 71).label)
        assertEquals("Worst", name(61, 95, 71, worst = 95).label)
    }

    @Test fun rainThatTurnsToSnowSaysSo() {
        val event = RainEvent(at(7, 0), at(7, 13), 60)
        val turn = at(7, 4) to "Snow"
        assertEquals("Rain at 12 AM, Then Snow", NotifyLogic.rainTitle("Rain", false, event, false, turn))
        assertEquals("Rain Until 4 AM, Then Snow", NotifyLogic.rainTitle("Rain", true, event, false, turn))
        assertEquals(
            "Starts around 12 AM and ends around 1 PM. Turns to snow around 4 AM.",
            NotifyLogic.rainBody(false, event, false, null, null, turn),
        )
    }

    @Test fun rainBodySaysWhenAndHowLikely() {
        val event = RainEvent(at(7, 15), at(7, 21), 60)
        assertEquals(
            "Starts around 3 PM and ends around 9 PM. Heaviest around 6 PM. Chance peaks at 70%.",
            NotifyLogic.rainBody(false, event, false, at(7, 18), 70),
        )
        assertEquals("Expected to last past 9 PM.", NotifyLogic.rainBody(true, event, true, null, 95))
        assertEquals("Expected to end around 9 PM.", NotifyLogic.rainBody(true, event, false, null, null))
    }

    @Test fun rainAndSoonKnowTheyAreTheSameRain() {
        val event = RainEvent(at(7, 15), at(7, 18), 46)
        assertTrue(NotifyLogic.sameRain(event, at(7, 14).plusMinutes(30)))
        assertTrue(NotifyLogic.sameRain(event, at(7, 16)))
        assertFalse(NotifyLogic.sameRain(event, at(7, 18)))
        assertFalse(NotifyLogic.sameRain(event, at(7, 13)))
        assertFalse(NotifyLogic.sameRain(event, null))
    }

    @Test fun rainAmountSetsTheLeastSeverity() {
        assertEquals(0, NotifyLogic.minSeverity("any"))
        assertTrue(NotifyLogic.RAIN_SEVERITY >= NotifyLogic.minSeverity("moderate"))
        assertTrue(NotifyLogic.RAIN_SEVERITY < NotifyLogic.minSeverity("storms"))
        assertEquals(0, NotifyLogic.minSeverity("something else"))
    }

    // ---- Alerts: wording ----

    private val nowInstant = java.time.Instant.parse("2026-12-22T15:00:00Z") // a Tuesday, 10 AM Eastern

    @Test fun alertWhenNamesTheDayOnlyWhenItIsNotToday() {
        assertEquals("Until 7 PM", NotifyLogic.alertWhen("2026-12-22T09:00:00-05:00", "2026-12-22T19:00:00-05:00", nowInstant))
        assertEquals("Until 1:15 AM Wednesday", NotifyLogic.alertWhen(null, "2026-12-23T01:15:00-05:00", nowInstant))
        assertEquals(
            "From 6 PM until 1 PM Wednesday",
            NotifyLogic.alertWhen("2026-12-22T18:00:00-05:00", "2026-12-23T13:00:00-05:00", nowInstant),
        )
        assertNull(NotifyLogic.alertWhen("2026-12-22T18:00:00-05:00", null, nowInstant))
    }

    @Test fun alertWhatReadsTheWhatSection() {
        val text = "* WHAT...Heavy snow expected. Total snow accumulations of 4 to\n6 inches.\n\n* WHERE...Portions of Maryland."
        assertEquals("Heavy snow expected. Total snow accumulations of 4 to 6 inches.", NotifyLogic.alertWhat(text))
        val single = "* WHAT...South winds 20 to 30 mph\n* WHERE...The Eastern Shore."
        assertEquals("South winds 20 to 30 mph.", NotifyLogic.alertWhat(single))
    }

    @Test fun alertWhatReadsAWarningsHazard() {
        val text = "At 245 PM EDT, a severe thunderstorm was located near Bowie.\n\nHAZARD...60 mph wind gusts and\nquarter size hail.\n\n" +
            "SOURCE...Radar indicated.\n\nIMPACT...Expect damage to roofs.\n\n* Locations impacted include"
        assertEquals("60 mph wind gusts and quarter size hail. Expect damage to roofs.", NotifyLogic.alertWhat(text))
        assertNull(NotifyLogic.alertWhat("Something without sections"))
        assertNull(NotifyLogic.alertWhat(null))
    }

    @Test fun alertBodyFallsBackToTheHeadline() {
        assertEquals("Until 7 PM. Snow.", NotifyLogic.alertBody("Until 7 PM", "Snow.", "Headline", null))
        assertEquals("Headline", NotifyLogic.alertBody("Until 7 PM", null, "Headline", "Kent"))
        assertEquals("Until 7 PM. Kent", NotifyLogic.alertBody("Until 7 PM", null, null, "Kent"))
        assertEquals("Snow.\n\nStay home.", NotifyLogic.alertExpanded("Snow.", "Stay\nhome.\n\nMore."))
    }

    @Test fun hazardPicksTheIcon() {
        assertEquals(NotifyLogic.Hazard.TORNADO, NotifyLogic.hazardOf("Tornado Watch"))
        assertEquals(NotifyLogic.Hazard.FREEZE, NotifyLogic.hazardOf("Wind Chill Advisory"))
        assertEquals(NotifyLogic.Hazard.WIND, NotifyLogic.hazardOf("High Wind Warning"))
        assertEquals(NotifyLogic.Hazard.FLOOD, NotifyLogic.hazardOf("Flash Flood Warning"))
        assertEquals(NotifyLogic.Hazard.OTHER, NotifyLogic.hazardOf("Public Safety Notice"))
    }

    // ---- Freeze, heat, wind, air ----

    @Test fun stretchFindsTheFirstRunAndItsWorstHour() {
        val hours = (0..23).map { at(7, it) to if (it in 13..16) 100.0 + (it % 3) else 90.0 }
        val run = NotifyLogic.stretch(hours, at(7, 9), 100.0)!!
        assertEquals(at(7, 13), run.start)
        assertEquals(at(7, 17), run.end)
        assertEquals(at(7, 14), run.peakAt)
        assertEquals(102.0, run.peak, 0.001)
        assertNull(NotifyLogic.stretch(hours, at(7, 17), 100.0))
    }

    @Test fun stretchLooksBelowForAFreeze() {
        val hours = (0..23).map { at(7, it) to if (it in 4..6) 30.0 - it else 40.0 }
        val run = NotifyLogic.stretch(hours, at(7, 0), 32.0, below = true)!!
        assertEquals(24.0, run.peak, 0.001)
        assertEquals(at(7, 6), run.peakAt)
    }

    @Test fun aContinuingStretchIsNotNews() {
        val run = NotifyLogic.Stretch(at(8, 1), at(8, 5), at(8, 2), 50.0)
        assertTrue(NotifyLogic.stretchIsNew(null, run))
        assertFalse(NotifyLogic.stretchIsNew(at(8, 0), run))
        assertTrue(NotifyLogic.stretchIsNew(at(7, 18), run))
    }

    // ---- What to wear (matches src/utils/briefing.test.js) ----

    @Test fun outfitBandsMatchTheBriefingCard() {
        assertEquals("T-shirt and shorts", NotifyLogic.outfitBand(92.0))
        assertEquals("Warm jacket", NotifyLogic.outfitBand(40.0))
        assertEquals("Coat and layers", NotifyLogic.outfitBand(39.0))
        assertEquals("Warmest layers, limit time outside", NotifyLogic.outfitBand(-5.0))
    }

    @Test fun outfitPacksForRainAndSnow() {
        assertEquals("Light layers, bring an umbrella", NotifyLogic.outfitText(68.0, 68.0, 68.0, "umbrella", true))
        assertEquals("Light layers, an umbrella just in case", NotifyLogic.outfitText(68.0, 68.0, 68.0, "umbrella", false))
        assertEquals("Heavy layers, wear boots", NotifyLogic.outfitText(25.0, 28.0, 24.0, "boots", true))
    }

    @Test fun outfitSaysWhenTheDayChangesALot() {
        assertEquals(
            "Coat and layers in the morning, light layers by the afternoon",
            NotifyLogic.outfitText(35.0, 60.0, 50.0, null, true),
        )
        assertEquals(
            "Light clothes in the morning, light jacket by the evening",
            NotifyLogic.outfitText(72.0, 75.0, 52.0, null, true),
        )
        assertNull(NotifyLogic.outfitText(null, 60.0, 50.0, null, true))
    }

    // ---- Tomorrow's summary ----

    @Test fun summaryIsDueFromItsTimeUntilTheGraceRunsOut() {
        val six = 18 * 60
        assertFalse(NotifyLogic.summaryDue(six - 1, six))
        assertTrue(NotifyLogic.summaryDue(six - 3, six, early = NotifyLogic.SUMMARY_EARLY_MIN))
        assertTrue(NotifyLogic.summaryDue(six, six))
        assertTrue(NotifyLogic.summaryDue(six + 179, six))
        assertFalse(NotifyLogic.summaryDue(six + 180, six))
    }

    @Test fun secondsUntilIsAlwaysAhead() {
        val six = 18 * 60
        assertEquals(30 * 60L, NotifyLogic.secondsUntil(LocalTime.of(17, 30), six))
        assertEquals(24 * 60 * 60L, NotifyLogic.secondsUntil(LocalTime.of(18, 0), six))
        assertEquals(23 * 60 * 60L, NotifyLogic.secondsUntil(LocalTime.of(19, 0), six))
    }

    @Test fun summaryTimeIsClampedToTheDay() {
        assertEquals(0, NotifyLogic.clampSummaryAt(-5))
        assertEquals(1439, NotifyLogic.clampSummaryAt(5000))
        assertEquals(1080, NotifyLogic.clampSummaryAt(1080))
    }

    // ---- How far ahead rain is announced ----

    @Test fun rainWaitsUntilItIsCloseEnough() {
        val storm = listOf(0, 0, 0, 95, 95)
        assertNull(NotifyLogic.rainPeak(storm, 0))
        assertEquals(3, NotifyLogic.rainPeak(storm, 30))
        assertEquals(2, NotifyLogic.rainPeak(storm.drop(1), 0))
        assertNull(NotifyLogic.rainPeak(listOf(0, 0, 0, 0), 0))
    }

    @Test fun rainPeakLooksAtTheWholeSpellButHoldsBackSevere() {
        assertEquals(5, NotifyLogic.rainPeak(listOf(0, 25, 25, 25, 25, 60), 0))
        assertEquals(1, NotifyLogic.rainPeak(listOf(0, 25, 25, 25, 25, 95), 0))
        // A later spell doesn't hide the near one.
        assertEquals(1, NotifyLogic.rainPeak(listOf(0, 25, 0, 0, 0, 0, 60), 0))
    }

    // ---- Rain starting soon ----

    /** Slots every 15 minutes ending at 14:00, 14:15, ...; values are mm. */
    private fun slots(vararg mm: Double?, kind: NotifyLogic.Kind = NotifyLogic.Kind.RAIN) = mm.mapIndexed { i, v ->
        NotifyLogic.Slot(LocalDateTime.of(2026, 12, 18, 14, 0).plusMinutes(15L * i), v, kind)
    }

    private val now = LocalDateTime.of(2026, 12, 18, 14, 5)

    @Test fun soonFindsRainAfterADrySpell() {
        // 14:00 past, 14:15 now (dry), 14:30 dry, 14:45 wet (starts 14:30), 15:00 wet.
        val soon = NotifyLogic.soonRain(slots(0.0, 0.0, 0.0, 0.4, 0.8), now)!!
        assertEquals(LocalDateTime.of(2026, 12, 18, 14, 30), soon.start)
        assertEquals(25L, soon.minutesAway)
        assertEquals(0.8, soon.mm, 0.0001)
        assertEquals(NotifyLogic.Kind.RAIN, soon.kind)
    }

    @Test fun soonIgnoresRainAlreadyFalling() {
        assertNull(NotifyLogic.soonRain(slots(0.0, 0.5, 0.5, 0.5), now))
    }

    @Test fun soonIgnoresAGapRightAfterRain() {
        assertNull(NotifyLogic.soonRain(slots(0.6, 0.0, 0.5, 0.5), now))
    }

    @Test fun soonIgnoresALoneTrace() {
        assertNull(NotifyLogic.soonRain(slots(0.0, 0.0, 0.15, 0.0, 0.0, 0.0), now))
    }

    @Test fun soonCountsALoneHeavyStep() {
        assertTrue(NotifyLogic.soonRain(slots(0.0, 0.0, 0.0, 1.2, 0.0), now) != null)
    }

    @Test fun soonLooksOnlyTwoHoursAhead() {
        // First wet step ends at 16:30, so it starts at 16:15: more than 2 hours from 14:05.
        val wetLate = slots(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.5, 0.5)
        assertNull(NotifyLogic.soonRain(wetLate, now))
    }

    @Test fun soonCarriesSnow() {
        assertEquals(
            NotifyLogic.Kind.SNOW,
            NotifyLogic.soonRain(slots(0.0, 0.0, 0.4, 0.4, kind = NotifyLogic.Kind.SNOW), now)!!.kind,
        )
    }

    @Test fun soonIsNewOnlyForADifferentStart() {
        val start = LocalDateTime.of(2026, 12, 18, 14, 30)
        assertTrue(NotifyLogic.soonIsNew(null, start))
        assertFalse(NotifyLogic.soonIsNew(start.minusMinutes(30), start))
        assertTrue(NotifyLogic.soonIsNew(start.minusHours(2), start))
    }

    @Test fun soonWording() {
        val soon = NotifyLogic.SoonRain(LocalDateTime.of(2026, 12, 18, 14, 30), 23, 0.8, NotifyLogic.Kind.RAIN)
        assertEquals("Rain Around 2:30 PM", NotifyLogic.soonTitle(soon))
        assertEquals(
            "Moderate rain in its first hour, by the latest 15-minute forecast.",
            NotifyLogic.soonBody(soon, stormsLater = false),
        )
        assertEquals("Snow Around 2:30 PM", NotifyLogic.soonTitle(soon.copy(kind = NotifyLogic.Kind.SNOW)))
    }

    @Test fun soonFizzlesOnlyWhenTheNextHourIsDry() {
        assertTrue(NotifyLogic.soonFizzled(slots(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.5), now))
        assertFalse(NotifyLogic.soonFizzled(slots(0.0, 0.0, 0.0, 0.5), now))
        assertFalse(NotifyLogic.soonFizzled(slots(0.0, 0.5, 0.0, 0.0), now))
        // No data says nothing.
        assertFalse(NotifyLogic.soonFizzled(emptyList(), now))
    }

    @Test fun aSmallChanceIsOnlyPossible() {
        assertTrue(NotifyLogic.onlyPossible(20))
        assertFalse(NotifyLogic.onlyPossible(40))
        assertFalse(NotifyLogic.onlyPossible(null))
        // Quiet hours hold it back, and it's news again once likely.
        val maybe = NotifyLogic.spellSeverity(95, true)
        assertTrue(maybe < NotifyLogic.QUIET_BYPASS_SEVERITY)
        assertTrue(NotifyLogic.spellSeverity(95, false) > maybe)
        assertEquals(25, NotifyLogic.spellSeverity(25, true))
        val event = NotifyLogic.RainEvent(now, now.plusHours(3), maybe)
        assertTrue(NotifyLogic.rainBody(false, event, false, null, 20, unsure = true).startsWith("Could start around"))
        assertTrue(NotifyLogic.rainBody(false, event, false, null, 20, unsure = true).contains(" and end around"))
    }

    @Test fun tomorrowSaysHowLikelyRainIs() {
        assertEquals(" with rain", NotifyLogic.tomorrowWet("rain", 40))
        assertEquals(" with a 30% chance of rain", NotifyLogic.tomorrowWet("rain", 30))
        assertEquals(" with an 18% chance of snow", NotifyLogic.tomorrowWet("snow", 18))
        assertEquals(" with snow", NotifyLogic.tomorrowWet("snow", null))
    }

    @Test fun snowIsHeavyAtLessWater() {
        assertEquals("Heavy", NotifyLogic.soonIntensity(1.0, NotifyLogic.Kind.SNOW))
        assertEquals("Moderate", NotifyLogic.soonIntensity(1.0))
        val ice = NotifyLogic.SoonRain(now, 10, 0.3, NotifyLogic.Kind.ICE)
        assertTrue(NotifyLogic.soonBody(ice, stormsLater = false).startsWith("Light freezing rain"))
    }

    @Test fun soonFollowsTheAmountSetting() {
        val soon = NotifyLogic.SoonRain(now, 10, 0.3, NotifyLogic.Kind.RAIN)
        assertTrue(NotifyLogic.soonMeets(soon, "any"))
        assertFalse(NotifyLogic.soonMeets(soon, "moderate"))
        assertTrue(NotifyLogic.soonMeets(soon.copy(kind = NotifyLogic.Kind.SNOW), "moderate"))
        assertTrue(NotifyLogic.soonMeets(soon.copy(kind = NotifyLogic.Kind.STORM), "storms"))
        assertTrue(NotifyLogic.soonMeets(soon.copy(mm = 2.5), "storms"))
    }

    @Test fun soonBarsKeepLightRainVisible() {
        val bars = NotifyLogic.soonBars(slots(0.0, 0.0, 0.1, 4.0), now)
        assertEquals(3, bars.size)
        assertEquals(0f, bars[0].height)
        assertEquals(0.08f, bars[1].height)
        assertEquals(1f, bars[2].height)
        assertEquals(3, bars[2].level)
    }
}
