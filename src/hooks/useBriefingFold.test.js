import { describe, expect, it } from 'vitest'
import { briefingPush } from './useBriefingFold'

describe('briefingPush', () => {
  it('moves a briefing the screen cuts through to just below it', () => {
    expect(briefingPush(573, 690, 602)).toBe(29)
  })
  it('leaves one that fits', () => {
    expect(briefingPush(610, 730, 923)).toBe(0)
  })
  it('leaves one that already starts below the screen', () => {
    expect(briefingPush(700, 820, 667)).toBe(0)
  })
  it('leaves one that would need a big gap', () => {
    expect(briefingPush(500, 700, 667)).toBe(0)
  })
})
