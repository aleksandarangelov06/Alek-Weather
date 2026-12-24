import { describe, expect, it } from 'vitest'
import { layNwsAmounts } from './nwsAmounts'

const H = 3600000
const T0 = Date.UTC(2026, 11, 25)
const block = (from, hours, mm) => ({ validTime: `${new Date(T0 + from * H).toISOString().slice(0, 19)}+00:00/PT${hours}H`, value: mm })
const series = (...values) => ({ uom: 'wmoUnit:mm', values })
const keyOf = (ms) => (ms - T0) / H
const hourly = (over) => ({ time: Array.from({ length: 13 }, (_, i) => i), precipitation: Array(13).fill(0), snowfall: Array(13).fill(0), ...over })
const sum = (v) => v.reduce((a, b) => a + b, 0)

describe('layNwsAmounts', () => {
  it('replaces the model\'s amounts and keeps each block\'s total', () => {
    const h = hourly({ snowfall: Array(13).fill(1), weather_code: [61, 61, 61, 61, 61, 61, 71, 71, 71, 71, 71, 71, 3] })
    const { snow } = layNwsAmounts(h, { snowfallAmount: series(block(0, 6, 0), block(6, 6, 25.4)) }, keyOf)
    // Hour 5 to 6 is stamped 6, and is the last with none.
    expect(sum(h.snowfall.slice(1, 7))).toBe(0)
    expect(sum(h.snowfall.slice(7))).toBeCloseTo(1)
    expect(h.snowfall[0]).toBe(1) // before the blocks begin, the model's stands
    expect(snow.size).toBe(12)
  })

  it('puts it in the hours labeled for it, leaning toward the model\'s heaviest', () => {
    const h = hourly({ weather_code: [61, 61, 71, 71, 71, 61, 3, 3, 3, 3, 3, 3, 3], snowfall: [0, 0.4, 0.4, 0.9, 0.3, 0, 0, 0, 0, 0, 0, 0, 0] })
    layNwsAmounts(h, { snowfallAmount: series(block(0, 6, 25.4)) }, keyOf)
    expect(h.snowfall.slice(1, 3)).toEqual([0, 0])
    expect(h.snowfall[3]).toBeGreaterThan(h.snowfall[4])
    expect(h.snowfall[5]).toBeGreaterThan(0) // labeled snow, though the model has none
    expect(h.snowfall[6]).toBe(0)
    expect(sum(h.snowfall)).toBeCloseTo(1)
  })

  it('spreads it evenly with no labels and no model to go by, and counts only the hours it has', () => {
    const h = hourly({})
    layNwsAmounts(h, { quantitativePrecipitation: series(block(-3, 6, 25.4)) }, keyOf)
    expect(h.precipitation.slice(1, 4).every((v) => Math.abs(v - 1 / 6) < 1e-9)).toBe(true)
    expect(sum(h.precipitation)).toBeCloseTo(0.5)
  })

  it('puts snow no hour is labeled for in the ones cold enough', () => {
    const h = hourly({ weather_code: Array(13).fill(61), temperature_2m: [41, 40, 39, 36, 34, 33, 33, 33, 33, 33, 33, 33, 33] })
    layNwsAmounts(h, { snowfallAmount: series(block(0, 6, 25.4)) }, keyOf)
    expect(h.snowfall.slice(1, 4)).toEqual([0, 0, 0])
    expect(sum(h.snowfall.slice(4, 7))).toBeCloseTo(1)
  })

  it('leaves the model alone where the grid has nothing', () => {
    const h = hourly({ snowfall: Array(13).fill(0.2) })
    expect(layNwsAmounts(h, {}, keyOf).snow.size).toBe(0)
    expect(h.snowfall[4]).toBe(0.2)
  })
})
