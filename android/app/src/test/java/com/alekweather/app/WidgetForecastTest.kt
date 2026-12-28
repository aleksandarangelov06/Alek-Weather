package com.alekweather.app

import com.alekweather.app.WidgetSnapshot.Hour
import java.time.LocalDateTime
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The widgets' port of forecastSource.js, rainCheck.js and startOfHourCodes. */
class WidgetForecastTest {

    @Test fun onlyKnownSourcesHaveAModel() {
        assertEquals("ecmwf", ForecastSource.valid("ecmwf"))
        assertEquals("ecmwf_ifs", ForecastSource.model("ecmwf"))
        assertEquals(ForecastSource.AUTO, ForecastSource.valid("nonsense"))
        assertEquals(ForecastSource.AUTO, ForecastSource.valid(null))
        assertNull(ForecastSource.model(ForecastSource.AUTO))
    }

    @Test fun rowsMatchByTimeAndNeedATemperature() {
        val rows = ForecastSource.matchRows(listOf("a", "b", "c", "d"), listOf("b", "c", "a")) { it != 1 }
        assertEquals(listOf(2, 0, null, null), rows)
    }

    @Test fun rainMovesToTheStartOfItsHourAndTheSkyStays() {
        assertEquals(listOf(1, 61, 2, 3), ForecastSource.shiftCodes(listOf(1, 2, 61, 3)).let { listOf(it[0], it[1], 2, it[3]) })
        // The hour that ended wet is dry from here on.
        assertEquals(listOf(61, 3, 3), ForecastSource.shiftCodes(listOf(0, 61, 3)))
        assertEquals(listOf(0, 1, 2), ForecastSource.shiftCodes(listOf(0, 1, 2)))
        assertEquals(listOf(20, 80, 80), ForecastSource.shiftPops(listOf(5, 20, 80)))
    }

    @Test fun lightRainNeedsTwoModels() {
        assertTrue(ForecastSource.outvoted(listOf(0.0, 0.0, 0.0, 0.0, 0.2)))
        assertFalse(ForecastSource.outvoted(listOf(0.0, 0.0, 0.0, 0.01, 0.2)))
        // One that didn't answer might have rain.
        assertFalse(ForecastSource.outvoted(listOf(0.0, 0.0, 0.0, null, 0.2)))
    }

    @Test fun onlyUnlikelyLightRainPastTheNowcastIsDoubted() {
        val now = LocalDateTime.of(2026, 12, 24, 13, 20)
        fun doubted(hour: String, code: Int = 61, pop: Int? = 30, alerts: List<ForecastSource.Span> = emptyList()) =
            ForecastSource.doubtful("2026-12-24T$hour", now, code, pop, alerts)
        assertTrue(doubted("16:00"))
        assertFalse(doubted("15:00"))
        assertFalse(doubted("16:00", pop = 50))
        assertFalse(doubted("16:00", pop = null))
        assertFalse(doubted("16:00", code = 63))
        assertFalse(doubted("16:00", code = 71))
        val alert = ForecastSource.Span("2026-12-24T15:00", "2026-12-24T17:00")
        assertFalse(doubted("17:00", alerts = listOf(alert)))
        assertTrue(doubted("18:00", alerts = listOf(alert)))
        assertFalse(doubted("18:00", alerts = listOf(ForecastSource.Span("2026-12-24T15:00", null))))
    }

    @Test fun aBandNeverSkipsAnHourOfRain() {
        val hours = listOf(2, 61, 2, 3, 3, 1, 0).map { Hour("", 50.0, it, true, null) }
        assertEquals(
            listOf(SkyBand.PARTLY, SkyBand.RAIN, SkyBand.CLOUDY, SkyBand.SUNNY),
            SkyBand.forPoints(hours, 4),
        )
    }

    @Test fun anOldForecastSaysHowOld() {
        assertEquals("2 hours old", WidgetSnapshot.ageLabel(91))
        assertEquals("5 hours old", WidgetSnapshot.ageLabel(300))
        assertEquals("2 days old", WidgetSnapshot.ageLabel(48 * 60))
    }

    @Test fun theSunBarFillsFromSunriseToSunset() {
        val day = LocalDateTime.of(2026, 12, 24, 0, 0)
        val sun = WidgetSnapshot.SunDay(day.withHour(7), day.withHour(17))
        assertEquals(0f, sun.progress(day.withHour(5)), 0f)
        assertEquals(0.5f, sun.progress(day.withHour(12)), 0.001f)
        assertEquals(1f, sun.progress(day.withHour(20)), 0f)
    }

