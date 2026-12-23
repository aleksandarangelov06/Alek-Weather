import { describe, expect, it } from 'vitest'
import { alertClock, alertUntil } from './alertTime'

const NOW = Date.parse('2026-12-23T04:19:00Z') // 10:19 PM on the 22nd in Missouri
const read = (iso, tz) => { const c = alertClock(iso, tz, NOW); return [c.day, c.time].filter(Boolean).join(' ') }

describe('alertClock', () => {
  it("reads an alert's time on the clock of the place it is for, wherever this runs", () => {
    expect(read('2026-12-22T22:45:00-06:00')).toBe('10:45 PM')
    expect(read('2026-12-22T22:45:00-06:00', 'America/New_York')).toBe('10:45 PM')
  })
  it('names the day only when it is another one there', () => {
    expect(read('2026-12-23T00:30:00-06:00')).toBe('Wed 12:30 AM')
    expect(read('2026-12-22T23:30:00-05:00')).toBe('11:30 PM')
  })
  it("uses the place's time zone for times in UTC", () => {
    expect(read('2026-12-23T04:45:00Z', 'America/Chicago')).toBe('10:45 PM')
    expect(read('2026-12-23T04:45:00+00:00', 'America/Chicago')).toBe('10:45 PM')
  })
  it('has nothing to say without a time', () => {
    expect(alertClock(null)).toBeNull()
    expect(alertClock('soon')).toBeNull()
  })
})

describe('alertUntil', () => {
  const until = (iso, tz) => alertUntil(iso, tz, NOW)
  it('names the day only when it ends on another one', () => {
    expect(until('2026-12-22T23:30:00-06:00')).toBe('Until 11:30 PM')
    expect(until('2026-12-23T11:00:00-06:00')).toBe('Until Wed 11 AM')
    expect(until('2026-12-23T12:00:00-06:00')).toBe('Until Wed noon')
  })
  it('gives midnight to the day it closes', () => {
    expect(until('2026-12-23T00:00:00-06:00')).toBe('Until midnight')
    expect(until('2026-12-23T06:00:00Z', 'America/Chicago')).toBe('Until midnight')
    expect(until('2026-12-24T00:00:00-06:00')).toBe('Until midnight Wed')
  })
  it('counts down the last hour', () => {
    expect(until('2026-12-22T22:45:00-06:00')).toBe('Until 10:45 PM · 26 min left')
    expect(until('2026-12-22T22:10:00-06:00')).toBe('Ending now')
    expect(until(null)).toBeNull()
  })
})
