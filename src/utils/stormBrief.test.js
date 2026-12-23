import { describe, expect, it } from 'vitest'
import { briefCountdown, briefHead, leadWords, stormBrief, whenWords } from './stormBrief'
import { hourWords } from './stormScene'

const briefTitle = (b, now) => briefHead(b, now).filter(Boolean).join(' ')

// Hourly from midnight Monday December 21, 2026, on a clock that is UTC for simplicity.
const DAY0 = Date.UTC(2026, 11, 21)
const H = 3600000
const iso = (i) => new Date(DAY0 + i * H).toISOString().slice(0, 16)
const toMs = (t) => Date.parse(`${t}:00Z`)

function place({ snow = {}, rain = {}, gusts = {}, codes = {}, n = 120 }) {
  const row = (map, base = 0) => Array.from({ length: n }, (_, i) => map[i] ?? base)
  return {
    latitude: 41.6, elevation: 290,
    current: { wind_gusts_10m: 10, weather_code: 3 },
    hourly: {
      time: Array.from({ length: n }, (_, i) => iso(i)),
      weather_code: Array.from({ length: n }, (_, i) => codes[i] ?? (snow[i] ? 75 : rain[i] ? 65 : 3)),
      snowfall: row(snow), precipitation: Array.from({ length: n }, (_, i) => rain[i] ?? (snow[i] ?? 0) / 10),
      precipitation_probability: Array.from({ length: n }, (_, i) => (snow[i] || rain[i] ? 95 : 0)),
      wind_gusts_10m: row(gusts, 10), visibility: row({}, 16000), apparent_temperature: row({}, 20), cape: row({}),
    },
    daily: { time: [iso(0).slice(0, 10)], precipitation_sum: [0] },
  }
}
const alert = (event, onset, ends, description = '', severity = 'Severe') => ({
  id: event, properties: { event, severity, description, onset: `${iso(onset)}:00Z`, ends: `${iso(ends)}:00Z` },
})
const read = (weather, alerts, at) => stormBrief({ weather, alerts, liveCode: weather.hourly.weather_code[at], start: at, now: DAY0 + at * H, toMs })

// The real Des Moines storm: most of it in one hour, before the warning begins.
const SNOW = { 46: 0.3, 47: 6.3, 48: 1.6, 49: 1.4, 50: 0.9, 51: 0.7, 52: 0.4, 53: 0.3, 54: 0.2, 55: 0.1, 56: 0.1, 57: 0.1, 58: 0.1 }
const TOTAL = Object.values(SNOW).reduce((a, b) => a + b, 0)
const WARNING = alert('Winter Storm Warning', 48, 78, '* WHAT...Total snow accumulations between 3 and 7 inches with localized totals up to around 10 inches.')

