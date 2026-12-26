import { describe, expect, it } from 'vitest'
import { intensity, rateWords, stormScene } from './stormScene'

const hours = (n, over = {}) => {
  const time = Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 11, 21, i)).toISOString().slice(0, 16))
  const fill = (v) => Array(n).fill(v)
  return { time, weather_code: fill(0), snowfall: fill(0), precipitation: fill(0), wind_gusts_10m: fill(8), wind_speed_10m: fill(5), visibility: fill(16000), snow_depth: fill(0), ...over }
}
const daily = { time: ['2026-12-21', '2026-12-22'], sunrise: ['2026-12-21T07:40', '2026-12-22T07:41'], sunset: ['2026-12-21T16:45', '2026-12-22T16:46'] }

describe('intensity', () => {
  it('gives each band a third of the graph', () => {
    expect(intensity('rain', 0)).toBe(0)
    expect(intensity('rain', 0.1)).toBeCloseTo(1 / 3)
    expect(intensity('rain', 0.3)).toBeCloseTo(2 / 3)
    expect(intensity('snow', 0.314)).toBeCloseTo(2 / 3)
    expect(intensity('snow', 12)).toBe(1)
    expect(intensity('wind', 58)).toBeCloseTo(2 / 3)
  })
  it('names an hour by the band it is in', () => {
    expect(rateWords('snow', 0.07)).toBe('Light snow')
    expect(rateWords('snow', 0.2)).toBe('Steady snow')
    expect(rateWords('snow', 0.315)).toBe('Heavy snow') // 0.8 cm, where code 75 starts
    expect(rateWords('snow', 0.9)).toBe('Heavy snow')
    expect(rateWords('snow', 0)).toBe('No snow')
    expect(rateWords('thunder', 0.2)).toBe('Steady rain')
    expect(rateWords('wind', 60)).toBe('Damaging wind')
  })
})

describe('stormScene', () => {
  it('is bright and clear on a quiet afternoon', () => {
    const s = stormScene({ hourly: hours(48), daily, i: 12 })
    expect(s).toMatchObject({ day: 1, rain: 0, snow: 0, thunder: 0, loom: 0, ground: 0, dark: 0 })
    expect(s.cloud).toBeLessThan(0.2)
  })
  it('goes dark at night and dim near sunset', () => {
    expect(stormScene({ hourly: hours(48), daily, i: 23 }).day).toBe(0)
    const dusk = stormScene({ hourly: hours(48), daily, i: 17 }).day
    expect(dusk).toBeGreaterThan(0)
    expect(dusk).toBeLessThan(1)
  })
  it('raises the storm on the horizon as it nears, then lets it arrive', () => {
    const hourly = hours(72)
    const onset = hourly.time[40]
    const loom = (i) => stormScene({ hourly, daily, i, onset, kind: 'thunder' }).loom
    expect(loom(5)).toBe(0)
    expect(loom(38)).toBeGreaterThan(loom(20))
    expect(loom(40)).toBe(0)
  })
  it('piles the snow higher the more there is', () => {
    const snowfall = Array.from({ length: 48 }, (_, i) => (i >= 10 && i < 20 ? 0.8 : 0))
    const pile = (i, over) => stormScene({ hourly: hours(48, { snowfall, ...over }), daily, i }).pile
    expect(pile(9)).toBe(0)
    expect(pile(12)).toBeGreaterThan(0.2)
    expect(pile(19)).toBeGreaterThan(pile(14))
    expect(pile(19)).toBeLessThan(1)
    expect(pile(9, { snow_depth: Array(48).fill(2) })).toBe(1)
  })
  it('whitens the field as snow settles', () => {
    const snowfall = Array.from({ length: 48 }, (_, i) => (i >= 20 && i < 24 ? 0.5 : 0))
    const hourly = hours(48, { snowfall })
    expect(stormScene({ hourly, daily, i: 19 }).ground).toBe(0)
    expect(stormScene({ hourly, daily, i: 24 }).ground).toBe(1)
    expect(stormScene({ hourly, daily, i: 21 }).snow).toBeGreaterThan(0.4)
  })
})
