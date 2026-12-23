import { describe, expect, it } from 'vitest'
import { planSlots } from './bootWeather'

const updated = Date.UTC(2026, 11, 23, 20, 10)
const times = Array.from({ length: 48 }, (_, i) => new Date(Date.UTC(2026, 11, 23, i)).toISOString().slice(0, 16))
const weather = (codes) => ({
  timezone: 'UTC',
  current: { is_day: 1 },
  hourly: { time: times, weather_code: times.map((_, i) => codes[i] ?? 0), is_day: times.map((_, i) => (i < 22 ? 1 : 0)) },
})

describe('planSlots', () => {
  it('leads with the live reading, then follows the hourly forecast into the night', () => {
    const slots = planSlots({ weather: weather({}), liveCode: 61, updated })
    expect(slots[0].from).toBe(updated)
    expect(slots[0].sky).toBe('sky-rain-day')
    expect(slots.slice(1).map((s) => [s.from, s.sky])).toEqual([
      [Date.UTC(2026, 11, 23, 21), 'sky-clear-day'],
      [Date.UTC(2026, 11, 23, 22), 'sky-clear-night'],
    ])
  })

  it('joins hours that look the same', () => {
    expect(planSlots({ weather: weather({}), liveCode: 0, updated })).toHaveLength(2)
  })

  it('keeps just the reading when the hourly forecast is missing', () => {
    expect(planSlots({ weather: { timezone: 'UTC', current: { is_day: 1 } }, liveCode: 0, updated })).toHaveLength(1)
  })
})
