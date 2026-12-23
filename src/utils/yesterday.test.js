import { describe, it, expect } from 'vitest'
import { dayRange, dayStart } from './yesterday'

describe('dayStart', () => {
  it('finds local midnight, across a clock change too', () => {
    expect(dayStart('2026-12-21', 'America/Denver').toISOString()).toBe('2026-12-21T07:00:00.000Z')
    expect(dayStart('2026-03-08', 'America/New_York').toISOString()).toBe('2026-03-08T05:00:00.000Z')
    expect(dayStart('2026-03-09', 'America/New_York').toISOString()).toBe('2026-03-09T04:00:00.000Z')
  })
})

describe('dayRange', () => {
  const hours = (n) => Array.from({ length: n }, (_, h) => ({ at: `2026-12-21T${String(h).padStart(2, '0')}:53:00+00:00`, tempC: h }))

  it('takes the high and low in °F', () => {
    const range = dayRange('2026-12-21', [...hours(24), { at: '2026-12-21T05:10:00+00:00', tempC: null }])
    expect(range.date).toBe('2026-12-21')
    expect(range.max).toBeCloseTo(73.4)
    expect(range.min).toBeCloseTo(32)
  })
  it('makes no call on a day with gaps', () => {
    expect(dayRange('2026-12-21', hours(12))).toBeNull()
  })
})
