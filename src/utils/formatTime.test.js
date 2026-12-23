import { describe, expect, it } from 'vitest'
import { formatHour, formatTime } from './weatherCodes'

// Three zones, so the device running this is in another one from at least two of them.
const ZONES = ['America/New_York', 'Europe/London', 'Asia/Tokyo']

describe('formatTime and formatHour', () => {
  it('show a forecast time as written, wherever the place is', () => {
    for (const zone of ZONES) {
      expect(formatTime('2026-12-23T08:04', zone)).toBe('8:04 AM')
      expect(formatTime('2026-12-23T16:55', zone)).toBe('4:55 PM')
      expect(formatHour('2026-12-23T00:00', zone)).toBe('12 AM')
      expect(formatHour('2026-12-23T15:00', zone)).toBe('3 PM')
    }
  })

  it('put a real instant on the clock of the place', () => {
    expect(formatTime('2026-12-23T08:04:00Z', 'Europe/London')).toBe('8:04 AM')
    expect(formatTime('2026-12-23T08:04:00Z', 'America/New_York')).toBe('3:04 AM')
    expect(formatHour('2026-12-23T08:00:00-05:00', 'Asia/Tokyo')).toBe('10 PM')
  })
})
