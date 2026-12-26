import { describe, expect, it } from 'vitest'
import { stormNow } from './stormNow'
import { stormScene } from './stormScene'

const N = 24
const row = (map, base) => Array.from({ length: N }, (_, i) => map[i] ?? base)
const daily = { time: ['2026-12-21'], sunrise: ['2026-12-21T07:20'], sunset: ['2026-12-21T16:45'] }
const place = ({ rain = {}, snow = {}, current = {} } = {}) => ({
  current: { time: '2026-12-21T16:30', is_day: 1, wind_gusts_10m: 12, wind_speed_10m: 6, visibility: 16000, ...current },
  hourly: {
    time: Array.from({ length: N }, (_, i) => new Date(Date.UTC(2026, 11, 21, i)).toISOString().slice(0, 16)),
    weather_code: row({}, 3), precipitation: row(rain, 0), snowfall: row(snow, 0), visibility: row({}, 16000),
    wind_gusts_10m: row({}, 50), wind_speed_10m: row({}, 20), snow_depth: row({}, 0), temperature_2m: row({}, 40),
  },
})
const sceneOf = (weather, liveCode, radarClear = null) => {
  const live = stormNow({ weather, liveCode, radarClear, start: 16, time: '2026-12-21T16:45' })
  return stormScene({ hourly: weather.hourly, daily, i: 16, falls: 17, live })
}

describe('stormNow', () => {
  it('draws no rain while it is dry out, whatever the hour has coming or had', () => {
    expect(sceneOf(place({ rain: { 16: 0.4, 17: 0.5 } }), 3, true).rain).toBe(0)
  })
  it('draws the rain the radar sees when the forecast has none', () => {
    const light = sceneOf(place({ current: { radar_dbz: 24 } }), 61, false).rain
    const heavy = sceneOf(place({ current: { radar_dbz: 48 } }), 65, false).rain
    expect(light).toBeGreaterThan(0.2)
    expect(heavy).toBeGreaterThan(light + 0.3)
  })
  it('keeps the snow within what is reported', () => {
    const at = (code, snow) => stormNow({ weather: place({ snow: { 17: snow } }), liveCode: code, start: 16, time: '' }).snow
    expect(at(71, 2)).toBe(0.078)
    expect(at(75, 0)).toBeGreaterThan(0.314)
    expect(at(75, 1.5)).toBe(1.5)
    expect(at(3, 1.5)).toBe(0)
  })
  it('has the wind and the light of this minute', () => {
    const s = sceneOf(place(), 3)
    expect(s.gust).toBe(12)
    expect(s.day).toBeCloseTo(0.5) // sunset itself, not the top of the hour
  })
})