describe('stormBrief', () => {
  it('has nothing to say about a storm outside that no hour or alert can time', () => {
    const w = place({})
    expect(stormBrief({ weather: { ...w, current: { ...w.current, weather_code: 95 } }, alerts: [], liveCode: 95, start: 20, now: DAY0 + 20 * H, toMs })).toBeNull()
  })

  it('counts snow that falls before the warning starts', () => {
    const b = read(place({ snow: SNOW }), [WARNING], 21)
    expect(b.phase).toBe('ahead')
    expect(b.total).toBeCloseTo(TOTAL)
    expect(b.hours.reduce((s, h) => s + h.value, 0)).toBeCloseTo(b.total)
    expect(b.official.value).toMatchObject({ lo: 3, hi: 7, local: 10 })
    expect(b.worst.from >= b.onset).toBe(true)
    expect(briefTitle(b, iso(21))).toBe('Heavy snow starts around 9 PM Tuesday')
  })

  it('starts with the light rain that leads into it, as the summary does', () => {
    // Sprinkles from 3 PM, a soaking from 5 PM. Codes are for the hour they start.
    const rain = { 15: 0.01, 16: 0.02, 17: 0.03, 18: 0.4, 19: 0.6, 20: 0.7, 21: 0.6, 22: 0.5, 23: 0.3 }
    const codes = { 11: 61, 15: 61, 16: 61, 17: 61 }
    const b = read(place({ rain, codes }), [alert('Flood Watch', 18, 26)], 9)
    expect(b.onset).toBe(iso(15))
    expect(b.gentle).toBe(true)
    expect(briefTitle(b, iso(9))).toBe('Rain starts around 3 PM today')
    // Rain earlier in the day with a dry spell after it is not this storm.
    expect(read(place({ rain: { ...rain, 11: 0.02 }, codes }), [alert('Flood Watch', 18, 26)], 9).onset).toBe(iso(15))
  })

  it('keeps the same total once the storm is under way', () => {
    const b = read(place({ snow: SNOW }), [WARNING], 50)
    expect(b.phase).toBe('now')
    expect(b.total).toBeCloseTo(TOTAL)
    expect(b.fallen).toBeCloseTo(0.3 + 6.3 + 1.6 + 1.4 + 0.9)
    // The hour under way is the one from 50, whose snow is stamped 51.
    expect(b.hours[b.nowAt]).toMatchObject({ from: iso(50), time: iso(51) })
    expect(briefTitle(b, iso(50))).toMatch(/^Heavy snow until about \d+ AM today$/)
  })

  it('leads with what to do in a tornado warning', () => {
    const b = read(place({}), [alert('Tornado Warning', 10, 11, '', 'Extreme')], 10)
    expect(b.phase).toBe('act')
    expect(briefTitle(b, iso(10))).toBe('Take shelter now')
  })

  it('never says to take shelter for a watch, whatever its severity', () => {
    const watch = alert('Tornado Watch', 8, 14, '', 'Extreme')
    const b = read(place({}), [watch], 10)
    expect(b.phase).toBe('alert')
    expect(briefTitle(b, iso(10))).toBe('Tornado Watch until 2 PM today')
    // With a warning out as well, the warning leads.
    const both = read(place({}), [watch, alert('Severe Thunderstorm Warning', 10, 11)], 10)
    expect(both).toMatchObject({ phase: 'act', event: 'Severe Thunderstorm Warning' })
    expect(briefTitle(both, iso(10))).toBe('Get inside, away from windows')
  })

  it('names the alert when the forecast has no storm to time', () => {
    const b = read(place({}), [alert('High Wind Warning', 30, 40)], 10)
    expect(b.phase).toBe('alert')
    expect(briefTitle(b, iso(10))).toBe('High Wind Warning starts at 6 AM Tuesday')
  })

  it('does not merge a warning now with a storm days away', () => {
    const b = read(place({ snow: Object.fromEntries(Array.from({ length: 8 }, (_, i) => [60 + i, 1])) }), [alert('Severe Thunderstorm Warning', 10, 11)], 10)
    expect(b.kind).toBe('thunder')
    expect(b.finish).toBeLessThan(DAY0 + 40 * H)
  })

  it('times a wind storm by its gusts', () => {
    const b = read(place({ gusts: { 30: 45, 31: 62, 32: 65, 33: 60, 34: 44 } }), [], 21)
    expect(b.kind).toBe('wind')
    expect(b.total).toBeNull()
    expect(b.gustMax).toBe(65)
    expect(b.worst).toEqual({ from: iso(31), to: iso(34) })
  })

  it('counts the rain in an hour that has some snow in it, and says when it turns', () => {
    // Bel Air, Maryland, December 24, 2026: heavy rain that ends as wet snow.
    const rain = Object.fromEntries(Array.from({ length: 9 }, (_, k) => [30 + k, 0.4]))
    const w = place({ rain: { ...rain, 39: 0.205, 40: 0.15, 41: 0.142, 42: 0.063 }, snow: { 39: 0.028, 40: 0.303, 41: 0.303, 42: 0.276 } })
    w.hourly.temperature_2m = w.hourly.time.map((_, i) => (i < 39 ? 45 : 36))
    const b = read(w, [], 21)
    const at = (i) => b.hours.find((h) => h.i === i)
    expect(b.kind).toBe('rain')
    expect(at(39).value).toBeCloseTo(0.201)
    expect(hourWords(b.kind, at(39))).toBe('Steady rain and snow')
    expect(hourWords(b.kind, at(35))).toBe('Heavy rain')
    expect(at(42)).toBeTruthy()
    expect(b.turn).toMatchObject({ to: 'snow', at: iso(39) })
    expect(b.turn.amount).toBeCloseTo(0.882)
  })

  it('has no rain in snow that falls in the cold', () => {
    const w = place({ snow: SNOW })
    w.hourly.precipitation = w.hourly.snowfall.map((v) => v / 4)
    w.hourly.temperature_2m = w.hourly.time.map(() => 25)
    const b = read(w, [], 21)
    expect(b.turn).toBeNull()
    expect(b.hours.every((h) => h.rain === 0)).toBe(true)
  })

  it('is here once the hour it starts in is', () => {
    const w = place({ snow: { 30: 1, 31: 1, 32: 1, 33: 1, 34: 1, 35: 1 } })
    expect(read(w, [], 28)).toMatchObject({ phase: 'ahead', onset: iso(29) })
    expect(read(w, [], 29)).toMatchObject({ phase: 'now', onset: iso(29) })
  })

  it('calls only the hours near the peak the heaviest', () => {
    const b = read(place({ snow: { 30: 0.5, 31: 1.4, 32: 1.5, 33: 0.8, 34: 0.6, 35: 0.3 } }), [], 20)
    expect(b.worst).toEqual({ from: iso(30), to: iso(32) })
  })

  it('starts at the same hour by the code as by the amount', () => {
    // Falling from 11 PM to 2 AM: codes stamped 23 to 25, amounts 24 to 26.
    const snow = { 24: 0.8, 25: 1.2, 26: 0.8 }
    const b = read(place({ snow, codes: { 23: 75, 24: 75, 25: 75, 26: 3 } }), [alert('Winter Storm Warning', 23, 27)], 10)
    expect(b).toMatchObject({ onset: iso(23), end: iso(26), gentle: false })
  })

  it('is null when nothing is coming', () => {
    expect(read(place({}), [alert('Freeze Watch', 30, 40)], 10)).toBeNull()
  })
})

