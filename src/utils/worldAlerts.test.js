import { describe, expect, it } from 'vitest'
import { fromGermany, hasNwsAlerts, hasWorldAlerts } from './worldAlerts'

describe('who is asked for alerts', () => {
  it('asks Norway about Svalbard', () => {
    expect(hasWorldAlerts({ country_code: 'SJ', latitude: 78.2, longitude: 15.6 })).toBe(true)
  })
  it('asks Canada too when a place near the border has no country', () => {
    const toronto = { latitude: 43.65, longitude: -79.38 }
    expect(hasWorldAlerts(toronto)).toBe(true)
    expect(hasNwsAlerts(toronto)).toBe(true)
    expect(hasWorldAlerts({ ...toronto, country_code: 'US' })).toBe(false)
    expect(hasWorldAlerts({ latitude: 29.76, longitude: -95.37 })).toBe(false)
  })
})

describe('German alerts', () => {
  const alert = (EVENT, more) => fromGermany({ id: 'x', properties: { EC_GROUP: 'THUNDERSTORM', EVENT, SEVERITY: 'Severe', ...more } })?.properties
  it('calls an early notice a watch', () => {
    expect(alert('VORABINFORMATION SCHWERES GEWITTER')).toMatchObject({ event: 'Severe Thunderstorm Watch', severity: 'Moderate' })
    expect(alert('SCHWERES GEWITTER')).toMatchObject({ event: 'Severe Thunderstorm Warning', severity: 'Severe' })
    expect(alert('TEST-VORABINFORMATION UNWETTER')).toBeUndefined()
  })
})
