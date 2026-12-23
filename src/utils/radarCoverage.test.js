import { describe, expect, it } from 'vitest'
import { WORLD_RADAR, autoRadar, betterRadar, frameAt, nextFrame, sitesNear } from './radarCoverage'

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

describe('frameAt', () => {
  it('finds the frame closest to a time', () => {
    const frames = [100, 200, 300].map((time) => ({ time }))
    expect(frameAt(frames, 210)).toBe(1)
    expect(frameAt(frames, 0)).toBe(0)
    expect(frameAt(frames, 999)).toBe(2)
  })
})

describe('autoRadar', () => {
  it('stays on the station closest to the map', () => {
    expect(autoRadar({ site: 'LWX' }, sites, baltimore, true)).toBeNull()
  })
  it('changes to a closer station, zoomed in', () => {
    expect(autoRadar({ site: 'LWX' }, sites, boston, true)).toBe(BOX)
    expect(autoRadar({ site: 'BOX' }, sites, baltimore, true)).toBe(LWX)
  })
  it('leaves the station alone under the national mosaic', () => {
    expect(autoRadar({ site: 'LWX' }, sites, boston, false)).toBeNull()
  })
  it('does not flip about the line halfway between two', () => {
    const middle = { lat: (LWX.lat + BOX.lat) / 2, lon: (LWX.lon + BOX.lon) / 2 }
    expect(autoRadar({ site: 'LWX' }, sites, middle, true)).toBeNull()
    expect(autoRadar({ site: 'BOX' }, sites, middle, true)).toBeNull()
  })
  it('goes to the world radar out of US coverage, at any zoom, and back', () => {
    expect(autoRadar({ site: 'LWX' }, sites, paris, true)).toBe(WORLD_RADAR)
    expect(autoRadar({ site: 'LWX' }, sites, paris, false)).toBe(WORLD_RADAR)
    expect(autoRadar({ mosaic: 'rv' }, sites, paris, true)).toBeNull()
    expect(autoRadar({ mosaic: 'rv' }, sites, boston, false)).toBe(BOX)
  })
  it('waits until it knows the stations and what is showing', () => {
    expect(autoRadar(null, sites, boston, true)).toBeNull()
    expect(autoRadar({ site: 'LWX' }, [], boston, true)).toBeNull()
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
