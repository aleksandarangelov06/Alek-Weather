import { describe, expect, it } from 'vitest'
import { localNow } from '../components/web/webData'
import { NEW_TEST, shownSky, TEST_SKIES, TEST_STORMS, testForecast, testScene } from './testMode'
import { briefHead, stormBrief } from './stormBrief'
import { rainSoon } from './rainSoon'
import { stormCenterState } from './stormCenter'
import { stormNow } from './stormNow'
import { stormScene } from './stormScene'
import { liveWeatherCode } from './weatherCodes'

const H = 3600000
const start = 30
const NOW = Math.floor(Date.now() / H) * H
const at = (i) => new Date(NOW + (i - start) * H).toISOString().slice(0, 16)
const N = 264
const row = (v) => Array.from({ length: N }, (_, i) => (typeof v === 'function' ? v(i) : v))
const dates = [...new Set(row(at).map((t) => t.slice(0, 10)))].slice(1, 11)

// A mild place with a storm of its own, in UTC for simplicity.
const live = {
  latitude: 40, longitude: -75, elevation: 100, timezone: 'UTC',
  current: { time: at(start), temperature_2m: 55, apparent_temperature: 53, dew_point_2m: 40, weather_code: 63, is_day: 1, wind_gusts_10m: 50, wind_speed_10m: 20, relative_humidity_2m: 60, pressure_msl: 1012, radar_base: {} },
  hourly: {
    time: row(at), temperature_2m: row((i) => 50 + 8 * Math.sin(i / 4)), apparent_temperature: row(48), weather_code: row(63),
    precipitation: row(0.2), snowfall: row(0), snow_depth: row(0), precipitation_probability: row(90),
    wind_speed_10m: row(20), wind_gusts_10m: row(50), relative_humidity_2m: row(60), visibility: row(9000),
    cape: row(500), is_day: row(1), pressure_msl: row(1012), soil_temperature_0cm: row(45),
  },
  minutely_15: { time: Array.from({ length: 16 }, (_, i) => new Date(NOW + i * H / 4).toISOString().slice(0, 16)), precipitation: Array(16).fill(0.1) },
  daily: { time: dates, weather_code: dates.map(() => 63), temperature_2m_max: dates.map(() => 58), temperature_2m_min: dates.map(() => 42), precipitation_sum: dates.map(() => 3) },
  yesterday: { max: 57, min: 41 },
}
const real = [{ id: 'real', properties: { event: 'Flood Watch' } }]
const run = (pick) => testForecast({ live, alerts: real, test: { ...NEW_TEST, at: NOW, ...pick } })
const code = (w) => liveWeatherCode(w.current, w.minutely_15, w.radarClear)
const state = ({ stormWeather, alerts }) => stormCenterState({ weather: stormWeather, alerts, liveCode: code(stormWeather), start })
const brief = ({ stormWeather, alerts }) => stormBrief({
  weather: stormWeather, alerts, liveCode: code(stormWeather), start, now: NOW, toMs: (t) => Date.parse(`${t}:00Z`),
})

describe('testForecast', () => {
  it('changes nothing until something is picked', () => {
    const out = run({})
    expect(out.weather).toBe(live)
    expect(out.stormWeather).toBe(live)
    expect(out.alerts).toBe(real)
  })

  it('never touches the real forecast', () => {
    const before = structuredClone(live)
    for (const s of TEST_STORMS) run({ storm: s.id, time: 'night' })
    for (const s of TEST_SKIES) run({ sky: s.id, time: 'day' })
    expect(live).toEqual(before)
  })

  it.each(TEST_SKIES.map((s) => [s.id, s]))('shows %s as the weather now', (id, sky) => {
    const { weather, alerts } = run({ sky: id })
    expect(code(weather)).toBe(sky.code)
    expect(alerts).toEqual([])
    if (sky.temp) expect(weather.current.temperature_2m).toBeLessThanOrEqual(sky.temp[1] + 5)
    for (const list of Object.values(weather.hourly)) expect(list).toHaveLength(N)
    expect(weather.daily.weather_code).toHaveLength(dates.length)
    expect(JSON.stringify(weather)).not.toMatch(/null,null|NaN/)
  })

  it.each(TEST_STORMS.map((s) => [s.id, s]))('puts %s in the Storm Center', (id, storm) => {
    const out = run({ storm: id })
    const s = state(out)
    const b = brief(out)
    expect(s.mode).toBe(storm.span?.[0] > 0 ? 'ahead' : 'live')
    expect(b).not.toBeNull()
    expect(briefHead(b, localNow('UTC')).join(' ')).not.toMatch(/undefined|Invalid/)
    if (storm.alert) expect(b.event).toBe(storm.alert.event)
    const warned = ['tornado', 'severe', 'flood', 'hurricane', 'squall', 'dust'].includes(id)
    expect(b.phase).toBe(warned ? 'act' : storm.span?.[0] > 0 ? 'ahead' : 'now')
  })

  it('has no storm under calm weather or when it is off', () => {
    expect(state(run({ sky: 'clear' }))).toBeNull()
    expect(run({ storm: 'off' }).alerts).toEqual([])
  })

  it('keeps a storm on while another weather is picked over it', () => {
    const out = run({ storm: 'tornado', sky: 'clear' })
    expect(code(out.weather)).toBe(0)
    expect(state(out).kind).toBe('extreme')
    expect(run({ storm: 'tornado', sky: 'live' }).weather).toBe(live)
  })

  it('sets day and night for the present hour, and the light of the scene', () => {
    expect(run({ time: 'night' }).weather.current.is_day).toBe(0)
    expect(run({ sky: 'snow', time: 'dusk' }).weather.current.is_day).toBe(1)
    expect(testScene({ ...NEW_TEST, time: 'dusk' }).day).toBe(0.5)
    expect(testScene({ ...NEW_TEST, scenery: 'lighthouse' }).place).toEqual({ kind: 'coast' })
  })

  it('draws the storm it names', () => {
    const scene = (id) => {
      const { stormWeather: w } = run({ storm: id })
      return stormScene({ hourly: w.hourly, daily: w.daily, i: start, live: stormNow({ weather: w, liveCode: code(w), start, time: at(start) }) })
    }
    expect(scene('blizzard')).toMatchObject({ rain: 0, thunder: 0 })
    expect(scene('blizzard').snow).toBeGreaterThan(0.8)
    expect(scene('blizzard').ground).toBeGreaterThan(0.5)
    expect(scene('hurricane').gust).toBe(98)
    expect(scene('dust').fog).toBeGreaterThan(0.7)
  })

  it('keeps the two-hour card in step with the hours', () => {
    for (const id of ['drizzle', 'rainLight', 'snowLight', 'snow']) {
      const { weather: w } = run({ sky: id })
      expect(rainSoon({ minutely: w.minutely_15, current: w.current, liveCode: code(w) }).sentence).toMatch(/for (the next )?2 hours|heaviest/)
    }
    const { weather: w } = run({ sky: 'clear' })
    expect(rainSoon({ minutely: w.minutely_15, current: w.current, liveCode: 0 }).wet).toBe(false)
  })

  it('lights the weather a storm brings', () => {
    expect(shownSky({ ...NEW_TEST })).toBe('live')
    expect(shownSky({ ...NEW_TEST, storm: 'flood' })).toBe('downpour')
    expect(shownSky({ ...NEW_TEST, storm: 'snowAhead' })).toBe('cloudy')
    expect(shownSky({ ...NEW_TEST, storm: 'flood', sky: 'clear' })).toBe('clear')
  })
})
