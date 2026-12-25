import { describe, expect, it } from 'vitest'
import { officialSnowDay } from './stormReading'

const units = { precip: 'mm' }
const hour = (from, snow) => ({ from, snow })
const storm = (hours, over = {}) => ({ kind: 'snow', official: { value: { lo: 2, hi: 3 } }, hours, ...over })
const friday = [hour('2026-12-24T23:00', 0), hour('2026-12-25T02:00', 0.3), hour('2026-12-25T04:00', 0.4)]

describe('officialSnowDay', () => {
  it('gives the alert\'s amount to the day the snow falls', () => {
    const day = officialSnowDay(storm(friday), units)
    expect({ ...day, words: day.words.replace(/\u00a0/g, ' ') }).toEqual({ date: '2026-12-25', words: '5 to 8 cm' })
  })
  it('leaves the days alone when it is split, or there is no official amount', () => {
    expect(officialSnowDay(storm([hour('2026-12-24T22:00', 0.3), ...friday]), units)).toBeNull()
    expect(officialSnowDay(storm(friday, { official: null }), units)).toBeNull()
    expect(officialSnowDay(storm(friday, { kind: 'rain' }), units)).toBeNull()
    expect(officialSnowDay(null, units)).toBeNull()
  })
})
