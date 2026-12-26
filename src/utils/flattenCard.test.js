import { afterEach, describe, expect, it, vi } from 'vitest'
import { flattenCard } from './tactilePress'

const inside = (card) => ({ closest: (sel) => (sel === '.sortable-block' ? card : null) })

describe('flattenCard', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('stops every spring on the card and says how far down it was', () => {
    vi.stubGlobal('getComputedStyle', () => ({ scale: '0.975', translate: 'none' }))
    const anims = [{ cancel: vi.fn() }, { cancel: vi.fn() }]
    expect(flattenCard(inside({ getAnimations: () => anims }))).toBe(0.975)
    anims.forEach((a) => expect(a.cancel).toHaveBeenCalledOnce())
  })

  it('leaves a card at rest, or no card at all, alone', () => {
    expect(flattenCard(inside({ getAnimations: () => [] }))).toBe(1)
    expect(flattenCard(inside(null))).toBe(1)
    expect(flattenCard(null)).toBe(1)
  })
})
