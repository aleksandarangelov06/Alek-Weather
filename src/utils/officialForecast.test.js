import { describe, expect, it } from 'vitest'
import { officialAmount, readAmounts } from './officialForecast'

const what = (s) => readAmounts(`* WHAT...${s}\n\n* WHERE...Within 10 miles of I-35.\n\n* WHEN...Until 6 AM.`)

// Wording from real NWS alerts.
describe('readAmounts', () => {
  it.each([
    ['Heavy snow expected and a light glazing of ice possible. Total snow\naccumulations between 3 and 7 inches with localized totals up to\naround 10 inches near the I-35 corridor. Winds gusting as high as 40 mph.', { lo: 3, hi: 7, local: 10 }],
    ['Snow expected. Total snow accumulations of 3 to 8 inches. Locally higher amounts are possible around the Brian Head area.', { lo: 3, hi: 8, local: null }],
    ['Snow expected. Total snow accumulations up to 3 inches with locally higher amounts up to 5 inches in the mountains.', { lo: null, hi: 3, local: 5 }],
    ['Heavy snow. Additional snow accumulations up to 1 to 4 inches.', { lo: 1, hi: 4, additional: true }],
    ['Wet snow. Total accumulations of two to three inches.', { lo: 2, hi: 3 }],
    ['Total snow accumulations exceeding 8 inches are possible.', { lo: 8, hi: null }],
    ['Total snow accumulations between 2 and 7 inches, except between 2 and 5 inches in the valley.', { lo: 2, hi: 7 }],
    ['Blizzard conditions expected. Total snow accumulations around 2 inches.', { lo: 2, hi: 2 }],
    ['Snow above 2,000 feet. Additional snow accumulations up to two inches.', { lo: null, hi: 2 }],
  ])('reads snow: %s', (text, want) => {
    expect(what(text).snow).toMatchObject(want)
  })

  it('reads gusts', () => {
    expect(what('West winds around 30 mph with gusts up to 50 mph expected.').gust).toBe(50)
    expect(what('Northwest winds 30 to 45 mph with damaging gusts 60 to 70 mph expected.').gust).toBe(70)
    expect(what('East winds 20 to 30 mph with gusts up to 45 mph to 55 mph expected.').gust).toBe(55)
  })

  it('keeps ice apart from snow', () => {
    const a = what('Snow accumulations of 1 to 3 inches and ice accumulations of up to two tenths of an inch.')
    expect(a.snow).toMatchObject({ lo: 1, hi: 3 })
    expect(a.ice.hi).toBe(0.2)
    expect(what('Freezing rain. Ice accumulations around one quarter of an inch.').ice.hi).toBe(0.25)
  })

  it('reads rain totals but not rates', () => {
    expect(what('Flooding caused by excessive rainfall of 2 to 4 inches is possible.').rain).toMatchObject({ lo: 2, hi: 4 })
    expect(what('Heavy rain. Rainfall rates of 1 to 2 inches per hour.').rain).toBeUndefined()
  })

  it('finds nothing where there are no numbers', () => {
    expect(what('Damaging winds are possible.')).toEqual({})
    expect(readAmounts(null)).toEqual({})
  })
})

describe('officialAmount', () => {
  it('takes the first alert with that number', () => {
    const wind = { properties: { event: 'High Wind Warning', description: '* WHAT...Gusts up to 60 mph.' } }
    const snow = { properties: { event: 'Winter Storm Watch', description: '* WHAT...Total snow accumulations up to 4 inches.' } }
    expect(officialAmount([wind, snow], 'snow').alert).toBe(snow)
    expect(officialAmount([wind], 'snow')).toBeNull()
  })
})
