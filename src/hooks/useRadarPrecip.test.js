import { describe, it, expect } from 'vitest'
import { hailOverhead, mrmsDbz, mrmsSweeps, sweepVerdict, radarVerdict, FAINT_FLOOR_DBZ, RAIN_DBZ, SNOW_DBZ, STRONG_DBZ } from './useRadarPrecip'

const px = (r, g, b, a = 255) => `${r} ${g} ${b} ${a}`

it('takes hail from the type map only over the spot, and not from one pixel', () => {
  const map = (at) => Array.from({ length: 9 }, (_, i) => (at.includes(i) ? [128, 1, 254, 255] : [255, 50, 50, 255])).flat()
  expect(hailOverhead(map([4, 5, 8]))).toBe(true)
  expect(hailOverhead(map([4]))).toBe(false)
  expect(hailOverhead(map([0, 1, 2, 3]))).toBe(false)
})

describe('mrmsDbz', () => {
  it('reads calibration band medians back into their bands', () => {
    const bands = [
      [px(83, 157, 173), 15, 20],
      [px(82, 185, 169), 20, 25],
      [px(70, 198, 148), 25, 30],
      [px(41, 194, 63), 30, 35],
      [px(14, 183, 20), 35, 40],
    ]
    for (const [colour, lo, hi] of bands) {
      const dbz = mrmsDbz(colour)
      expect(dbz, colour).toBeGreaterThanOrEqual(lo - 2.5)
      expect(dbz, colour).toBeLessThanOrEqual(hi + 2.5)
    }
  })

  it('puts the weak blue end below the rain line and teal above it', () => {
    expect(mrmsDbz(px(70, 96, 160))).toBeLessThan(RAIN_DBZ)   // dark blue
    expect(mrmsDbz(px(81, 134, 183))).toBeLessThan(RAIN_DBZ)  // light blue
    expect(mrmsDbz(px(87, 198, 180))).toBeGreaterThanOrEqual(RAIN_DBZ) // teal
  })

  it('orders the strong end: green, yellow, orange, red', () => {
    const green = mrmsDbz(px(0, 112, 0))
    const yellow = mrmsDbz(px(248, 232, 8))
    const orange = mrmsDbz(px(248, 184, 8))
    const red = mrmsDbz(px(248, 56, 8))
    expect(green).toBeGreaterThanOrEqual(38)
    expect(yellow).toBeGreaterThan(green)
    expect(orange).toBeGreaterThan(yellow)
    expect(red).toBeGreaterThan(orange)
  })

  it('tells no echo, no value and an unknown colour apart', () => {
    expect(mrmsDbz('0 0 0 0')).toBe(-Infinity)
    expect(mrmsDbz('NoData')).toBeNull()
    expect(mrmsDbz(undefined)).toBeNull()
    expect(mrmsDbz(px(255, 255, 255))).toBeNull() // white is not on the ramp
  })
})

// Five readings: centre, then N, S, E, W. -Infinity is no echo.
const NONE = -Infinity
const all = (v) => [v, v, v, v, v]

