import { describe, it, expect } from 'vitest'
import { distanceKm, nearestSavedPlace, chooseOpenPlace, followedPlace, openToDesc, parseFix, MAX_FIX_AGE_MS } from './openPlace'

const BEL_AIR = { name: 'Bel Air', latitude: 39.536, longitude: -76.348 }
const COLLEGE_PARK = { name: 'College Park', latitude: 38.981, longitude: -76.937 }
const at = (place, extra = {}) => ({ latitude: place.latitude, longitude: place.longitude, at: NOW, ...extra })

const NOW = Date.UTC(2026, 11, 8, 13, 0)
const campus = { latitude: 38.986, longitude: -76.943, at: NOW } // McKeldin Library
const baltimore = { latitude: 39.29, longitude: -76.61, at: NOW }

describe('distanceKm', () => {
  it('measures the commute', () => {
    expect(distanceKm(BEL_AIR, COLLEGE_PARK)).toBeGreaterThan(75)
    expect(distanceKm(BEL_AIR, COLLEGE_PARK)).toBeLessThan(85)
    expect(distanceKm(BEL_AIR, BEL_AIR)).toBe(0)
  })
})

describe('nearestSavedPlace', () => {
  const places = { home: BEL_AIR, cities: [COLLEGE_PARK] }

  it('finds the saved place the phone is at', () => {
    expect(nearestSavedPlace(campus, places)).toBe(COLLEGE_PARK)
    expect(nearestSavedPlace(at(BEL_AIR), places)).toBe(BEL_AIR)
  })

  it('finds none when the phone is far from all of them', () => {
    expect(nearestSavedPlace(baltimore, places)).toBeNull()
  })

  it('counts Home once even when it is also saved', () => {
    expect(nearestSavedPlace(at(BEL_AIR), { home: BEL_AIR, cities: [{ ...BEL_AIR }, COLLEGE_PARK] })).toBe(BEL_AIR)
  })
})

describe('chooseOpenPlace', () => {
  const base = { home: BEL_AIR, cities: [COLLEGE_PARK], now: NOW }

  it('opens to College Park on campus', () => {
    expect(chooseOpenPlace({ ...base, openTo: 'nearest', fix: campus })).toBe(COLLEGE_PARK)
  })

  it('opens to Home when set to Home, wherever the phone is', () => {
    expect(chooseOpenPlace({ ...base, openTo: 'home', fix: campus })).toBe(BEL_AIR)
  })

  it('falls back to Home far from every saved place, or without a fix', () => {
    expect(chooseOpenPlace({ ...base, openTo: 'nearest', fix: baltimore })).toBe(BEL_AIR)
    expect(chooseOpenPlace({ ...base, openTo: 'nearest', fix: null })).toBe(BEL_AIR)
  })

  it('ignores a fix from too long ago', () => {
    const old = { ...campus, at: NOW - MAX_FIX_AGE_MS - 1 }
    expect(chooseOpenPlace({ ...base, openTo: 'nearest', fix: old })).toBe(BEL_AIR)
  })

  it('uses the first saved place when there is no Home', () => {
    expect(chooseOpenPlace({ home: null, cities: [COLLEGE_PARK, BEL_AIR], openTo: 'home', now: NOW })).toBe(COLLEGE_PARK)
  })
})

describe('followedPlace', () => {
  it('follows the place the app last opened to', () => {
    expect(followedPlace({ openTo: 'nearest', autoPlace: { ...COLLEGE_PARK }, home: BEL_AIR, cities: [COLLEGE_PARK] })).toBe(COLLEGE_PARK)
  })

  it('stops following a place that is no longer saved', () => {
    expect(followedPlace({ openTo: 'nearest', autoPlace: COLLEGE_PARK, home: BEL_AIR, cities: [] })).toBeNull()
  })

  it('does nothing when set to Home', () => {
    expect(followedPlace({ openTo: 'home', autoPlace: COLLEGE_PARK, home: BEL_AIR, cities: [COLLEGE_PARK] })).toBeNull()
  })
})

describe('openToDesc', () => {
  it('says why it can\'t work before what it does', () => {
    expect(openToDesc('home', { refused: true, places: 3, app: true })).toContain('your phone’s settings')
    expect(openToDesc('home', { places: 1 })).toContain('Save another place')
    expect(openToDesc('home', { places: 2 })).toMatch(/instead of Home\.$/)
    expect(openToDesc('nearest', { places: 2, app: true })).toContain('widgets')
  })
})

describe('parseFix', () => {
  it('reads the shell\'s answer, as a string or an event detail', () => {
    expect(parseFix('{"lat":38.98,"lon":-76.94,"at":5}')).toEqual({ latitude: 38.98, longitude: -76.94, at: 5 })
    expect(parseFix({ lat: 1, lon: 2 })).toEqual({ latitude: 1, longitude: 2, at: null })
    expect(parseFix('')).toBeNull()
    expect(parseFix(null)).toBeNull()
  })
})
