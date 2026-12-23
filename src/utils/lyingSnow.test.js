import { describe, expect, it } from 'vitest'
import { lyingSnow } from './lyingSnow'

// Snow from 6 PM for `hours` at `rate` inches an hour, from midnight; `over` sets the rest.
const N = 48
const row = (v) => Array.from({ length: N }, (_, i) => (typeof v === 'function' ? v(i) : v))
const storm = ({ rate = 0.5, hours = 6, air = 30, soil = air, gust = 5, code = 3, rain = 0, depth = 0 } = {}) => ({
  time: row((i) => new Date(Date.UTC(2026, 11, 21, i)).toISOString().slice(0, 16)),
  snowfall: row((i) => (i > 18 && i <= 18 + hours ? rate : 0)),
  temperature_2m: row(air), soil_temperature_0cm: row(soil), precipitation: row(rain),
  wind_gusts_10m: row(gust), wind_speed_10m: row(gust / 2), weather_code: row(code), snow_depth: row(depth),
})
const END = 24

describe('lyingSnow', () => {
  it('keeps nearly all that falls on frozen ground', () => {
    const { ground } = lyingSnow(storm(), END)
    expect(ground).toBeGreaterThan(2.5)
    expect(ground).toBeLessThanOrEqual(3)
  })

  it('melts light snow on warm ground, while heavy snow still wins', () => {
    const on = (rate) => lyingSnow(storm({ rate, air: 33, soil: 39 }), END).ground
    expect(on(0.15)).toBe(0)
    expect(on(1.5)).toBeGreaterThan(3)
  })

  it('whitens roofs before warm ground', () => {
    const { ground, roof } = lyingSnow(storm({ rate: 0.2, air: 31, soil: 38 }), END)
    expect(ground).toBeLessThan(roof / 3)
    expect(roof).toBeGreaterThan(0.8)
  })

  it('comes to nothing in air too warm for it', () => {
    expect(lyingSnow(storm({ air: 39, soil: 33 }), END)).toMatchObject({ ground: 0, roof: 0, trees: 0 })
  })

  it('clings to trees when it is calm and near freezing, and blows off them in a wind', () => {
    const calm = lyingSnow(storm(), END).trees
    expect(calm).toBeGreaterThan(1.2)
    expect(lyingSnow(storm({ air: 8 }), END).trees).toBeLessThan(calm)
    expect(lyingSnow(storm({ air: 20, gust: 45 }), END).trees).toBeLessThan(0.6)
  })

  it('drifts dry snow in a wind, not wet snow or a calm fall', () => {
    expect(lyingSnow(storm({ air: 20, gust: 40 }), END).blown).toBeGreaterThan(0.6)
    expect(lyingSnow(storm({ air: 33, soil: 32, gust: 40 }), END).blown).toBe(0)
    expect(lyingSnow(storm({ air: 20 }), END).blown).toBe(0)
  })

  it('settles, then thaws faster in sun and rain', () => {
    const later = (over) => lyingSnow({ ...storm(), ...over }, 40).ground
    const warm = row((i) => (i > 26 ? 38 : 30))
    const kept = later({})
    expect(kept).toBeLessThan(lyingSnow(storm(), END).ground)
    expect(later({ weather_code: row(0) })).toBeLessThan(kept)
    const thaw = later({ temperature_2m: warm })
    expect(thaw).toBeLessThan(kept)
    expect(later({ temperature_2m: warm, precipitation: row((i) => (i > 26 ? 0.2 : 0)) })).toBeLessThan(thaw)
    expect(lyingSnow({ ...storm(), temperature_2m: warm }, 28).slush).toBeGreaterThan(0.5)
  })

  it('starts from the snow already there', () => {
    expect(lyingSnow(storm({ rate: 0, depth: 1 }), 2).ground).toBeGreaterThan(11)
  })
})
