import { afterEach, describe, expect, it, vi } from 'vitest'
import { STALE_MS } from './useStaleRefresh'
import { loadLastReading } from './useWeather'

const place = { latitude: 40, longitude: -75 }
const saved = (extra) => {
  const store = { 'alek-weather-reading:40.00,-75.00': JSON.stringify({ location: place, weather: { current: {} }, ...extra }) }
  vi.stubGlobal('localStorage', { getItem: (k) => store[k] ?? null, setItem: () => {}, removeItem: () => {} })
}
afterEach(() => vi.unstubAllGlobals())

describe('loadLastReading', () => {
  it('counts a reading named by older rules as stale, but still shows it', () => {
    saved({ updated: Date.now() - 1000 })
    const r = loadLastReading(place)
    expect(r.weather).toBeTruthy()
    expect(Date.now() - r.updated).toBeGreaterThanOrEqual(STALE_MS)
  })

  it('leaves a current one its own time', () => {
    const updated = Date.now() - 1000
    saved({ updated, rules: 4 })
    expect(loadLastReading(place).updated).toBe(updated)
  })
})
