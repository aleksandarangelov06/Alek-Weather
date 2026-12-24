import { describe, expect, it } from 'vitest'
import { precipSpell } from './stormCenter'
import { roughAmount } from './units'
import { matchRainCodes } from './weatherCodes'

// One day of `code`, with `rain` inches falling in each hour (or an amount per hour).
const DAY = '2026-12-24'
const day = (code, rain, { now, snow = 0, dayCode = code } = {}) => {
  const hours = Array.from({ length: 25 }, (_, i) => i)
  const { hourly, daily } = matchRainCodes({
    current: now && { time: `${DAY}T${now}` },
    hourly: {
      time: hours.map(i => (i < 24 ? `${DAY}T${String(i).padStart(2, '0')}:00` : '2026-12-25T00:00')),
      weather_code: hours.map(() => code),
      // Hour i's amount is stamped at its end.
      precipitation: hours.map(i => (i ? (Array.isArray(rain) ? rain[i - 1] ?? 0 : rain) : 0)),
      snowfall: hours.map(() => snow),
    },
    daily: { time: [DAY], weather_code: [dayCode] },
  })
  return { hours: hourly.weather_code.slice(0, 24), day: daily.weather_code[0] }
}
const all = (code) => Array(24).fill(code)

describe('matchRainCodes', () => {
  it('calls 70 mm spread over a day moderate, on the hours and the day alike', () => {
    expect(day(61, 2.77 / 24)).toEqual({ hours: all(63), day: 63 })
  })

  it('keeps a long light rain light, however much it adds up to', () => {
    expect(day(61, 0.05)).toEqual({ hours: all(61), day: 61 })
  })

  it('names the day by its hardest hour, and that hour with it', () => {
    const { hours, day: named } = day(61, [0.02, 0.35, 0.12])
    expect(hours.slice(0, 4)).toEqual([61, 65, 63, 61])
    expect(named).toBe(65)
  })

  it('leaves out hours that are over', () => {
    expect(day(61, [0.02, 0.35, 0.12], { now: '02:15' }).day).toBe(63)
  })

  it('never lowers a code, and leaves storms, ice, snow and dry hours alone', () => {
    expect(day(65, 0.02).day).toBe(65)
    for (const code of [95, 66, 75, 3]) expect(day(code, 0.5)).toEqual({ hours: all(code), day: code })
  })

  it('keeps "violent" for showers that are, and melted snow out of the rain', () => {
    expect(day(80, 0.5).day).toBe(81)
    expect(day(80, 2.1).day).toBe(82)
    expect(day(61, 0.15, { snow: 0.7 }).day).toBe(61)
  })

  it('copes with no amounts', () => {
    expect(() => matchRainCodes(undefined)).not.toThrow()
    expect(matchRainCodes({ hourly: { time: [`${DAY}T00:00`], weather_code: [61] } }).hourly.weather_code).toEqual([61])
  })
})

describe('precipSpell', () => {
  it('says when the rain starts again after a dry gap', () => {
    const H = 3600000
    const hourly = { time: Array.from({ length: 12 }, (_, i) => i), precipitation: [0, 0, 0.1, 0.1, 0, 0, 0.2, 0.2, 0, 0, 0, 0] }
    // Hour 6's amount fell from 5 to 6.
    const spell = precipSpell({ hourly, toMs: (i) => i * H, now: 3.5 * H })
    expect(spell).toMatchObject({ start: H, next: 5 * H, end: 7 * H, openEnded: false })
  })
})

describe('roughAmount', () => {
  it('rounds to what a forecast can know', () => {
    expect(roughAmount('86.6 mm')).toBe('87 mm')
    expect(roughAmount('0.2 mm')).toBe('0.2 mm')
    expect(roughAmount('3.41 in')).toBe('3.4 in')
    expect(roughAmount('0.25 in')).toBe('0.25 in')
    expect(roughAmount('12.4 cm')).toBe('12 cm')
  })
})
