import { describe, it, expect, vi, afterEach } from 'vitest'
import { asNwsReport, freshReports, newerReport } from './freshReports'

// Harford County Airport at 3:15 PM on December 24, 2026.
const HARFORD = {
  station: '0W3', network: 'MD_ASOS', name: 'Churchville', utc_valid: '2026-12-24T20:15:00Z',
  tmpf: 64.4, dwpf: 64.4, relh: 100, feel: 64.4, vsby: 6, skyc1: 'OVC', skyl1: 200, wxcodes: 'BR',
}
afterEach(() => vi.unstubAllGlobals())

describe('freshReports', () => {
  it('reads a report as the NWS would give it', () => {
    const r = asNwsReport(HARFORD, 'K0W3')
    expect(r.presentWeather).toEqual([{ weather: 'fog', intensity: null }])
    expect(r.temperature.value).toBeCloseTo(18)
    expect(r.visibility.value).toBeCloseTo(9656, 0)
    expect(r.cloudLayers[0]).toMatchObject({ amount: 'OVC', base: { value: 60.96 } })
  })
  it('knows light from heavy, skips weather only nearby, and leaves ice pellets to the NWS', () => {
    const weather = (wxcodes) => asNwsReport({ ...HARFORD, wxcodes }, 'K0W3')?.presentWeather
    expect(weather('-RA BR')[0]).toEqual({ weather: 'rain', intensity: 'light' })
    expect(weather('+TSRA').map((w) => w.weather)).toEqual(['thunderstorms', 'rain'])
    expect(weather('VCTS')).toEqual([])
    expect(weather(null)).toEqual([])
    expect(weather('+TSRAGR').map((w) => w.weather)).toEqual(['thunderstorms', 'hail', 'rain'])
    expect(weather('-PL')).toBeUndefined()
  })
  it('asks for all of them at once, and does without when the feed is down', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ data: [HARFORD, { ...HARFORD, network: 'MD_DCP', wxcodes: null }] }) })))
    expect((await freshReports(['K0W3', 'KMTN'])).K0W3.presentWeather).toHaveLength(1)
    expect(fetch.mock.calls[0][0]).toContain('station=0W3&station=MTN')
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('down') }))
    expect(await freshReports(['K0W3'])).toEqual({})
  })
  it('takes the newer report, with what only the NWS says', () => {
    const nws = { timestamp: '2026-12-24T19:15:00+00:00', stationName: 'Harford County Airport', elevation: { value: 125 } }
    const fresh = asNwsReport(HARFORD, 'K0W3')
    expect(newerReport(nws, fresh)).toMatchObject({ timestamp: HARFORD.utc_valid, stationName: 'Harford County Airport', elevation: { value: 125 } })
    expect(newerReport({ ...nws, timestamp: '2026-12-24T20:15:00+00:00' }, fresh).presentWeather).toBeUndefined()
    expect(newerReport(null, fresh)).toBe(fresh)
    expect(newerReport(nws, undefined)).toBe(nws)
  })
})
