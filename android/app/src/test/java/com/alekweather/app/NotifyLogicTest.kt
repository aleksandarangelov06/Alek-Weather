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
        assertTrue(NotifyLogic.inQuietHours(22))
        assertTrue(NotifyLogic.inQuietHours(3))
        assertTrue(NotifyLogic.inQuietHours(6))
        assertFalse(NotifyLogic.inQuietHours(7))
        assertFalse(NotifyLogic.inQuietHours(21))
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

    @Test fun titleSaysWhen() {
        assertEquals("Starting Now", NotifyLogic.whenTitle(0, "3 PM"))
        assertEquals("Within the Hour", NotifyLogic.whenTitle(1, "4 PM"))
        assertEquals("in 3 Hours", NotifyLogic.whenTitle(3, "6 PM"))
        assertEquals("at 8 PM", NotifyLogic.whenTitle(5, "8 PM"))
    }

    @Test fun bodySaysWhenAndHowLong() {
        assertEquals(
            "Heavy rain starting in about 2 hours, lasting about 3 hours. Chance peaks at 70%.",
            NotifyLogic.rainBody("Heavy Rain", 13, 2, 3, null, 70),
        )
        assertEquals(
            "Light snow starting now, continuing past 12 AM.",
            NotifyLogic.rainBody("Light Snow", 13, 0, 12, 11, 95),
        )
        assertEquals(
            "Drizzle starting around 6 PM, clearing within the hour.",
            NotifyLogic.rainBody("Drizzle", 13, 5, 1, null, null),
        )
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

    // ---- Rain starting soon ----

    /** Slots every 15 minutes ending at 14:00, 14:15, ...; values are mm. */
    private fun slots(vararg mm: Double?, snow: Boolean = false) = mm.mapIndexed { i, v ->
        NotifyLogic.Slot(LocalDateTime.of(2026, 12, 18, 14, 0).plusMinutes(15L * i), v, snow)
    }

    private val now = LocalDateTime.of(2026, 12, 18, 14, 5)

    @Test fun soonFindsRainAfterADrySpell() {
        // 14:00 past, 14:15 now (dry), 14:30 dry, 14:45 wet (starts 14:30), 15:00 wet.
        val soon = NotifyLogic.soonRain(slots(0.0, 0.0, 0.0, 0.4, 0.8), now)!!
        assertEquals(LocalDateTime.of(2026, 12, 18, 14, 30), soon.start)
        assertEquals(25L, soon.minutesAway)
        assertEquals(0.8, soon.mm, 0.0001)
        assertFalse(soon.snow)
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
        assertTrue(NotifyLogic.soonRain(slots(0.0, 0.0, 0.4, 0.4, snow = true), now)!!.snow)
    }

    @Test fun soonIsNewOnlyForADifferentStart() {
        val start = LocalDateTime.of(2026, 12, 18, 14, 30)
        assertTrue(NotifyLogic.soonIsNew(null, start))
        assertFalse(NotifyLogic.soonIsNew(start.minusMinutes(30), start))
        assertTrue(NotifyLogic.soonIsNew(start.minusHours(2), start))
    }

    @Test fun soonWording() {
        val soon = NotifyLogic.SoonRain(LocalDateTime.of(2026, 12, 18, 14, 30), 23, 0.8, false)
        assertEquals("Rain in 25 Minutes", NotifyLogic.soonTitle(soon))
        assertEquals(
            "Moderate rain should start around 2:30 PM, going by the next hour's forecast.",
            NotifyLogic.soonBody(soon, NotifyLogic.clockMinute(soon.start)),
        )
        assertEquals("Snow Starting Now", NotifyLogic.soonTitle(soon.copy(minutesAway = 2, snow = true)))
    }
}
