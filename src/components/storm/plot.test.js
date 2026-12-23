import { describe, expect, it } from 'vitest'
import { curve, placed } from './plot'

describe('curve', () => {
  it('is a path of plain pairs, whatever else a point carries', () => {
    const d = curve([[0, 50, 2], [40, 50, 2], [60, 90, 0], [100, 90, 0]])
    expect(d).toMatch(/^M0,50(C[-\d.]+,[-\d.]+ [-\d.]+,[-\d.]+ [-\d.]+,[-\d.]+){3}$/)
    expect(d.endsWith('100,90')).toBe(true)
  })
  it('never bulges past its points', () => {
    const ys = curve([[0, 100], [10, 40], [90, 6], [100, 100]]).match(/,[-\d.]+/g).map((v) => +v.slice(1))
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(6)
    expect(Math.max(...ys)).toBeLessThanOrEqual(100)
  })
})

describe('placed', () => {
  it('keeps the first labels and drops the ones that would touch them', () => {
    const labels = [{ key: 'a', text: 'Tue 11 PM', x: 0 }, { key: 'b', text: 'Wed 1 AM', x: 1 }, { key: 'c', text: 'Wed 12 AM', x: 0.05 }]
    expect(placed(labels, 340, 7).map((t) => [t.key, t.side])).toEqual([['a', 'start'], ['b', 'end']])
  })
})
