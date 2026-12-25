import { describe, it, expect } from 'vitest'
import { nearbyRainText } from './nearbyRain'

describe('nearbyRainText', () => {
  const here = { km: 0.4, direction: null }
  it("doesn't insist on rain overhead when the weather shown is dry", () => {
    expect(nearbyRainText(here)).toBe('Rain here now')
    expect(nearbyRainText(here, { dry: true })).toBe('Very light rain possible')
    expect(nearbyRainText(here, { dry: true, snow: true })).toBe('Very light snow possible')
  })
  it('still says where the nearest rain is', () => {
    expect(nearbyRainText({ km: 13, direction: 'south' }, { dry: true })).toBe('Rain 8 mi south')
  })
})
