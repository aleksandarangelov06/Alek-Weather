import { describe, it, expect } from 'vitest'
import { widgetAlert, widgetReading } from './widgetReading'

const time = Array.from({ length: 72 }, (_, i) => `2026-12-${24 + Math.floor(i / 24)}T${String(i % 24).padStart(2, '0')}:00`)
const reading = (over = {}, current = {}) => widgetReading({
  location: { latitude: 39.5, longitude: -76.3 }, updated: 1000, source: 'auto', radarClear: null, alerts: [],
  airQuality: { us_aqi: 34 },
  weather: {
    timezone: 'America/New_York',
    current: { time: '2026-12-24T13:15', temperature_2m: 54, weather_code: 61, weather_code_confirmed: true, cloud_cover: 100, dew_point_2m: 41, ...current },
    hourly: { time, temperature_2m: time.map((_, i) => i), weather_code: time.map(() => 3), dew_point_2m: time.map(() => 30) },
    daily: { time: ['2026-12-24'], weather_code: [61], temperature_2m_max: [57], temperature_2m_min: [41] },
  },
  ...over,
})

describe('widgetReading', () => {
  it('starts at the current hour, with every row in step', () => {
    const { hourly } = reading().forecast
    expect(hourly.time[0]).toBe('2026-12-24T13:00')
    expect(hourly.temperature_2m[0]).toBe(13)
    expect(new Set(Object.values(hourly).map((v) => v.length))).toEqual(new Set([48]))
    expect(hourly.dew_point_2m.slice(0, 2)).toEqual([41, 30])
  })

  it('has the radar’s say on the weather now', () => {
    expect(reading({ radarClear: null }).forecast.current.weather_code).toBe(61)
    expect(reading({ radarClear: true }).forecast.current.weather_code).toBe(3)
    expect(reading({ radarClear: false }, { weather_code: 3 }).forecast.current.weather_code).toBeGreaterThanOrEqual(51)
  })

  it('tells the day’s snow and wind, and a severe storm, apart', () => {
    const weather = {
      current: { time: '2026-12-24T13:15', weather_code: 95, weather_code_confirmed: true, severe_storm: true },
      hourly: { time, weather_code: time.map(() => 3) },
      daily: { time: ['2026-12-24'], precipitation_sum: [0.5], snowfall_sum: [3.5], wind_speed_10m_max: [32] },
    }
    const { current, daily } = reading({ weather }).forecast
    expect(current.severe_storm).toBe(true)
    expect(daily).toMatchObject({ snowfall_sum: [3.5], wind_speed_10m_max: [32] })
  })

  it('has the 15-minute steps from the top of this hour', () => {
    const steps = Array.from({ length: 200 }, (_, i) => new Date(Date.UTC(2026, 11, 24, 0, i * 15)).toISOString().slice(0, 16))
    const weather = {
      current: { time: '2026-12-24T13:50', weather_code: 3 }, hourly: { time, weather_code: time.map(() => 3) }, daily: { time: [] },
      minutely_15: { time: steps, precipitation: steps.map((_, i) => i) },
    }
    const { minutely_15: got } = reading({ weather }).forecast
    expect(got.time[0]).toBe('2026-12-24T13:00')
    expect(got.time.at(-1)).toBe('2026-12-24T16:45')
    expect(got.precipitation[0]).toBe(52)
    expect(reading().forecast.minutely_15).toBeUndefined()
  })

  it('leaves the forecast it was made from alone', () => {
    const dew = time.map(() => 30)
    const weather = { current: { time: '2026-12-24T13:15', dew_point_2m: 41, weather_code: 3 }, hourly: { time, weather_code: time.map(() => 3), dew_point_2m: dew }, daily: { time: [] } }
    reading({ weather })
    expect(dew[13]).toBe(30)
  })

  it('is null without a forecast', () => {
    expect(reading({ weather: null })).toBeNull()
    expect(reading({ updated: null })).toBeNull()
  })
})

describe('widgetAlert', () => {
  const now = Date.parse('2026-12-24T12:00:00Z')
  const alert = (event, severity, ends) => ({ id: event, properties: { event, severity, ends } })
  it('takes the most severe, then the soonest to end, and skips what is over', () => {
    expect(widgetAlert([
      alert('Over', 'Extreme', '2026-12-24T11:00:00Z'), alert('Open', 'Severe', null),
      alert('Soon', 'Severe', '2026-12-24T14:00:00Z'), alert('Mild', 'Minor', '2026-12-24T13:00:00Z'),
    ], now).event).toBe('Soon')
    expect(widgetAlert([], now)).toBeNull()
  })
})
