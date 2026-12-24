import { describe, expect, it } from 'vitest'
import { rainSoon } from './rainSoon'
import { sampleShower, sampleSpell } from './samplePrecip'
import { precipSpell, stormPrecip } from './stormCenter'

describe('the sample rain and snow', () => {
  // Late in the day, so both run past midnight.
  const NOW = '2026-12-23T22:20'
  const toMs = (iso) => Date.parse(`${iso}:00Z`)
  const shower = sampleShower(NOW)
  const hourly = sampleSpell(NOW)
  const spell = precipSpell({ hourly, toMs, now: toMs(NOW) })
  const precip = stormPrecip({ hourly, toMs, start: spell.start, end: spell.end, now: toMs(NOW) })

  it('makes a shower that starts, peaks and eases', () => {
    expect(rainSoon(shower)).toMatchObject({ wet: true, snow: false, sentence: 'Rain starts around 10:30 PM, heaviest near 11:15 PM, easing by 12 AM.' })
  })

  it('makes a spell under way with both rain and snow', () => {
    expect(spell.openEnded).toBe(false)
    expect(precip.rain.fallen).toBeGreaterThan(0)
    expect(precip.rain.total).toBeGreaterThan(precip.rain.fallen)
    expect(precip.snow.total).toBeCloseTo(0.9)
  })
})
