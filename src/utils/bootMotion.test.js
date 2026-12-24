import { describe, expect, it } from 'vitest'
import { groupPieces } from './bootMotion'

describe('groupPieces', () => {
  it('joins neighbours that move together and keeps the painting order', () => {
    expect(groupPieces([[0], [0], [1, 2], [1, 3], [0], []])).toEqual([
      { chain: [0], pieces: [0, 1] },
      { chain: [1, 2], pieces: [2] },
      { chain: [1, 3], pieces: [3] },
      { chain: [0], pieces: [4] },
      { chain: [], pieces: [5] },
    ])
  })
})
