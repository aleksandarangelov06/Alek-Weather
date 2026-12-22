import { describe, expect, it } from 'vitest'
import { placeFromOsm } from './placeAt'

describe('placeFromOsm', () => {
  it('goes by the town, not the neighborhood', () => {
    const address = { suburb: 'Milestone', town: 'Clarksburg', county: 'Montgomery County', state: 'Maryland', country_code: 'us' }
    expect(placeFromOsm({ address }, 39.20001, -77.25)).toEqual({
      latitude: 39.2, longitude: -77.25, name: 'Clarksburg', admin1: 'Maryland', country: 'US', country_code: 'US',
    })
  })

  it('falls back to the county in open country', () => {
    expect(placeFromOsm({ address: { county: 'Perkins County', state: 'Nebraska', country_code: 'us' } }, 41, -101.5).name).toBe('Perkins County')
  })

  it('names open water, or a failed lookup, by its coordinates', () => {
    expect(placeFromOsm({ error: 'Unable to geocode' }, 30, -50).name).toBe('30.00°N, 50.00°W')
    expect(placeFromOsm(null, -33.5, 151.25).name).toBe('33.50°S, 151.25°E')
  })
})