describe('sweepVerdict', () => {
  it('calls clear only with nothing over the point and nothing falling beside it', () => {
    expect(sweepVerdict(all(NONE), RAIN_DBZ).verdict).toBe(true)
    // A weak return next door doesn't stop a clear call...
    expect(sweepVerdict([NONE, 8, NONE, NONE, NONE], RAIN_DBZ).verdict).toBe(true)
    // ...rain next door does: the point is on a cell's rim.
    expect(sweepVerdict([NONE, 30, NONE, NONE, NONE], RAIN_DBZ).verdict).toBeNull()
  })

  it('calls precipitation from the middle reading, not the centre alone', () => {
    const inside = sweepVerdict([28, 26, 30, 24, 22], RAIN_DBZ)
    expect(inside.verdict).toBe(false)
    expect(inside.dbz).toBe(26)
    // A speck over the centre with the rest empty is an edge.
    expect(sweepVerdict([30, NONE, NONE, NONE, 25], RAIN_DBZ).verdict).toBeNull()
  })

  it('leaves weak echoes uncalled, and calls them in snow', () => {
    const light = all(17)
    expect(sweepVerdict(light, RAIN_DBZ).verdict).toBeNull()
    expect(sweepVerdict(light, SNOW_DBZ).verdict).toBe(false)
  })

  it('makes no call without a centre reading', () => {
    expect(sweepVerdict([null, 30, 30, 30, 30], RAIN_DBZ).verdict).toBeNull()
  })

  it('says why it makes no call', () => {
    expect(sweepVerdict([NONE, 30, NONE, NONE, NONE], RAIN_DBZ).reason).toBe('nearby')
    expect(sweepVerdict(all(14), RAIN_DBZ)).toMatchObject({ reason: 'faint', faintDbz: 14 })
    expect(sweepVerdict([30, NONE, NONE, NONE, 25], RAIN_DBZ).reason).toBe('edge')
    expect(sweepVerdict([null, 30, 30, 30, 30], RAIN_DBZ).reason).toBe('unknown')
  })
})

const obs = (...sweeps) => ({ source: 'mrms', sampledAt: 0, sweeps: sweeps.map((points, i) => ({ time: -i, points })) })

describe('radarVerdict', () => {
  it('makes a call two sweeps agree on', () => {
    expect(radarVerdict(obs(all(NONE), all(NONE)))).toEqual({ clear: true, dbz: null, trend: null, reason: 'dry' })
    expect(radarVerdict(obs(all(32), all(28)))).toEqual({ clear: false, dbz: 32, trend: null, reason: 'rain' })
  })

  it('waits a sweep on a new echo, unless it is a strong core', () => {
    const weak = radarVerdict(obs(all(25), all(NONE)))
    expect(weak).toEqual({ clear: null, dbz: null, trend: 'starting', reason: 'starting' })
    const strong = radarVerdict(obs(all(STRONG_DBZ + 5), all(NONE)))
    expect(strong.clear).toBe(false)
    expect(strong.trend).toBe('starting')
  })

  it('waits a sweep on an echo that has just gone', () => {
    expect(radarVerdict(obs(all(NONE), all(30)))).toEqual({ clear: null, dbz: null, trend: 'ending', reason: 'ending' })
  })

  it('uses one sweep when there is no consecutive second', () => {
    expect(radarVerdict(obs(all(30))).clear).toBe(false)
  })

  it('takes the snow threshold when told it would be snow', () => {
    // One point too weak to make a solid sheet, so that rule stays out of it.
    const patchy = [17, 16, 17, 5, 17]
    const lightSnow = obs(patchy, patchy)
    expect(radarVerdict(lightSnow).clear).toBeNull()
    expect(radarVerdict(lightSnow, { snowy: true }).clear).toBe(false)
  })

  it('calls a solid sheet of light echo light rain, but not a lone speck', () => {
    const sheet = obs([14, 13, 16, 12, 15], [15, 14, 14, 13, 16])
    expect(radarVerdict(sheet)).toMatchObject({ clear: false, dbz: 14, reason: 'sheet' })
    expect(radarVerdict(sheet, { sensitivity: 'light' }).clear).toBeNull()
    const speck = [14, NONE, NONE, 12, NONE]
    expect(radarVerdict(obs(speck, speck)).clear).toBeNull()
    // Strong takes a lighter sheet; Balanced doesn't.
    const thin = obs(all(11), all(11))
    expect(radarVerdict(thin).clear).toBeNull()
    expect(radarVerdict(thin, { sensitivity: 'strong' }).clear).toBe(false)
  })

  describe('over a forecast-only rain', () => {
    const forecastPrecip = true

    it('calls it dry with nothing overhead, even with rain nearby', () => {
      const nearby = obs([NONE, 30, NONE, NONE, NONE], [NONE, 30, NONE, NONE, NONE])
      expect(radarVerdict(nearby).clear).toBeNull()
      expect(radarVerdict(nearby, { forecastPrecip })).toMatchObject({ clear: true, reason: 'nearby' })
    })

    it('calls it dry once rain has just ended overhead', () => {
      expect(radarVerdict(obs(all(NONE), all(30)), { forecastPrecip })).toMatchObject({ clear: true, reason: 'ending' })
    })

    it('holds a faint echo to its own strength, and drops one under the floor', () => {
      const faint = [14, NONE, NONE, NONE, NONE]
      expect(radarVerdict(obs(faint, faint), { forecastPrecip })).toMatchObject({ clear: false, dbz: 14, reason: 'faint' })
      const wisp = all(FAINT_FLOOR_DBZ - 2)
      expect(radarVerdict(obs(wisp, wisp), { forecastPrecip })).toMatchObject({ clear: true, reason: 'faint' })
    })

    it('keeps forecast snow under any echo, unless a station reports it dry', () => {
      const wisp = obs(all(6), all(6))
      expect(radarVerdict(wisp, { forecastPrecip, snowy: true })).toMatchObject({ clear: false, dbz: 6 })
      expect(radarVerdict(wisp, { forecastPrecip, snowy: true, stationDry: true }).clear).toBe(true)
      expect(radarVerdict(obs(all(NONE), all(NONE)), { forecastPrecip, snowy: true }).clear).toBe(true)
    })

    it('leaves the forecast alone on Light, and for a new echo', () => {
      const nearby = obs([NONE, 30, NONE, NONE, NONE], [NONE, 30, NONE, NONE, NONE])
      expect(radarVerdict(nearby, { forecastPrecip, sensitivity: 'light' }).clear).toBeNull()
      expect(radarVerdict(obs(all(25), all(NONE)), { forecastPrecip }).clear).toBeNull()
    })
  })

  it("passes RainViewer's own call through, and nothing for no observation", () => {
    expect(radarVerdict({ source: 'rainviewer', verdict: true })).toEqual({ clear: true, dbz: null, trend: null, reason: 'dry' })
    expect(radarVerdict({ source: 'pending', sampledAt: 0 }).clear).toBeNull()
    expect(radarVerdict(null).clear).toBeNull()
  })
})

