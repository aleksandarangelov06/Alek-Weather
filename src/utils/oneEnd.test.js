import { describe, expect, it } from 'vitest'
import { precipSpell } from './stormCenter'
import { stormBrief } from './stormBrief'
import { stormSpan } from './stormSpan'

// Rain from 3 AM Thursday to 1 PM Friday, in blocks that taper to a trace. Only the heavy hours
// make it a storm, so its end has to be followed out from them.
const iso = (i) => new Date(Date.UTC(2026, 11, 24, i)).toISOString().slice(0, 16)
const time = Array.from({ length: 96 }, (_, i) => iso(i))
const rain = time.map((_, i) => (i < 4 || i > 37 ? 0 : i < 13 ? 0.11 : i < 25 ? (i === 22 ? 0.17 : 0.15) : i < 31 ? 0.08 : i < 35 ? 0.03 : 0.008))
const all = (v) => time.map(() => v)
const weather = {
  latitude: 41.8, elevation: 20, timezone: 'UTC',
  hourly: {
    time, precipitation: rain, snowfall: all(0), weather_code: rain.map((_, i) => (!rain[i + 1] ? 3 : i >= 12 && i < 24 ? 65 : 63)),
    precipitation_probability: rain.map((_, i) => (rain[i + 1] ? 95 : 5)), temperature_2m: all(60), apparent_temperature: all(60),
    wind_gusts_10m: all(20), wind_speed_10m: all(10), is_day: all(1), cape: all(0), visibility: all(16000),
  },
  current: { time: iso(2), temperature_2m: 60, weather_code: 3 },
  daily: { time: ['2026-12-24', '2026-12-25'], temperature_2m_max: [64, 55], temperature_2m_min: [47, 40], precipitation_sum: [2.8, 0.6] },
}
const alerts = []
const toMs = (t) => Date.parse(`${t}:00Z`)
const now = toMs(iso(2)) + 600000

describe('the end of the rain', () => {
  it('is the same on the storm card as on the Rainfall card', () => {
    const span = stormSpan(stormBrief({ weather, alerts, liveCode: 3, start: 2, now, toMs }))
    const spell = precipSpell({ hourly: weather.hourly, toMs, now })
    expect(toMs(span.from)).toBe(spell.start)
    expect(toMs(span.to)).toBe(spell.end)
    expect(span.to).toBe(iso(37))
  })
})
