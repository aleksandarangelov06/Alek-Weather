import { describe, expect, it } from 'vitest'
import { stormBrief } from './stormBrief'
import { stormSentence } from './stormSentence'

// Hourly from midnight Monday December 21, 2026, on a clock that is UTC for simplicity.
const DAY0 = Date.UTC(2026, 11, 21)
const H = 3600000
const iso = (i) => new Date(DAY0 + i * H).toISOString().slice(0, 16)
const toMs = (t) => Date.parse(`${t}:00Z`)
const CM = { precip: 'mm', wind: 'kmh' }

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
const read = (parts, alerts, at, units) => {
  const weather = place(parts)
  const b = stormBrief({ weather, alerts, liveCode: weather.hourly.weather_code[at], start: at, now: DAY0 + at * H, toMs })
  if (!b) return null
  const s = stormSentence(b, iso(at), units)
  return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.replaceAll('\u00a0', ' ')]))
}

// 11 PM Thursday to 3 AM Friday.
const SNOW = { 95: 0.16, 96: 0.4, 97: 0.75, 98: 0.43, 99: 0.7 }

describe('stormSentence', () => {
  it('says how much and when, and nothing else when there is nothing else', () => {
    expect(read({ snow: SNOW }, [], 60, CM)).toEqual({
      say: '6 cm of snow',
      when: '10 PM Thu to 3 AM Fri',
      more: '',
    })
  })
  it('gives gusts only once they are worth a word', () => {
    const gusty = (v) => read({ snow: SNOW, gusts: { 97: v } }, [], 60).more
    expect(gusty(21)).toBe('')
    expect(gusty(38)).toBe('Gusts to 38 mph')
  })
  it('names both days when it runs into the next', () => {
    const long = Object.fromEntries(Array.from({ length: 20 }, (_, k) => [40 + k, 0.4]))
    expect(read({ snow: long }, [], 21)).toMatchObject({ say: '8.0 in of snow', when: '3 PM Tue to 11 AM Wed' })
  })
  it('gives the official range when there is one', () => {
    const s = read({ snow: SNOW }, [alert('Winter Storm Warning', 95, 100, '* WHAT...Total snow accumulations between 3 and 7 inches with localized totals up to around 10 inches.')], 60)
    expect(s.say).toBe('3 to 7 in of snow')
    expect(s.more).toContain('Official forecast, locally up to 10 in')
  })
  it('says what is left once it is under way', () => {
    expect(read({ snow: SNOW }, [], 97, CM)).toMatchObject({ say: '3 cm more snow', when: 'Until 3 AM' })
  })
  it('ends when the last of it falls, not when most of it has', () => {
    const tail = { ...SNOW, 100: 0.06, 101: 0.06 }
    expect(read({ snow: tail }, [], 97, CM).when).toBe('Until 5 AM')
  })
  it('leads with what to do under a warning', () => {
    const s = read({}, [alert('Tornado Warning', 10, 11, '', 'Extreme')], 10)
    expect(s.say).toBe('Take shelter now')
    expect(s.when).toMatch(/^Tornado Warning, \S+ \S+ left$/)
  })
  it('says whether a tornado is only on radar or on the ground', () => {
    const under = (how) => {
      const a = alert('Tornado Warning', 10, 11, '', 'Extreme')
      a.properties.parameters = { tornadoDetection: [how] }
      return read({}, [a], 10).when
    }
    expect(under('RADAR INDICATED')).toMatch(/^Tornado Warning, seen on radar, .+ left$/)
    expect(under('OBSERVED')).toMatch(/^Tornado Warning, on the ground, .+ left$/)
  })
  it('names the alert when the forecast has no storm to time', () => {
    expect(read({}, [alert('High Wind Warning', 30, 40)], 10)).toMatchObject({ say: 'High Wind Warning', when: 'Starts at 6 AM Tuesday' })
  })
  it('gives wind by its gusts', () => {
    const gusts = Object.fromEntries(Array.from({ length: 6 }, (_, k) => [30 + k, 50 + k]))
    const s = read({ gusts }, [alert('High Wind Warning', 30, 36)], 10)
    expect(s).toMatchObject({ say: 'Gusts to 55 mph', when: '6 AM to 12 PM Tue', more: '' })
  })
  it('never leaves a gap in the words', () => {
    const storms = [
      { rain: { 40: 0.3, 41: 0.5, 42: 0.2 } },
      { rain: { 40: 0.3, 41: 0.5 }, codes: { 40: 95, 41: 95 } },
      { rain: { 40: 0.1, 41: 0.1, 42: 0.1, 43: 0.1, 44: 0.1 }, codes: { 40: 66, 41: 66, 42: 67, 43: 66, 44: 66 } },
    ]
    const said = storms.flatMap((parts) => [20, 41].map((at) => read(parts, [], at, CM))).filter(Boolean)
    expect(said.length).toBeGreaterThan(2)
    for (const s of said) {
      expect([s.say, s.when, s.more].join('|')).not.toMatch(/undefined|null|NaN|Invalid|,,|\.\.| {2}/)
      expect(s.say).toMatch(/^[A-Z0-9].*[^.]$/)
      expect(s.when).toMatch(/^[A-Z0-9].*[^.]$/)
    }
  })
})
