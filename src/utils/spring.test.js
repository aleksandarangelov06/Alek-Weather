import { describe, expect, it } from 'vitest'
import { spring, springAt } from './spring'

describe('spring', () => {
  const soft = { period: 0.44, damping: 0.66 }

  it('starts at rest, passes its mark once by a little and settles on it', () => {
    const at = Array.from({ length: 200 }, (_, i) => springAt(i / 200, soft))
    expect(at[0]).toBe(0)
    expect(at[1]).toBeLessThan(0.02)
    expect(Math.max(...at)).toBeGreaterThan(1.03)
    expect(Math.max(...at)).toBeLessThan(1.1)
    expect(at.at(-1)).toBeCloseTo(1, 2)
  })

  it('uses the plain curve where linear() is unknown', () => {
    const { ms, easing } = spring({ ...soft, fallback: 'ease' })
    expect(easing).toBe('ease')
    expect(ms).toBeGreaterThan(300)
    expect(ms).toBeLessThan(800)
  })
})
