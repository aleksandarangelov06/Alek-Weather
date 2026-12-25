import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PrecipTotals } from '../components/PrecipTotals'
import { buildBriefing } from './briefing'
import { rainEnds, rainSoon } from './rainSoon'
import { stormBrief } from './stormBrief'
import { stormCardWords } from './stormCardWords'
import { stormCenterState } from './stormCenter'
import { stormSpan } from './stormSpan'
import { dayHazards, todayWindow } from './todayOutlook'
import { hourlyAsNow } from './weatherCodes'

// Every card has to tell the same story. This is a real night (Conway Township, Michigan,
// 11 PM on December 23, 2026): rain earlier, a dry gap now, thunderstorms from midnight to
// 3 AM by the Weather Service, and snow the next afternoon.
const START = 47 // 11 PM Wednesday, from midnight Tuesday
const iso = (i) => new Date(Date.UTC(2026, 11, 22, i)).toISOString().slice(0, 16)
const row = (map, base) => Array.from({ length: 96 }, (_, i) => map[i] ?? base)
const SNOW = Object.fromEntries([60, 61, 62, 63, 64, 65].map((i) => [i, 0.5]))
const hourly = {
  time: Array.from({ length: 96 }, (_, i) => iso(i)),
  weather_code: row({ 42: 63, 43: 63, 47: 95, 48: 95, 49: 95, 50: 95, ...Object.fromEntries([60, 61, 62, 63, 64].map((i) => [i, 73])) }, 3),
  precipitation_probability: row({ 47: 80, 48: 84, 49: 60, 50: 30, 60: 40, 61: 40, 62: 40, 63: 40, 64: 40 }, 5),
  precipitation: row({ 43: 0.1, 44: 0.1, 48: 0.02, 49: 0.03, 50: 0.02, 51: 0.01 }, 0),
  snowfall: row(SNOW, 0),
  temperature_2m: row({}, 51), apparent_temperature: row({}, 45), is_day: row({}, 0),
  wind_gusts_10m: row({}, 31), wind_speed_10m: row({}, 18), cape: row({}, 10), visibility: row({}, 16000),
}
const current = { time: `${iso(START)}`, temperature_2m: 51, apparent_temperature: 45, wind_gusts_10m: 31, weather_code: 3 }
const weather = {
  latitude: 42.8, elevation: 280, current, hourly,
  daily: { time: ['2026-12-23', '2026-12-24'], temperature_2m_max: [52, 50], temperature_2m_min: [40, 27], precipitation_sum: [0.3, 0.1] },
}
const plain = (s) => s.replace(/\u00a0/g, ' ')
const toMs = (t) => Date.parse(`${t}:00Z`)

const headline = (liveCode) => plain(buildBriefing({
  hourly, daily: weather.daily, current, todayStr: '2026-12-23', nowHour: 23, day: 'today', liveCode,
}).headline)
const chip = (liveCode) => {
  const seen = hourlyAsNow(hourly, START, liveCode)
  return dayHazards(seen, todayWindow(seen, '2026-12-23', '23')).find((h) => h.id === 'storm').when
}
const card = (liveCode) => {
  const b = stormBrief({ weather, alerts: [], liveCode, start: START, now: toMs(iso(START)), toMs })
  return plain(stormCardWords(b, stormSpan(b), iso(START)).say)
}

afterEach(() => vi.useRealTimers())

describe('one storm, one story', () => {
  it('says the rain has only paused, on the totals', () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 23, 23, 20) })
    // An evening of rain with a gap of two hours in it.
    const wet = { ...hourly, precipitation: row({ 45: 0.1, 46: 0.1, 49: 0.05, 50: 0.05, 51: 0.02 }, 0), snowfall: row({}, 0) }
    const totals = (liveCode) => plain(renderToStaticMarkup(createElement(PrecipTotals, {
      hourly: wet, timezone: 'UTC', units: { precip: 'mm' }, liveCode, current, minutely: null, radarClear: null,
    })))
    expect(totals(3)).toContain('Next rain around midnight')
    expect(totals(3)).toContain('ends Thu 3 AM')
    expect(totals(63)).not.toMatch(/No rain right now|Next rain/)
  })
  it('has it on its way during a dry gap, everywhere', () => {
    expect(headline(3)).toBe('Storms from midnight to 3 AM. Chilly and windy, feels like 45°.')
    expect(chip(3)).toBe('Midnight to 3 AM')
    expect(card(3)).toBe('Thunderstorms start around midnight')
    expect(stormCenterState({ weather, alerts: [], liveCode: 3, start: START })).toMatchObject({ mode: 'ahead', kind: 'storm' })
  })
  it('has it here once it is, everywhere', () => {
    expect(headline(95)).toMatch(/^Storms until 3 AM/)
    expect(chip(95)).toBe('Until 3 AM')
    expect(stormCenterState({ weather, alerts: [], liveCode: 95, start: START })).toMatchObject({ mode: 'live', label: 'Thunderstorm now' })
  })
  it('never promises two dry hours with storms likely in them', () => {
    const time = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2026, 11, 23, 23, i * 15)).toISOString().slice(0, 16))
    expect(rainSoon({ minutely: { time, precipitation: Array(12).fill(0) }, hourly, current, liveCode: 3 }).sentence)
      .toBe('Dry for now, storms likely around 12 AM.')
  })
  it('leaves an ordinary thunderstorm days away out of the Storm Center', () => {
    const calm = { ...hourly, weather_code: row({ 80: 95, 81: 95 }, 3), precipitation_probability: row({ 80: 60, 81: 60 }, 0), snowfall: row({}, 0) }
    expect(stormCenterState({ weather: { ...weather, hourly: calm }, alerts: [], liveCode: 3, start: START })).toBeNull()
  })
})

describe('snow about to end', () => {
  // Bel Air, Maryland, 3:45 AM on December 25, 2026: the hours had it until 5, the quarter hours until 4.
  const night = (codes, pops) => {
    const h = {
      time: Array.from({ length: 24 }, (_, i) => `2026-12-25T${String(i).padStart(2, '0')}:00`),
      weather_code: Array.from({ length: 24 }, (_, i) => codes[i] ?? 3),
      precipitation_probability: Array.from({ length: 24 }, (_, i) => pops[i] ?? 0),
      temperature_2m: Array(24).fill(35), apparent_temperature: Array(24).fill(28),
    }
    const now = { time: '2026-12-25T03:45', temperature_2m: 36, weather_code: 71 }
    const time = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2026, 11, 25, 3, 45 + i * 15)).toISOString().slice(0, 16))
    const w = { hourly: h, current: now, minutely_15: { time, precipitation: Array(12).fill(0) } }
    const said = buildBriefing({ hourly: h, current: now, todayStr: '2026-12-25', nowHour: 3, day: 'today', liveCode: 71, wetEnds: rainEnds(w, 71) })
    return [plain(said.headline), rainSoon({ minutely: w.minutely_15, hourly: h, current: now, liveCode: 71 }).sentence]
  }
  it('ends at the same time in the headline and on the rain card', () => {
    const [head, card] = night({ 3: 71, 4: 71 }, { 3: 80, 4: 70, 5: 37 })
    expect(card).toBe('Snow now, ending around 4 AM.')
    expect(head).toMatch(/^Snow until 4 AM/)
  })
  it('keeps to the hours when they have more later', () => {
    const [head] = night({ 3: 71, 4: 71, 8: 71, 9: 71 }, { 3: 80, 4: 70, 8: 70, 9: 70 })
    expect(head).toMatch(/until 10 AM/)
  })
})
