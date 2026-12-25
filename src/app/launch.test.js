import { afterEach, describe, expect, it, vi } from 'vitest'

const BEL_AIR = { name: 'Bel Air', latitude: 39.536, longitude: -76.348 }
const COLLEGE_PARK = { name: 'College Park', latitude: 38.981, longitude: -76.937 }

// Opened with Bel Air left in the address, the phone at College Park.
async function launch(isApp) {
  vi.resetModules()
  vi.doMock('../utils/version', async (actual) => ({ ...await actual(), IS_ANDROID_APP: isApp }))
  const store = {
    'alek-weather-home': JSON.stringify(BEL_AIR), 'alek-weather-saved': JSON.stringify([COLLEGE_PARK]), 'alek-weather-open-to': 'nearest',
  }
  vi.stubGlobal('localStorage', { getItem: (k) => store[k] ?? null, setItem: () => {} })
  vi.stubGlobal('window', {
    matchMedia: () => ({ matches: true }),
    location: { search: '?place=Bel+Air&lat=39.5360&lon=-76.3480' },
    AndroidLocation: isApp ? { lastKnown: () => JSON.stringify({ lat: 38.986, lon: -76.943, at: Date.now() }) } : undefined,
  })
  return (await import('./launch')).LAUNCH
}
afterEach(() => { vi.unstubAllGlobals(); vi.doUnmock('../utils/version') })

describe('LAUNCH', () => {
  it('goes by where the phone is when Android brings the app back with its old address', async () => {
    expect(await launch(true)).toMatchObject({ place: { name: 'College Park' }, byFix: true })
  })
  it('still opens a link in a browser', async () => {
    expect(await launch(false)).toMatchObject({ place: { name: 'Bel Air' }, linked: true })
  })
})
