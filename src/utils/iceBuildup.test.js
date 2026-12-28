import { describe, expect, it } from 'vitest'
import { iceBuildup } from './iceBuildup'
import { layNwsIce } from './nwsAmounts'

const time = (h) => `2026-12-28T${String(h).padStart(2, '0')}:00`
const hours = [0, 0.1, 0.2, 0.1, 0].map((rain, k) => ({ i: k + 1, from: time(k), time: time(k + 1), rain, freezing: rain > 0 }))

describe('iceBuildup', () => {
  it('adds up the freezing rain that stays on', () => {
    const ice = iceBuildup({ brief: { kind: 'ice', hours }, hourly: {}, nowIso: '2026-12-28T02:30' })
    expect(ice.total).toBeCloseTo(0.28)
    expect([ice.from, ice.to]).toEqual([time(1), time(4)])
    expect(ice.now).toBeCloseTo(0.14)
  })
  it("goes by the NWS's own ice, and by an alert's total over both", () => {
    const hourly = { ice_accumulation: [null, 0, 0.05, 0.1, 0.05, 0] }
    const brief = { kind: 'ice', hours }
    expect(iceBuildup({ brief, hourly, nowIso: time(0) })).toMatchObject({ total: expect.closeTo(0.2), now: 0 })
    const warned = iceBuildup({ brief: { ...brief, official: { value: { lo: 0.25, hi: 0.5 } } }, hourly, nowIso: time(5) })
    expect(warned.total).toBeCloseTo(0.375)
    expect(warned.now).toBeCloseTo(0.375)
  })
  it('is left out when nothing freezes', () => {
    expect(iceBuildup({ brief: { kind: 'rain', hours: hours.map((h) => ({ ...h, freezing: false })) }, hourly: {}, nowIso: time(0) })).toBeNull()
  })
})

it("lays the NWS's ice over its icy hours, at their ends", () => {
  const hourly = { time: [0, 1, 2, 3, 4].map(time), weather_code: [3, 67, 67, 3, 3] }
  layNwsIce(hourly, { iceAccumulation: { uom: 'wmoUnit:mm', values: [{ validTime: '2026-12-28T00:00:00+00:00/PT3H', value: 5.08 }] } }, (ms) => new Date(ms).toISOString().slice(0, 16))
  expect(hourly.ice_accumulation[1]).toBe(0)
  expect(hourly.ice_accumulation[2]).toBeCloseTo(0.1)
  expect(hourly.ice_accumulation[3]).toBeCloseTo(0.1)
  expect(hourly.ice_accumulation[4]).toBeNull()
})
