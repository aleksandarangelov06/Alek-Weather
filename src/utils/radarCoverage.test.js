import { describe, expect, it } from 'vitest'
import { WORLD_RADAR, betterRadar, nextFrame, sitesNear } from './radarCoverage'

const LWX = { id: 'LWX', lat: 38.975, lon: -77.478 }
const BOX = { id: 'BOX', lat: 41.956, lon: -71.137 }
const sites = [LWX, BOX]
const baltimore = { lat: 39.29, lon: -76.61 }
const boston = { lat: 42.36, lon: -71.06 }
const paris = { lat: 48.86, lon: 2.35 }

describe('sitesNear', () => {
  it('lists the stations in reach, closest first', () => {
    expect(sitesNear(sites, baltimore).map((s) => s.site.id)).toEqual(['LWX'])
    expect(sitesNear(sites, { lat: 40.71, lon: -74.01 }).map((s) => s.site.id)).toEqual(['BOX', 'LWX'])
    expect(sitesNear(sites, paris)).toEqual([])
  })
})

describe('nextFrame', () => {
  const frames = ['auto', 'auto', 'hrrr', 'hrrr'].map((src) => ({ src }))
  it('plays into the forecast where there is one', () => {
    expect(nextFrame(frames, 1, true)).toBe(2)
    expect(nextFrame(frames, 3, true)).toBe(0)
  })
  it('goes round the observed frames where there is none', () => {
    expect(nextFrame(frames, 1, false)).toBe(0)
    expect(nextFrame(frames, 2, false)).toBe(0)
  })
  it('still moves through a forecast-only list', () => {
    expect(nextFrame(frames.slice(2), 1, false)).toBe(0)
    expect(nextFrame(frames.slice(2), 0, false)).toBe(1)
  })
})

describe('betterRadar', () => {
  it('offers nothing where the station on show reaches', () => {
    expect(betterRadar({ site: 'LWX' }, sites, baltimore)).toBeNull()
  })
  it('offers the closest station past its range', () => {
    expect(betterRadar({ site: 'LWX' }, sites, boston)).toBe(BOX)
    expect(betterRadar({ site: 'BOX' }, sites, baltimore)).toBe(LWX)
  })
  it('offers the world radar where no station reaches', () => {
    expect(betterRadar({ site: 'LWX' }, sites, paris)).toBe(WORLD_RADAR)
    expect(betterRadar({ mosaic: 'mrms' }, sites, paris)).toBe(WORLD_RADAR)
  })
  it('keeps the station where nothing closer reaches either', () => {
    expect(betterRadar({ site: 'LWX' }, sites, { lat: 35.5, lon: -77.4 })).toBeNull()
  })
  it('leaves the national mosaic, the world radar and an unknown station alone', () => {
    expect(betterRadar({ mosaic: 'mrms' }, sites, boston)).toBeNull()
    expect(betterRadar({ mosaic: 'rv' }, sites, paris)).toBeNull()
    expect(betterRadar({ site: 'XXX' }, sites, paris)).toBeNull()
    expect(betterRadar(null, sites, paris)).toBeNull()
  })
})