describe('mrmsSweeps', () => {
  const NOW = 1_800_000_000_000
  const sample = (t, id, value) => ({ locationId: id, value, attributes: { idp_validtime: t } })
  const sweep = (t, value) => [0, 1, 2, 3, 4].map(id => sample(t, id, value))

  it('picks the newest two sweeps out of an unordered response', () => {
    const t0 = NOW - 2 * 60e3, t1 = t0 - 6 * 60e3, t2 = t1 - 6 * 60e3
    const got = mrmsSweeps([...sweep(t1, '0 0 0 0'), ...sweep(t0, px(41, 194, 63)), ...sweep(t2, '0 0 0 0')], 5, NOW)
    expect(got.map(s => s.time)).toEqual([t0, t1])
    expect(got[0].points.every(v => v > 28)).toBe(true)
    expect(got[1].points.every(v => v === -Infinity)).toBe(true)
  })

  it('drops a second sweep too far behind to be consecutive', () => {
    const t0 = NOW - 60e3
    expect(mrmsSweeps([...sweep(t0, '0 0 0 0'), ...sweep(t0 - 30 * 60e3, '0 0 0 0')], 5, NOW)).toHaveLength(1)
  })

  it('has nothing to say when the newest sweep is stale', () => {
    expect(mrmsSweeps(sweep(NOW - 20 * 60e3, '0 0 0 0'), 5, NOW)).toBeNull()
    expect(mrmsSweeps([], 5, NOW)).toBeNull()
  })
})
