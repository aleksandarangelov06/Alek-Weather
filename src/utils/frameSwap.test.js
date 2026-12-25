import { afterEach, describe, expect, it, vi } from 'vitest'
import { swapLayers, whenPainted } from './frameSwap'

const layer = () => {
  const el = { style: {}, animate: vi.fn() }
  return { el, opacity: null, getContainer: () => el, setOpacity(v) { this.opacity = v } }
}

afterEach(() => vi.unstubAllGlobals())

describe('radar frame swaps', () => {
  it('has a frame painted, still hidden, before it takes over', () => {
    const queue = []
    vi.stubGlobal('requestAnimationFrame', (f) => queue.push(f))
    const next = layer()
    const then = vi.fn()
    whenPainted(next, then)
    expect(next.el.style.willChange).toBe('opacity')
    expect(Number(next.el.style.opacity)).toBeGreaterThan(0)
    expect(Number(next.el.style.opacity)).toBeLessThan(0.05)
    let frames = 0
    while (queue.length) {
      expect(then).not.toHaveBeenCalled()
      queue.shift()()
      frames++
    }
    expect(then).toHaveBeenCalledOnce()
    expect(frames).toBeGreaterThan(2)
    expect(next.opacity).toBeNull()
  })

  it('cuts, with no fade to flash or pulse', () => {
    const [next, prev] = [layer(), layer()]
    swapLayers(next, prev)
    expect([next.opacity, prev.opacity]).toEqual([1, 0])
    expect(next.el.animate).not.toHaveBeenCalled()
    expect(prev.el.animate).not.toHaveBeenCalled()
  })
})
