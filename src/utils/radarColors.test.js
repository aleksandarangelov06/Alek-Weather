// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { HAIL, HAIL_INDEX, LUT, RAIN, RAIN_STEPS, SNOW, SNOW_STEPS, echoOf, rainIndex, snowIndex } from './radarColors'
import { T, decodeKinds, gaussian, partOf, readRainViewer, renderField } from './hrrrCore'
import { classifyMask } from './radarRainCore'

const hex = (i) => {
  const c = LUT[i]
  return c && `#${[c & 255, (c >> 8) & 255, (c >> 16) & 255].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}
const pixels = (n, at) => Uint8ClampedArray.from({ length: n * 4 }, (_, i) => at(i >> 2)[i & 3])

describe('radar colors', () => {
  it('steps through the rain and snow colors, and leaves weaker echoes clear', () => {
    for (const [dbz, color] of RAIN_STEPS) expect(hex(rainIndex(dbz))).toBe(color)
    for (const [dbz, color] of SNOW_STEPS) expect(hex(snowIndex(dbz + 0.5))).toBe(color)
    expect(hex(rainIndex(12))).toBe(0)
    expect(hex(snowIndex(5))).toBe(0)
    expect(hex(rainIndex(90))).toBe(RAIN_STEPS.at(-1)[1])
    expect(hex(snowIndex(60))).toBe(SNOW_STEPS.at(-1)[1])
  })

  it('reads its own colors back as rain or snow', () => {
    expect(echoOf(0x78, 0xd7, 0xeb).snow).toBe(true)
    expect(echoOf(0x45, 0xef, 0x00).snow).toBe(false)
    expect(echoOf(0xf9, 0x84, 0x00).dbz).toBeGreaterThan(echoOf(0x45, 0xef, 0).dbz)
    const { mask, kind } = classifyMask(pixels(2, (i) => (i ? [0x48, 0x9f, 0xfe, 255] : [0x36, 0xbd, 0, 255])), 2, 1, null, true, true)
    expect([...kind]).toEqual([0, 1])
    expect(mask[1]).toBeGreaterThan(0)
  })

  it('reads the type maps, spreading each kind to the nearest gaps', () => {
    const left = (i) => i % T < 20, right = (i) => i % T > 235
    const noaa = decodeKinds(pixels(T * T, (i) => (left(i) ? [200, 200, 200, 255] : right(i) ? [4, 80, 164, 255] : [255, 255, 255, 0])), false)
    expect([noaa[0], noaa[100], noaa[150], noaa[255]]).toEqual([SNOW, SNOW, RAIN, RAIN])
    const hail = decodeKinds(pixels(T * T, (i) => (i === 0 ? [150, 0, 150, 255] : [0, 0, 0, 0])), false)
    expect([hail[0], hail[5]]).toEqual([HAIL, RAIN])
    const hrrr = decodeKinds(pixels(T * T, (i) => (left(i) ? [129, 192, 213, 255] : [138, 206, 136, 255])), true)
    expect([hrrr[0], hrrr[255]]).toEqual([SNOW, RAIN])
    expect(decodeKinds(pixels(T * T, () => [0, 0, 0, 0]), true)).toBe(null)
  })

  it('draws a tile in the kind that falls there', () => {
    const kernel = gaussian(0.6)
    const m = (kernel.length - 1) / 2 + 2
    const geom = { gx: 0, gy: 0, span: T, bx: -m, by: -m, bw: T + 2 * m, bh: T + 2 * m, kernel }
    const sources = [{ tx: 0, ty: 0, data: new Uint8Array(T * T).fill(115) }] // 25 dBZ
    // The tile is the right half of the type map's square: rain up to 192, then snow.
    const data = Uint8Array.from({ length: T * T }, (_, i) => (i % T < 192 ? RAIN : SNOW))
    const rec = renderField(geom, sources, T, T, { data, x: 128, y: 0, span: 128 })
    const row = (100 - rec.y0) * T
    expect(hex(rec.data[row + 60])).toBe('#1f7c00')
    expect(hex(rec.data[row + 200])).toBe('#489ffe')
    const icy = renderField(geom, sources, T, T, { data: data.fill(HAIL), x: 0, y: 0, span: T })
    expect(icy.data[row + 60]).toBe(HAIL_INDEX)
    expect(hex(renderField(geom, sources, T, T, undefined).data[row + 60])).toBe('#1f7c00')
  })

  it("makes up for the forecast's weak snow, but not its rain", () => {
    const kernel = gaussian(0.6)
    const m = (kernel.length - 1) / 2 + 2
    const geom = { gx: 0, gy: 0, span: T, bx: -m, by: -m, bw: T + 2 * m, bh: T + 2 * m, kernel }
    const sources = [{ tx: 0, ty: 0, data: new Uint8Array(T * T).fill(65) }] // 0 dBZ
    const at = (kind, forecast) => {
      const rec = renderField(geom, sources, T, T, { data: new Uint8Array(T * T).fill(kind), x: 0, y: 0, span: T, forecast })
      return rec && hex(rec.data[(100 - rec.y0) * T + 60])
    }
    expect(at(SNOW, true)).toBe('#78d7eb')
    expect(at(SNOW, false)).toBe(null)
    expect(at(RAIN, true)).toBe(0)
  })

  it('cuts a drawn tile into the smaller tiles it covers', () => {
    const W = 2 * T
    // One pixel in the lower right quarter, on a drawing that starts at row 200.
    const rec = { y0: 200, rows: 100, data: new Uint8Array(W * 100) }
    rec.data[(260 - 200) * W + 300] = 7
    const part = partOf(rec, W, { x: T, y: T, size: T })
    expect(part).toMatchObject({ y0: 4, rows: 1 })
    expect(part.data[44]).toBe(7)
    expect(partOf(rec, W, { x: 0, y: 0, size: T })).toBe(null)
    // Closer in than its finest, it is drawn larger.
    expect(partOf(rec, W, { x: T, y: T, size: 128 })).toMatchObject({ y0: 8, rows: 2 })
    expect(partOf(undefined, W, { x: 0, y: 0, size: T })).toBe(undefined)
  })

  it("turns RainViewer's rain and snow into the same colors", () => {
    // 20 dBZ of rain, then of snow, then nothing, as its tiles paint them.
    const rec = readRainViewer(pixels(3, (i) => [[0, 154, 213, 255], [127, 191, 255, 255], [0, 0, 0, 0]][i]), 3, 1)
    expect(rec).toMatchObject({ y0: 0, rows: 1 })
    expect([...rec.data].map(hex)).toEqual(['#36bd00', '#78d7eb', 0])
    expect(readRainViewer(pixels(3, () => [0, 0, 0, 0]), 3, 1)).toBe(null)
  })

  it("reads RainViewer's faint edges as faint, off a canvas that has rounded their colors", () => {
    const kept = ([r, g, b, a]) => [...[r, g, b].map((v) => Math.min(255, Math.round((Math.round((v * a) / 255) * 255) / a))), a]
    const snow = [[206, 255, 255, 12], [205, 255, 255, 25], [203, 255, 255, 63], [199, 255, 255, 127], [195, 255, 255, 191], [191, 255, 255, 242]]
    const rain = [[102, 99, 90, 25], [111, 107, 95, 41], [120, 115, 100, 57], [139, 130, 109, 89], [170, 158, 121, 120], [206, 192, 135, 150]]
    const colors = (list) => [...readRainViewer(pixels(list.length, (i) => kept(list[i])), list.length, 1).data].map(hex)
    expect(new Set(colors(snow))).toEqual(new Set([0, '#78d7eb']))
    expect(new Set(colors(rain))).toEqual(new Set([0]))
  })
})
