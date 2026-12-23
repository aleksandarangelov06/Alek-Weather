import { describe, expect, it } from 'vitest'
import { firstDays } from './firstDays'

const forecast = (days) => {
  const dates = Array.from({ length: days }, (_, i) => `2026-12-${20 + i}`)
  const times = dates.flatMap((d) => ['00', '12'].map((h) => `${d}T${h}:00`))
  return { timezone: 'UTC', daily: { time: dates, high: dates.map((_, i) => i) }, hourly: { time: times, temp: times.map((_, i) => i) } }
}

describe('firstDays', () => {
  it('cuts the days and their hours together', () => {
    const cut = firstDays(forecast(5), 3)
    expect(cut.daily).toEqual({ time: ['2026-12-20', '2026-12-21', '2026-12-22'], high: [0, 1, 2] })
    expect(cut.hourly.time.at(-1)).toBe('2026-12-22T12:00')
    expect(cut.hourly.temp).toHaveLength(6)
    expect(cut.timezone).toBe('UTC')
  })

  it('leaves a forecast that is short enough as it is', () => {
    const w = forecast(3)
    expect(firstDays(w, 3)).toBe(w)
    expect(firstDays(w, 10)).toBe(w)
    expect(firstDays(null, 10)).toBeNull()
  })
})
