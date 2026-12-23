import { describe, it, expect } from 'vitest'
import { sampleReply } from './sampleForecast'

const now = Date.parse('2026-12-23T08:20:00Z')
const F = 'https://api.open-meteo.com/v1/forecast?'

describe('sampleReply', () => {
  it('covers the days asked for, with this hour in them', () => {
    const r = sampleReply(`${F}latitude=39&longitude=-76&hourly=temperature_2m,visibility&daily=temperature_2m_max,sunrise&current=weather_code&minutely_15=precipitation&timezone=auto&past_days=1&forecast_days=15&temperature_unit=fahrenheit`, { now, code: 63 })
    expect(r.hourly.time).toHaveLength(16 * 24)
    expect(r.hourly.temperature_2m.every(Number.isFinite)).toBe(true)
    expect(r.minutely_15.time).toHaveLength(16 * 96)
    expect(r.daily.time.slice(0, 2)).toEqual(['2026-12-22', '2026-12-23'])
    expect(r.hourly.time).toContain('2026-12-23T03:00')
    expect(r.current).toMatchObject({ time: '2026-12-23T03:15', weather_code: 63 })
    expect(new Date(now).toLocaleString('sv-SE', { timeZone: r.timezone })).toContain('03:20')
  })
  it('answers for several places, and for past dates', () => {
    expect(sampleReply(`${F}latitude=1,2&longitude=3,4&current=temperature_2m`, { now })).toHaveLength(2)
    const past = sampleReply('https://archive-api.open-meteo.com/v1/archive?latitude=39&longitude=-76&start_date=2020-12-17&end_date=2020-12-29&daily=temperature_2m_max&timezone=America/New_York', { now })
    expect(past.daily.time).toHaveLength(13)
    expect(past.utc_offset_seconds).toBe(-18000)
  })
  it('leaves everything else alone', () => {
    expect(sampleReply('https://api.weather.gov/points/1,2')).toBeNull()
    expect(sampleReply('https://geocoding-api.open-meteo.com/v1/search?name=x')).toBeNull()
  })
})