    @Test fun aDayRunsFromItsHoursAndTheTemperatureNow() {
        val hours = List(24) { 40.0 + it }
        assertEquals(63.0 to 40.0, ForecastSource.dayRange(hours, listOf(99.0, 1.0), null))
        assertEquals(63.0 to 38.0, ForecastSource.dayRange(hours, emptyList(), 38.0))
        assertEquals(99.0 to 1.0, ForecastSource.dayRange(hours.take(5), listOf(99.0, 1.0), 50.0))
        assertNull(ForecastSource.dayRange(hours.take(5), listOf(99.0), null))
    }

    @Test fun nwsWindIsReadFromItsWords() {
        assertEquals(10.0, NwsForecast.windMph("10 mph")!!, 0.0)
        assertEquals(15.0, NwsForecast.windMph("10 to 15 mph")!!, 0.0)
        assertNull(NwsForecast.windMph(""))
    }

    @Test fun aStationSaysWhatFallsUntilItsReportIsOld() {
        val rain = listOf(StationWeather.Weather("rain", "light"))
        assertEquals(61, StationWeather.codeAt(10, rain, ""))
        assertNull(StationWeather.codeAt(60, rain, ""))
        assertEquals(75, StationWeather.codeAt(60, emptyList(), "Heavy Snow"))
        assertEquals(95, StationWeather.codeAt(10, listOf(StationWeather.Weather("thunderstorms", null)), "Thunderstorm"))
        val hail = listOf(StationWeather.Weather("thunderstorms", null), StationWeather.Weather("hail", null))
        assertEquals(97, StationWeather.codeAt(10, hail, ""))
        assertEquals(95, StationWeather.codeAt(20, hail, ""))
        assertTrue(StationWeather.isDry(20, emptyList(), "Mostly Cloudy"))
        assertFalse(StationWeather.isDry(20, emptyList(), ""))
        assertFalse(StationWeather.isDry(90, emptyList(), "Clear"))
        assertFalse(StationWeather.isDry(20, rain, ""))
    }

    @Test fun rainIsNamedByHowMuchFalls() {
        assertEquals(61, SettledForecast.codeForRain(61, 0.05))
        assertEquals(65, SettledForecast.codeForRain(61, 0.4))
        assertEquals(81, SettledForecast.codeForRain(80, 0.4))
        assertEquals(65, SettledForecast.codeForRain(65, 0.0))
        assertEquals(71, SettledForecast.codeForRain(71, 0.4))
    }

    @Test fun snowIsNamedByHowMuchFalls() {
        assertEquals(71, SettledForecast.codeForSnow(71, 0.2))
        assertEquals(73, SettledForecast.codeForSnow(71, 0.6))
        assertEquals(75, SettledForecast.codeForSnow(71, 2.0))
        assertEquals(86, SettledForecast.codeForSnow(85, 1.2))
        assertEquals(77, SettledForecast.codeForSnow(77, 2.0))
        assertEquals(61, SettledForecast.codeForSnow(61, 2.0))
        assertEquals(75, SettledForecast.codeForRate(71, 0.05, sky = 3, snow = true))
    }

    @Test fun aVeryWetDayGetsTheHeavyCloud() {
        assertEquals(65, SettledForecast.dayIconCode(63, 0.4))
        assertEquals(61, SettledForecast.dayIconCode(61, 0.47))
        assertEquals(63, SettledForecast.dayIconCode(63, 0.2))
        assertEquals(63, SettledForecast.dayIconCode(63, null))
        assertEquals(95, SettledForecast.dayIconCode(95, 2.0))
    }

    @Test fun theNowcastSettlesTheWeatherNow() {
        assertEquals(2, SettledForecast.codeForRate(61, 0.0, sky = 2, snow = false))
        assertEquals(65, SettledForecast.codeForRate(61, 0.1, sky = 3, snow = false))
        assertEquals(71 + 2, SettledForecast.codeForRate(3, 0.03, sky = 3, snow = true))
        assertEquals(3, SettledForecast.codeForRate(3, 0.01, sky = 3, snow = false))
        assertEquals(45, SettledForecast.codeForRate(45, 0.1, sky = 3, snow = false))
    }

    @Test fun aMixAndABlizzardKeepTheirNames() {
        assertEquals(68, SettledForecast.codeForSnow(68, 1.0))
        assertTrue(ForecastSource.isWet(68) && ForecastSource.isWet(76))
        assertTrue(!ForecastSource.isWet(4))
        assertEquals("Rain and Snow", WeatherCodes.label(68))
        assertEquals("Blizzard", WeatherCodes.label(76))
        assertEquals("Haze", WeatherCodes.label(5))
    }
}
