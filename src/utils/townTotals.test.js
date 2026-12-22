import { describe, expect, it } from 'vitest'
import { heading, townValue } from './townTotals'

const hourly = { time: [0, 3600, 7200, 10800], snowfall: [1, 2, 3, null], wind_gusts_10m: [10, 50, 30, 60], dir: [350, 10, 270, 270] }

describe('town totals', () => {
  it('adds up amounts and takes the top gust, inside the window only', () => {
    expect(townValue(hourly, 'snowfall', 3600000, 10800000)).toBe(5)
    expect(townValue(hourly, 'wind_gusts_10m', 0, 7200000)).toBe(50)
  })
  it('heads away from where the wind comes from, averaged across north', () => {
    expect(heading(hourly, 'dir', 0, 3600000)).toBeCloseTo(180)
    expect(heading(hourly, 'dir', 7200000, 10800000)).toBeCloseTo(90)
    expect(heading(hourly, 'missing', 0, 7200000)).toBeNull()
  })
})
