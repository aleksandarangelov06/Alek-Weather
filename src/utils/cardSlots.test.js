import { describe, expect, it } from 'vitest'
import { slotAt, stepAside } from './cardSlots'

// A short card, a very tall one and a middling one, 10 apart.
const cards = [{ top: 0, height: 80 }, { top: 90, height: 600 }, { top: 700, height: 200 }]

describe('slotAt', () => {
  it('stays put until the edge is well into the next card', () => {
    expect(slotAt(cards, 0, 0)).toBe(0)
    expect(slotAt(cards, 0, 100)).toBe(0)
    expect(slotAt(cards, 0, 120)).toBe(1)
  })
  it('goes past several cards, and no further than the ends', () => {
    expect(slotAt(cards, 0, 5000)).toBe(2)
    expect(slotAt(cards, 2, -5000)).toBe(0)
  })
  it('moves a tall card past a short one with a short drag', () => {
    expect(slotAt(cards, 1, -30)).toBe(1)
    expect(slotAt(cards, 1, -60)).toBe(0)
  })
})

describe('stepAside', () => {
  it('makes room for the held card, gap and all', () => {
    expect([0, 1, 2].map((i) => stepAside(cards, 0, 1, i))).toEqual([0, -90, 0])
    expect([0, 1, 2].map((i) => stepAside(cards, 2, 0, i))).toEqual([210, 210, 0])
  })
})
