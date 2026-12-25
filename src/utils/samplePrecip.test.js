import { describe, expect, it } from 'vitest'
import { rainSoon } from './rainSoon'
import { sampleShower } from './samplePrecip'

describe('the sample rain', () => {
  // Late in the day, so it runs past midnight.
  const NOW = '2026-12-23T22:20'
  const shower = sampleShower(NOW)

  it('makes a shower that starts, peaks and eases', () => {
    expect(rainSoon(shower)).toMatchObject({ wet: true, snow: false, sentence: 'Rain starts around 10:30 PM, heaviest near 11:15 PM, easing by 12 AM.' })
  })
})
