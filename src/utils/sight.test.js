import { describe, it, expect } from 'vitest'
import { roughSight, seesTooFar, sightFrom } from './sight'

const MI = 1609.344
const at = (km, miles, over = {}) => ({ km, seenM: miles * MI, humidity: 100, baseM: Infinity, bad: false, ...over })
const miles = (stations) => sightFrom(stations).meters / MI

describe('sightFrom', () => {
  it('takes a sound station close by at its word', () => {
    expect(sightFrom([at(3, 0.5), at(30, 10)])).toEqual({ meters: 0.5 * MI, estimated: false })
  })
  it('sees fog in Bel Air on December 24, 2026, past a sensor that said 7 miles', () => {
    const others = [at(24, 1.5, { baseM: 91.44 }), at(50, 6, { baseM: 335 }), at(57, 8, { baseM: 1372 })]
    expect(miles([at(13, 7, { baseM: 60.96, bad: true }), ...others])).toBeCloseTo(1.8, 1)
    // With its cloud higher, a bad sensor's station is left out.
    expect(miles([at(13, 7, { baseM: 122, bad: true }), ...others])).toBeCloseTo(3.1, 1)
  })
  it('uses a bad sensor when there is nothing else', () => {
    expect(miles([at(13, 7, { bad: true })])).toBeCloseTo(7)
    expect(sightFrom([])).toBeNull()
  })
})

it('rounds an estimate to half a mile', () => {
  expect(roughSight(1.8 * MI)).toBeCloseTo(2 * MI)
  expect(roughSight(0.4 * MI)).toBeCloseTo(0.4 * MI)
})

describe('seesTooFar', () => {
  const csv = (far, near) => ['station,valid,relh,vsby,skyc1,skyl1,skyc2,skyl2,skyc3,skyl3',
    ...Array(far).fill('0W3,2026-01-01 00:15,100.00,7.00,OVC,200.00,,,,'),
    ...Array(near).fill('0W3,2026-01-01 00:15,100.00,1.00,SCT,100.00,OVC,200.00,,'),
    ...Array(50).fill('0W3,2026-01-01 00:15,60.00,10.00,CLR,,,,,')].join('\n')
  it('needs enough low cloud, and miles seen under much of it', () => {
    expect(seesTooFar(csv(8, 12))).toBe(true)
    expect(seesTooFar(csv(2, 18))).toBe(false)
    expect(seesTooFar(csv(5, 5))).toBe(false)
  })
})
