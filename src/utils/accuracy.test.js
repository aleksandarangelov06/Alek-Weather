import { describe, expect, it } from 'vitest'
import { getUVNote } from './conditions'
import { getMoonInfo } from './moon'
import { precipNote } from './precipNote'
import { rainSoon } from './rainSoon'
import { formatSpan, sunMinutes, sunTimes } from './sunTimes'
import { getUVLabel, getWeatherInfo, matchRainCodes, startOfHourCodes } from './weatherCodes'

const time = Array.from({ length: 25 }, (_, i) => new Date(Date.UTC(2026, 11, 27, i)).toISOString().slice(0, 16))
const fill = (v) => Array(25).fill(v)

describe('snow strength', () => {
  const named = (code, inches) => {
    const d = matchRainCodes({ hourly: { time, weather_code: fill(code), snowfall: fill(inches), precipitation: fill(inches / 7) }, daily: { time: ['2026-12-27'], weather_code: [code] } })
    return [d.hourly.weather_code[3], d.daily.weather_code[0]]
  }
  it('goes by how much falls, on the hours and the day', () => {
    expect(named(71, 0.2)).toEqual([71, 71])
    expect(named(71, 0.6)).toEqual([73, 73])
    expect(named(71, 2)).toEqual([75, 75])
    expect(named(85, 1.2)).toEqual([86, 86])
    expect(named(75, 0.1)).toEqual([75, 75])
  })
  it('keeps sleet and freezing rain', () => {
    expect(named(77, 2)).toEqual([77, 77])
    expect(named(67, 2)).toEqual([67, 67])
    expect(getWeatherInfo(77).label).toBe('Sleet')
  })
  it("reads the model's snow grains as light snow", () => {
    const d = startOfHourCodes({ current: { weather_code: 77 }, hourly: { weather_code: [77, 77] }, daily: { weather_code: [77] } })
    expect([d.current.weather_code, d.hourly.weather_code, d.daily.weather_code]).toEqual([71, [71, 71], [71]])
  })
})

it('gives a UV level that matches the number shown', () => {
  expect([2.4, 2.6, 5.4, 5.6, 7.4, 10.4, 10.6].map((v) => getUVLabel(v).label))
    .toEqual(['Low', 'Moderate', 'Moderate', 'High', 'High', 'Very High', 'Extreme'])
  expect(getUVNote(2.6)).toMatch(/^Moderate/)
})

describe('precipitation note', () => {
  const note = (code, pops, temp, liveCode = 3) => precipNote({
    hourly: { time, weather_code: fill(code), temperature_2m: fill(temp), precipitation_probability: pops },
    start: 0, liveCode, hour: (t) => t.slice(11, 16),
  })
  it('names what falls', () => {
    expect(note(71, fill(90), 25, 71)).toBe('Snow is falling now.')
    expect(note(71, fill(90), 25)).toBe('Snow likely this hour.')
    expect(note(67, [10, 10, ...fill(70)], 30)).toBe('Freezing rain likely from around 02:00.')
    expect(note(77, fill(90), 30, 77)).toBe('Sleet is falling now.')
    expect(note(61, fill(30), 50)).toBe('A chance of rain, up to 30%.')
    expect(note(3, fill(5), 50)).toBe('No rain or snow expected in the next 24 hours.')
  })
})

it('does not end a light snow early, but still calls the same trace of rain dry', () => {
  const minutely = { time: Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2026, 11, 27, 3, i * 15)).toISOString().slice(0, 16)), precipitation: Array(12).fill(0.005) }
  const say = (code, temp) => rainSoon({ minutely, hourly: { time, weather_code: fill(code), precipitation_probability: fill(90) }, current: { time: '2026-12-27T03:05', temperature_2m: temp, weather_code: code }, liveCode: code }).sentence
  expect(say(71, 25)).toBe('Snow for the next 2 hours.')
  expect(say(61, 45)).toMatch(/ending around/)
})

it('counts a sunset after midnight as the same day', () => {
  const s = sunTimes('2026-06-21T02:55', '2026-06-22T00:04', 64.1)
  expect(formatSpan(s.set - s.rise)).toBe('21h 09m')
  expect(sunMinutes('2026-12-27T07:20', '2026-12-27T16:50')).toEqual({ rise: 440, set: 1010 })
})

describe('moon', () => {
  // Worked examples in Meeus, Astronomical Algorithms (ch. 49).
  it('finds the new moon of February 1977 within the hour', () => {
    const { nextNew } = getMoonInfo(new Date('1977-02-10T00:00Z'))
    expect(Math.abs(nextNew - Date.parse('1977-02-18T03:37Z'))).toBeLessThan(3600000)
  })
  it('counts the days on the calendar', () => {
    const now = new Date('2026-01-02T12:00Z')
    const m = getMoonInfo(now, 'UTC')
    expect(m.nextFull.toISOString().slice(0, 10)).toBe('2026-01-03')
    expect(m.daysToFull).toBe(1)
  })
})
