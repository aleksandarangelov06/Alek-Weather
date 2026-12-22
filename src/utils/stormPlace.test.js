import { beforeAll, describe, expect, it } from 'vitest'
import { loadPlaces, placeKind } from './stormPlace'

let places
beforeAll(async () => { places = await loadPlaces() })
const kind = (lat, lon) => placeKind(places, lat, lon).kind

describe('placeKind', () => {
  it.each([
    ['Des Moines, Iowa', 41.59, -93.62, 'wind'],
    ['College Park, Maryland', 38.98, -76.94, 'wind'],
    ['St. Clements, Manitoba', 50.27, -96.67, 'wind'],
    ['Assen, Netherlands', 52.99, 6.56, 'wind'],
    ['Key West, Florida', 24.56, -81.78, 'coast'],
    ['Ocean City, Maryland', 38.34, -75.08, 'coast'],
    ['Virginia Beach, Virginia', 36.85, -75.98, 'coast'],
    ['Santa Monica, California', 34.02, -118.49, 'coast'],
    ['Muskegon, on Lake Michigan', 43.23, -86.25, 'coast'],
    ['Brighton, England', 50.82, -0.14, 'coast'],
    ['Honolulu, Hawaii', 21.31, -157.86, 'coast'],
    ['Aspen, Colorado', 39.19, -106.82, 'mountains'],
    ['Banff, Alberta', 51.18, -115.57, 'mountains'],
    ['Zermatt, Switzerland', 46.02, 7.75, 'mountains'],
    ['Queenstown, New Zealand', -45.03, 168.66, 'mountains'],
    ['Miami, Florida', 25.76, -80.19, 'city'],
    ['Chicago, Illinois', 41.88, -87.63, 'city'],
    ['Tokyo', 35.69, 139.69, 'city'],
    ['Sydney', -33.87, 151.21, 'city'],
  ])('%s', (_, lat, lon, expected) => {
    expect(kind(lat, lon)).toBe(expected)
  })

  it('puts palms on warm shores and none on cold ones', () => {
    const palms = (lat, lon) => placeKind(places, lat, lon).palms
    expect(palms(24.56, -81.78)).toBe(true)   // Key West
    expect(palms(34.02, -118.49)).toBe(true)  // Santa Monica
    expect(palms(43.70, 7.27)).toBe(true)     // Nice
    expect(palms(43.66, -70.26)).toBe(false)  // Portland, Maine
    expect(palms(50.82, -0.14)).toBe(false)   // Brighton
  })

  it('stands mountains behind a city that has them', () => {
    expect(placeKind(places, 40.76, -111.89)).toMatchObject({ kind: 'city', peaks: true }) // Salt Lake City
    expect(placeKind(places, 41.88, -87.63).peaks).toBe(false)
  })

  it('falls back to open land with no position, or off the map', () => {
    expect(kind(undefined, undefined)).toBe('wind')
    expect(kind(89, 0)).toBe('wind')
  })
})
