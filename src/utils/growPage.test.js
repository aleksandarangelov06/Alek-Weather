import { describe, expect, it } from 'vitest'
import { boxFrame, cardFrame, clipFrames, stillFrames } from './growPage'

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

  it('keeps what is behind the page to the same box, all the way', () => {
    const a = { left: 20, top: 300, s: 0.25, h: 200, r: 40 }
    const frames = clipFrames(a, { left: 0, top: 0, s: 1, h: 800, r: 0 }, page)
    const boxOf = ({ clipPath }) => clipPath.match(/-?[\d.]+(?=px)/g).map(Number)
    expect(boxOf(frames[0])).toEqual([300, 280, 450, 20, 10])
    // Halfway: 0.625 of the size, showing 500 of its 800.
    const [top, right, bottom, left] = boxOf(frames[8])
    expect(400 - left - right).toBeCloseTo(400 * 0.625)
    expect(800 - top - bottom).toBeCloseTo(500 * 0.625)
    expect(boxOf(frames.at(-1))).toEqual([0, 0, 0, 0, 0])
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
