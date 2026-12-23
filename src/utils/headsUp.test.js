import { describe, it, expect } from 'vitest'
import { dayHeadsUp } from './headsUp'

const toC = (f) => `${Math.round((f - 32) * 5 / 9)}°`
const fmt = { temp: toC, wind: (v) => `${v} mph`, rain: (v) => `${v} in`, snow: (v) => `${v} in` }
const titles = (o) => dayHeadsUp({ fmt, ...o }).map(x => x.title)
const day = (hi, lo = hi - 10) => ({ temperature_2m_max: [hi], temperature_2m_min: [lo] })

describe('dayHeadsUp titles', () => {
  it('names the record a day could break or come close to', () => {
    const normals = { recordHigh: { value: 63, year: 1998 }, recordLow: { value: 5, year: 1983 } }
    expect(titles({ daily: day(65), normals })).toEqual(['Could break the 17° record'])
    expect(titles({ daily: day(63), normals })).toEqual(['Close to the 17° record'])
    expect(titles({ daily: day(20, 3), normals })).toEqual(['Could break the -15° record low'])
  })
  it('counts the degrees in the reader\'s own unit', () => {
    const normals = { avgHigh: 41, highHigh: 50, highLow: 32 }
    expect(titles({ daily: day(59), normals })).toEqual(['10° above normal'])
    expect(titles({ daily: day(23), normals })).toEqual(['10° below normal'])
    expect(titles({ daily: day(59), yesterday: { max: 41 } })).toEqual(['10° warmer than yesterday'])
  })
  it('gives both ends of a big swing', () => {
    expect(titles({ daily: day(68, 36) })).toEqual(['Swings from 2° to 20°'])
  })
})
