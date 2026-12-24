import { describe, expect, it } from 'vitest'
import { ahead, arrowsAt, parseStormTracks } from './stormTracks'

const VALID = '2026-12-24T05:14:54Z'
const cell = (lon, lat, props = {}) => ({
  geometry: { coordinates: [lon, lat] },
  properties: { drct: 270, sknt: 40, max_dbz: 50, vil: 12, valid: VALID, ...props },
})
const parse = (...features) => parseStormTracks({ features })

describe('parseStormTracks', () => {
  it('turns where a storm comes from into where it is heading', () => {
    expect(parse(cell(-77, 39))[0].toward).toBe(90)
    expect(parse(cell(-77, 39, { drct: 184 }))[0].toward).toBe(4)
  })

  it('leaves out weak storms and ones with no motion yet', () => {
    expect(parse(cell(-77, 39, { max_dbz: 40 }), cell(-80, 39, { vil: 1 }), cell(-84, 39, { drct: 0, sknt: 0 }))).toEqual([])
  })

  it('counts a storm two stations track once, as the stronger', () => {
    const out = parse(cell(-77, 39, { max_dbz: 48 }), cell(-77.03, 39.02, { max_dbz: 55 }))
    expect(out.map((s) => s.lon)).toEqual([-77.03])
  })

  it('drops one going against all those around it', () => {
    const out = parse(cell(-77, 39), cell(-77.5, 39), cell(-77, 39.5), cell(-77.5, 39.5, { drct: 90 }))
    expect(out).toHaveLength(3)
    expect(out.every((s) => s.toward === 90)).toBe(true)
  })

  it('survives an empty or odd feed', () => {
    expect(parseStormTracks(null)).toEqual([])
    expect(parse({ properties: null, geometry: null })).toEqual([])
  })
})

describe('arrows', () => {
  const storm = { lat: 39, lon: -77, toward: 0, kt: 60, time: 1000 }

  it('goes a degree of latitude north in an hour at 60 knots', () => {
    expect(ahead(storm, 60)[0]).toBeCloseTo(40)
    expect(ahead(storm, 60)[1]).toBeCloseTo(-77)
  })

  it('sits where the storm was at the frame', () => {
    const [a] = arrowsAt([storm], 1000 + 600)
    expect(a.at[0]).toBeCloseTo(39 + 1 / 6)
    expect(a.toward).toBe(0)
  })

  it('leaves out storms last seen long before or after the frame', () => {
    expect(arrowsAt([storm], 1000 + 3600)).toEqual([])
    expect(arrowsAt([storm], 1000 - 3600)).toEqual([])
  })
})
