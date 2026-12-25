import { describe, expect, it } from 'vitest'
import { closureRisk, closureWhy, isSchoolDay, schoolDay } from './schoolClosure'

// Hourly from midnight Tuesday January 12, 2027; the school day is Wednesday.
const DATE = '2027-01-13'
const time = Array.from({ length: 72 }, (_, i) => new Date(Date.UTC(2027, 0, 12, i)).toISOString().slice(0, 16))
const row = (map, base) => time.map((_, i) => map[i] ?? base)
const over = (from, to, v) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, k) => [from + k, v]))
const place = ({ snow = {}, rain = {}, codes = {}, gusts = {}, chill = 25 }) => ({
  time, snowfall: row(snow, 0), precipitation: row(rain, 0), weather_code: row(codes, 3),
  wind_gusts_10m: row(gusts, 10), apparent_temperature: row({}, chill),
})
const read = (h, winter, b = {}) => closureRisk({ brief: { event: '', ...b }, hourly: place(h), date: DATE, winter })

describe('schoolDay', () => {
  it('is today until mid-morning, then tomorrow from noon', () => {
    expect(schoolDay('2027-01-13T06:20')).toBe(DATE)
    expect(schoolDay('2027-01-13T10:30')).toBeNull()
    expect(schoolDay('2027-01-12T15:00')).toBe(DATE)
    expect(schoolDay('2027-01-15T15:00')).toBeNull() // Friday
    expect(schoolDay('2027-01-17T15:00')).toBeNull() // before Martin Luther King Jr. Day
  })
  it('knows the holidays', () => {
    expect(['2026-11-26', '2026-11-27', '2026-12-25', '2027-05-31', '2027-07-14'].some((d) => isSchoolDay(d))).toBe(false)
    expect(['2026-11-25', '2026-12-22', '2027-01-04', '2027-05-28', '2027-09-13'].every((d) => isSchoolDay(d))).toBe(true)
  })
})

describe('closureRisk', () => {
  const two = { snow: over(25, 32, 0.25) }
  it('goes by what is usual here', () => {
    expect(read(two, 5).level).toBe(2)
    expect(read(two, 95)).toBeNull()
    expect(closureWhy(read(two, 5), { precip: 'in' })).toBe('2.0 in of snow by 9 AM')
  })
  it('counts little for snow that falls after school', () => expect(read({ snow: over(41, 47, 0.4) }, 15)).toBeNull())
  it('takes ice in the morning seriously', () => {
    expect(read({ rain: over(29, 33, 0.03), codes: over(28, 32, 66) }, 30).level).toBe(3)
  })
  it('is used to the cold up north', () => {
    expect(read({ chill: -20 }, 5).level).toBeGreaterThanOrEqual(2)
    expect(read({ chill: -20 }, 80)).toBeNull()
  })
  it('hears a warning that covers the morning', () => {
    const b = { event: 'Winter Storm Warning', alertFrom: '2027-01-13T01:00', alertTo: '2027-01-13T18:00' }
    expect(read({}, 30, b)).toMatchObject({ level: 1, causes: [{ id: 'alert' }] })
    expect(read({}, 30, { ...b, alertFrom: '2027-01-13T12:00' })).toBeNull()
  })
  it('has nothing for an ordinary morning', () => expect(read({}, 20)).toBeNull())
})