describe('whenWords', () => {
  it('gives a time and a day', () => {
    expect(whenWords('2026-12-21T22:00', '2026-12-21T09:00')).toBe('10 PM tonight')
    expect(whenWords('2026-12-23T06:45', '2026-12-21T09:00')).toBe('6:45 AM Wednesday')
  })
})

describe('the countdown', () => {
  it('is no more exact than the forecast', () => {
    expect(leadWords(3)).toBe('5 min')
    expect(leadWords(42)).toBe('40 min')
    expect(leadWords(6 * 60 + 12)).toBe('6 hr')
    expect(leadWords(50 * 60)).toBe('2 days')
  })
  it('counts to the start, then to the end', () => {
    const b = { onset: '2026-12-22T22:00', ease: '2026-12-23T05:00', end: '2026-12-23T09:00' }
    expect(briefCountdown({ ...b, phase: 'ahead' }, '2026-12-22T10:00')).toEqual(['2026-12-22T22:00', 'until it starts'])
    expect(briefCountdown({ ...b, phase: 'now' }, '2026-12-23T01:00')[0]).toBe('2026-12-23T05:00')
    expect(briefCountdown({ ...b, phase: 'now' }, '2026-12-23T06:00')[0]).toBe('2026-12-23T09:00')
    expect(briefCountdown({ ...b, phase: 'now' }, '2026-12-23T10:00')).toBeNull()
  })
})
