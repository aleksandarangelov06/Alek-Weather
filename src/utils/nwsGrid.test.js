import { describe, expect, it } from 'vitest'
import { localHourKey } from './nwsGrid'

const plain = (date, timeZone) => `${date.toLocaleString('sv', { timeZone }).replace(' ', 'T').slice(0, 13)}:00`

describe('localHourKey', () => {
  it('matches a plain conversion through clock changes and odd offsets', () => {
    // Clocks go forward and back in each of these, by a half hour on Lord Howe Island.
    const zones = ['America/Chicago', 'Australia/Lord_Howe', 'America/St_Johns', 'Asia/Kathmandu', 'UTC']
    const days = ['2026-03-08', '2026-04-04', '2026-10-03', '2026-11-01']
    for (const zone of zones) {
      for (const day of days) {
        const from = Date.parse(`${day}T00:00:00Z`)
        for (let m = 0; m < 36 * 60; m += 7) {
          const at = new Date(from + m * 60000)
          expect(localHourKey(at, zone)).toBe(plain(at, zone))
        }
      }
    }
  })

  it('puts up with a time it cannot read', () => {
    expect(localHourKey(new Date('nope'), 'UTC')).toBe('Invalid Date')
  })
})
