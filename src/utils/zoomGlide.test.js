import { describe, expect, it } from 'vitest'
import { centerShare } from './zoomGlide'

describe('centerShare', () => {
  it('runs from start to end', () => {
    expect(centerShare(8, 8, 10)).toBe(0)
    expect(centerShare(10, 8, 10)).toBe(1)
    expect(centerShare(8, 8, 8)).toBe(1)
  })
  it('keeps the spot under the cursor still, zooming in and out', () => {
    for (const [from, to] of [[8, 10], [8, 5.5]]) {
      const cursor = 300 // px right of the center at the start
      const end = cursor * (1 - 2 ** (from - to))
      for (const t of [0.1, 0.4, 0.8]) {
        const z = from + (to - from) * t
        const center = end * centerShare(z, from, to)
        expect((cursor - center) * 2 ** (z - from)).toBeCloseTo(cursor, 6)
      }
    }
  })
})
