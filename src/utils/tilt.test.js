import { describe, expect, it } from 'vitest'
import { leanFor, newTilt, stepTilt } from './tilt'

const run = (t, seconds, fps = 60) => {
  let peak = 0
  for (let i = 0; i < seconds * fps; i++) { stepTilt(t, 1 / fps); peak = Math.max(peak, Math.abs(t.cur)) }
  return peak
}

describe('tilt', () => {
  it('starts straight down however the phone is held', () => {
    const t = { ...newTilt(), roll: 14 }
    expect(run(t, 2)).toBe(0)
  })

  it('leans the way the phone tips, swings a little past, then settles upright', () => {
    const t = { ...newTilt(), roll: 0 }
    run(t, 0.5)
    t.roll = 20
    const peak = run(t, 1)
    expect(t.cur).toBeGreaterThan(0.15)
    expect(peak).toBeGreaterThan(t.cur)
    expect(peak).toBeLessThan(leanFor(20) * 1.2)
    run(t, 40)
    expect(Math.abs(t.cur)).toBeLessThan(0.01)
  })

  it('hardly moves for a trembling hand, and never leans past its limit', () => {
    expect(leanFor(0.4)).toBeLessThan(0.001)
    expect(leanFor(-90)).toBeGreaterThan(-35 * Math.PI / 180)
  })

  it('stays steady at the slowest frame rate', () => {
    const t = { ...newTilt(), roll: 0 }
    stepTilt(t, 0.04)
    t.roll = 80
    expect(run(t, 10, 25)).toBeLessThan(1)
  })
})
