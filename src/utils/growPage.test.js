import { describe, expect, it } from 'vitest'
import { boxFrame, cardFrame, isSteady, stillFrames } from './growPage'

const page = { width: 400, height: 800 }

describe('cardFrame', () => {
  it('puts the page exactly over the card', () => {
    const box = { left: 20, top: 300, width: 100, height: 50 }
    const { transform, clipPath } = cardFrame(box, page, 10)
    const [, x, y, s] = transform.match(/translate\((.+)px, (.+)px\) scale\((.+)\)/).map(Number)
    // Scaled about the middle, then moved: where the page's top left corner ends up.
    expect(page.width / 2 * (1 - s) + x).toBeCloseTo(box.left)
    expect(page.height / 2 * (1 - s) + y).toBeCloseTo(box.top)
    expect(page.width * s).toBeCloseTo(box.width)
    const [, bottom, radius] = clipPath.match(/0px 0px (.+)px 0px round (.+)px/).map(Number)
    expect((page.height - bottom) * s).toBeCloseTo(box.height)
    expect(radius * s).toBeCloseTo(10)
  })

  it('never clips by less than nothing for a card taller than the page', () => {
    expect(cardFrame({ left: 0, top: 0, width: 400, height: 900 }, page).clipPath).toContain('0px 0px 0px 0px')
  })
})

describe('boxFrame', () => {
  it('shows as much of the page as the clip it stands in for', () => {
    const { clipPath } = cardFrame({ left: 20, top: 300, width: 100, height: 50 }, page, 10)
    expect(boxFrame(clipPath, page.height)).toEqual({ height: '200px', borderRadius: '40px' })
    expect(boxFrame('inset(0px 0px 0px 0px round 0px)', 800)).toEqual({ height: '800px', borderRadius: '0px' })
    // As browsers shorten it.
    expect(boxFrame('inset(0px round 12px)', 800)).toEqual({ height: '800px', borderRadius: '12px' })
  })
})

describe('stillFrames', () => {
  it('keeps the sky inside a page still on the screen as the page moves', () => {
    const a = { left: 0, top: 0, s: 1 }
    const b = { left: 210, top: 480, s: 0.4 }
    const frames = stillFrames(a, b)
    frames.forEach(({ transform }, i) => {
      const t = i / (frames.length - 1)
      const at = (key) => a[key] + (b[key] - a[key]) * t
      const [, x, y, s] = transform.match(/translate\((.+)px, (.+)px\) scale\((.+)\)/).map(Number)
      // The sky's corner, then its width, once the page has moved and scaled them.
      expect(at('left') + x * at('s')).toBeCloseTo(0)
      expect(at('top') + y * at('s')).toBeCloseTo(0)
      expect(s * at('s')).toBeCloseTo(1)
    })
  })
})

describe('isSteady', () => {
  it('waits out a slow first frame, but not for good', () => {
    expect(isSteady([0])).toBe(false)
    expect(isSteady([0, 16, 33])).toBe(true)
    expect(isSteady([0, 60, 76])).toBe(false)
    expect(isSteady([0, 60, 76, 93])).toBe(true)
    expect(isSteady([0, 60, 121])).toBe(true)
  })
})
