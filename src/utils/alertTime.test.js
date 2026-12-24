import { describe, expect, it } from 'vitest'
import { alertClock, alertEnd, alertUntil } from './alertTime'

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
  it("says when one that hasn't begun starts", () => {
    const from = (start, end) => alertUntil(end, undefined, NOW, start)
    expect(from('2026-12-22T23:00:00-06:00', '2026-12-23T11:00:00-06:00')).toBe('11 PM to Wed 11 AM')
    expect(from('2026-12-23T16:00:00-06:00', null)).toBe('Starts Wed 4 PM')
    expect(from('2026-12-22T20:00:00-06:00', '2026-12-23T11:00:00-06:00')).toBe('Until Wed 11 AM')
  })
})

describe('alertEnd', () => {
  it("doesn't take the message's expiry for the end of an alert that hasn't begun by then", () => {
    const onset = '2026-12-25T23:45:00-05:00'
    expect(alertEnd({ onset, ends: null, expires: '2026-12-24T15:00:00-05:00' })).toBeNull()
    expect(alertEnd({ onset, ends: '2026-12-27T01:00:00-05:00', expires: '2026-12-24T15:00:00-05:00' })).toBe('2026-12-27T01:00:00-05:00')
    expect(alertEnd({ expires: '2026-12-24T15:00:00-05:00' })).toBe('2026-12-24T15:00:00-05:00')
  })
})
