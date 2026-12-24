import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { loadForecast } from './useWeather'
import { clearNwsPoints } from '../utils/nwsPoints'
import { clearRainCheck } from '../utils/rainCheck'

const NOW = new Date('2026-07-16T18:00:00Z')
const HANG = Symbol('hang')
// Inland Maryland, near Bel Air: inside the NWS and MRMS domains.
const LOC = { latitude: 39.536, longitude: -76.348, name: 'Bel Air' }

const openMeteo = () => ({
  timezone: 'UTC',
  current: { time: '2026-07-16T18:00', weather_code: 1, temperature_2m: 80 },
  hourly: { time: ['2026-07-16T18:00'], weather_code: [1] },
  daily: { time: ['2026-07-16'], weather_code: [1] },
  minutely_15: { time: [], precipitation: [] },
})

function fakeNetwork(routes) {
  return vi.fn((url, init = {}) => {
    const route = routes.find(([match]) => url.includes(match))
    const body = route ? route[1](url) : null
    if (body === HANG) {
      return new Promise((_, reject) => {
        init.signal?.addEventListener('abort', () => reject(init.signal.reason))
      })
    }
    const ok = body != null
    return Promise.resolve({ ok, status: ok ? 200 : 404, json: async () => body })
  })
}

function timeoutOnFakeClock(ms) {
  const c = new AbortController()
  setTimeout(() => c.abort(new DOMException('timed out', 'TimeoutError')), ms)
  return c.signal
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  vi.spyOn(AbortSignal, 'timeout').mockImplementation(timeoutOnFakeClock)
  clearNwsPoints()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('loadForecast', () => {
  it('shows the Open-Meteo forecast when every NWS request stalls', async () => {
    vi.stubGlobal('fetch', fakeNetwork([
      ['api.open-meteo.com', openMeteo],
      ['air-quality-api', () => ({ current: { us_aqi: 20 } })],
      ['api.weather.gov', () => HANG],
      ['mapservices.weather.noaa.gov', () => HANG],
      ['rainviewer', () => HANG],
    ]))

    let settled = false
    const pending = loadForecast(LOC).then((r) => { settled = true; return r })

    await vi.advanceTimersByTimeAsync(3000)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1000)
    expect(settled).toBe(true)

    // ...and the Open-Meteo values go out, with the overlay still to come.
    const { data, alertFeatures, nwsLate } = await pending
    expect(data.current.weather_code).toBe(1)
    expect(alertFeatures).toEqual([])
    expect(data.radarClear).toBeNull()
    expect(nwsLate).toBeInstanceOf(Promise)

    // Past the budget NWS gives up with nothing to add.
    await vi.advanceTimersByTimeAsync(10000)
    await expect(nwsLate).resolves.toBeNull()
  })

  it('tells alerts it could not check from there being none', async () => {
    const load = (alerts) => {
      vi.stubGlobal('fetch', vi.fn((url) => {
        const reply = (body, status = body != null ? 200 : 404) => Promise.resolve({ ok: status === 200, status, json: async () => body })
        if (url.includes('api.open-meteo.com')) return reply(openMeteo())
        if (url.includes('api.weather.gov/alerts')) return alerts(reply)
        return reply(null)
      }))
      const pending = loadForecast({ ...LOC, country_code: 'US' })
      return vi.advanceTimersByTimeAsync(12000).then(() => pending).then((r) => r.alertsResult)
    }
    await expect(load((reply) => reply({ features: [] }))).resolves.toEqual({ features: [], failed: false })
    await expect(load((reply) => reply(null, 503))).resolves.toEqual({ features: [], failed: true })
    await expect(load(() => Promise.reject(new TypeError('offline')))).resolves.toEqual({ features: [], failed: true })
  })

  it('lays a slow NWS overlay on afterwards instead of holding the reading', async () => {
    let answerHourly
    const hourly = new Promise((resolve) => { answerHourly = resolve })
    const om = openMeteo()
    om.hourly = { ...om.hourly, temperature_2m: [80], is_day: [1], precipitation_probability: [0] }
    vi.stubGlobal('fetch', vi.fn((url) => {
      const reply = (body) => Promise.resolve({ ok: body != null, status: body != null ? 200 : 404, json: async () => body })
      if (url.includes('api.open-meteo.com')) return reply(om)
      if (url.includes('/points/')) return reply({ properties: { forecastHourly: 'https://api.weather.gov/hourly' } })
      if (url.includes('api.weather.gov/hourly')) return hourly.then(reply)
      if (url.includes('api.weather.gov/alerts')) return reply({ features: [] })
      return reply(null)
    }))

    const pending = loadForecast(LOC)
    await vi.advanceTimersByTimeAsync(4000)
    const { data, nwsLate } = await pending
    expect(data.current.temperature_2m).toBe(80) // Open-Meteo's
    expect(data.current.nws_forecast).toBeUndefined()

    answerHourly({ properties: { periods: [{
      startTime: '2026-07-16T18:00:00Z', icon: 'https://api.weather.gov/icons/land/day/ovc', temperature: 77,
    }] } })
    await vi.advanceTimersByTimeAsync(0)
    const late = await nwsLate
    expect(late.data.current.temperature_2m).toBe(77) // NWS hour stamped on
    expect(data.current.temperature_2m).toBe(80) // the reading already out is untouched
  })

  it('shows a chosen model in place of the NWS, and Open-Meteo when the model is out', async () => {
    const load = async (model) => {
      const asked = []
      vi.stubGlobal('fetch', vi.fn((url) => {
        asked.push(url)
        const reply = (body) => Promise.resolve({ ok: body != null, status: body != null ? 200 : 404, json: async () => body })
        if (url.includes('models=ecmwf_ifs')) return reply(model)
        if (url.includes('api.open-meteo.com')) return reply(openMeteo())
        if (url.includes('/points/')) return reply({ properties: { forecastHourly: 'https://api.weather.gov/hourly' } })
        return reply(null)
      }))
      const pending = loadForecast(LOC, { source: 'ecmwf' })
      await vi.advanceTimersByTimeAsync(4000)
      return { current: (await pending).data.current, asked }
    }
    const om = openMeteo()
    om.current.temperature_2m = 71
    const { current, asked } = await load(om)
    expect(current).toMatchObject({ temperature_2m: 71, forecast_source: 'ecmwf' })
    expect(current.source_missed).toBeUndefined()
    expect(asked.some((url) => url.endsWith('/hourly'))).toBe(false)

    expect((await load(null)).current).toMatchObject({ temperature_2m: 80, forecast_source: 'ecmwf', source_missed: true })
  })

  it('goes out without a stalled radar, handing it back to apply later', async () => {
    vi.stubGlobal('fetch', fakeNetwork([
      ['api.open-meteo.com', openMeteo],
      ['air-quality-api', () => ({ current: { us_aqi: 20 } })],
      ['api.weather.gov', () => null],
      ['mapservices.weather.noaa.gov', () => HANG],
      ['rainviewer', () => HANG],
    ]))

    let settled = false
    const pending = loadForecast(LOC).then((r) => { settled = true; return r })

    await vi.advanceTimersByTimeAsync(4000)
    expect(settled).toBe(true)
    const { data, radarLate } = await pending
    expect(data.radarClear).toBeNull()
    expect(radarLate).toBeInstanceOf(Promise)

    // The late sample still finishes (here with nothing to say).
    await vi.advanceTimersByTimeAsync(20000)
    await expect(radarLate).resolves.toBeNull()
  })

  it('fails outright when Open-Meteo itself never answers', async () => {
    vi.stubGlobal('fetch', fakeNetwork([
      ['api.open-meteo.com', () => HANG],
      ['air-quality-api', () => HANG],
      ['api.weather.gov', () => null],
      ['mapservices.weather.noaa.gov', () => null],
      ['rainviewer', () => null],
    ]))
    const pending = loadForecast(LOC)
    const assertion = expect(pending).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(16000)
    await assertion
  })

  it('reads stations in list order even when a farther one answers first', async () => {
    const stations = {
      features: [
        { properties: { stationIdentifier: 'K0W3' }, geometry: { coordinates: [-76.30, 39.55] } },
        { properties: { stationIdentifier: 'KAPG' }, geometry: { coordinates: [-76.25, 39.47] } },
        // Out of range (~23 km): never asked.
        { properties: { stationIdentifier: 'KMTN' }, geometry: { coordinates: [-76.414, 39.326] } },
      ],
    }
    const obs = {
      K0W3: { timestamp: NOW.toISOString(), presentWeather: [{ weather: 'rain', intensity: 'light' }] },
      KAPG: { timestamp: NOW.toISOString(), presentWeather: [{ weather: 'rain', intensity: 'heavy' }] },
    }
    const fetchMock = fakeNetwork([
      ['api.open-meteo.com', openMeteo],
      ['air-quality-api', () => null],
      ['/points/', () => ({ properties: { observationStations: 'https://api.weather.gov/gridpoints/LWX/1,1/stations' } })],
      ['/stations?', () => stations],
      ['/stations/K0W3/', () => ({ properties: obs.K0W3 })],
      ['/stations/KAPG/', () => ({ properties: obs.KAPG })],
      ['/alerts/', () => ({ features: [] })],
      ['mapservices.weather.noaa.gov', () => null],
      ['rainviewer', () => null],
    ])
    vi.stubGlobal('fetch', fetchMock)

    const { data } = await loadForecast(LOC)
    // The nearer station's light rain, not the farther station's heavy rain.
    expect(data.current.weather_code).toBe(61)
    expect(data.current.weather_code_source).toBe('station')
    expect(fetchMock.mock.calls.some(([u]) => u.includes('KMTN'))).toBe(false)
  })

  it("doesn't borrow a farther station's rain when the nearest is dry", async () => {
    const at = (id, lon) => ({ properties: { stationIdentifier: id }, geometry: { coordinates: [lon, 39.54] } })
    vi.stubGlobal('fetch', fakeNetwork([
      ['api.open-meteo.com', openMeteo],
      ['/points/', () => ({ properties: { observationStations: 'https://api.weather.gov/gridpoints/LWX/1,1/stations' } })],
      ['/stations?', () => ({ features: [at('KNEAR', -76.34), at('KFAR', -76.25)] })],
      ['/stations/KNEAR/', () => ({ properties: { timestamp: NOW.toISOString(), textDescription: 'Cloudy' } })],
      ['/stations/KFAR/', () => ({ properties: { timestamp: NOW.toISOString(), textDescription: 'Light Rain' } })],
      ['/alerts/', () => ({ features: [] })],
    ]))
    const { data } = await loadForecast(LOC)
    expect(data.current.weather_code).toBe(1)
    expect(data.current.weather_code_source).toBeUndefined()
  })

  it('asks the NWS a second time after a failure', async () => {
    const om = openMeteo()
    om.hourly = { ...om.hourly, temperature_2m: [80], is_day: [1], precipitation_probability: [0] }
    let asked = 0
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      const reply = (body, status = body ? 200 : 404) => ({ ok: status === 200, status, json: async () => body })
      if (url.includes('api.open-meteo.com')) return reply(om)
      if (url.includes('/points/')) {
        return ++asked === 1 ? reply(null, 500) : reply({ properties: { forecastHourly: 'https://api.weather.gov/hourly' } })
      }
      if (url.includes('api.weather.gov/hourly')) {
        return reply({ properties: { periods: [{ startTime: '2026-07-16T18:00:00Z', icon: 'https://api.weather.gov/icons/land/day/ovc', temperature: 77 }] } })
      }
      return reply(null)
    }))
    const { data } = await loadForecast(LOC)
    expect(asked).toBe(2)
    expect(data.current.temperature_2m).toBe(77)
  })

  it("replaces yesterday's modeled high and low with the station's", async () => {
    const om = openMeteo()
    om.daily = { time: ['2026-07-15', '2026-07-16'], weather_code: [1, 1], temperature_2m_max: [90, 88], temperature_2m_min: [70, 68] }
    const day = Array.from({ length: 24 }, (_, h) => ({
      properties: { timestamp: `2026-07-15T${String(h).padStart(2, '0')}:50:00+00:00`, temperature: { value: 10 + h, qualityControl: 'V' } },
    }))
    vi.stubGlobal('fetch', fakeNetwork([
      ['api.open-meteo.com', () => om],
      ['/points/', () => ({ properties: { observationStations: 'https://api.weather.gov/gridpoints/LWX/1,1/stations' } })],
      ['/stations?', () => ({ features: [{ properties: { stationIdentifier: 'KNEAR' }, geometry: { coordinates: [-76.34, 39.54] } }] })],
      ['/observations/latest', () => ({ properties: { stationId: 'KNEAR', timestamp: NOW.toISOString(), textDescription: 'Cloudy', temperature: { value: 27, qualityControl: 'V' } } })],
      ['/KNEAR/observations?', () => ({ features: day })],
      ['/alerts/', () => ({ features: [] })],
    ]))
    const { data, yesterdayPending } = await loadForecast(LOC)
    expect(data.yesterday.max).toBe(90)
    const measured = await yesterdayPending
    expect(measured.date).toBe('2026-07-15')
    expect(measured.max).toBeCloseTo(91.4)
    expect(measured.min).toBeCloseTo(50)
  })

  it('runs the NWS overlay on a lite load, which has no daily section', async () => {
    const { daily, ...lite } = openMeteo() // eslint-disable-line no-unused-vars
    lite.hourly = { ...lite.hourly, temperature_2m: [80], is_day: [1], precipitation_probability: [0] }
    const fetch = fakeNetwork([
      ['api.open-meteo.com', (url) => (url.includes('daily=') ? openMeteo() : lite)],
      ['/points/', () => ({ properties: { forecastHourly: 'https://api.weather.gov/hourly', forecast: 'https://api.weather.gov/daily' } })],
      ['api.weather.gov/hourly', () => ({ properties: { periods: [{
        startTime: '2026-07-16T18:00:00Z', icon: 'https://api.weather.gov/icons/land/day/ovc', temperature: 77,
      }] } })],
      ['api.weather.gov/alerts', () => ({ features: [] })],
    ])
    vi.stubGlobal('fetch', fetch)
    const pending = loadForecast(LOC, { lite: true })
    await vi.advanceTimersByTimeAsync(20000)
    const { data, aqiPending, nwsLate } = await pending
    expect(data.daily).toBeUndefined()
    expect((await aqiPending).status).toBe('rejected')
    expect(nwsLate).toBeNull() // a lite load waits for the overlay
    expect(data.current.temperature_2m).toBe(77) // NWS hour stamped onto current
    const urls = fetch.mock.calls.map(([u]) => u)
    expect(urls.some(u => u.includes('air-quality'))).toBe(false)
    expect(urls.some(u => u.includes('api.weather.gov/daily'))).toBe(false)
  })

  it('takes light rain the other models leave out off the hours and the day, unless an alert is out', async () => {
    const time = Array.from({ length: 6 }, (_, i) => `2026-07-16T${18 + i}:00`)
    const all = (v) => time.map(() => v)
    const load = async (alerts) => {
      clearRainCheck()
      const om = openMeteo()
      om.hourly = { time, weather_code: all(2), temperature_2m: all(80), is_day: all(1), precipitation_probability: all(10) }
      om.daily = { ...om.daily, precipitation_probability_max: [10] }
      const icon = (i) => `https://api.weather.gov/icons/land/day/${i < 3 ? 'ovc' : 'rain_showers,30'}`
      vi.stubGlobal('fetch', fakeNetwork([
        ['models=ecmwf_ifs,', () => ({ hourly: { time, ...Object.fromEntries(
          ['ecmwf_ifs', 'gfs_seamless', 'icon_seamless', 'gem_seamless', 'ukmo_seamless'].map((m) => [`precipitation_${m}`, all(0)])) } })],
        ['api.open-meteo.com', () => om],
        ['/points/', () => ({ properties: { forecastHourly: 'https://api.weather.gov/hourly' } })],
        ['api.weather.gov/hourly', () => ({ properties: { periods: time.map((t, i) => ({
          startTime: `${t}:00Z`, icon: icon(i), temperature: 77, probabilityOfPrecipitation: { value: i < 3 ? 5 : 30 },
        })) } })],
        ['api.weather.gov/alerts', () => ({ features: alerts })],
      ]))
      const pending = loadForecast(LOC, { source: 'auto' })
      await vi.advanceTimersByTimeAsync(20000)
      return (await pending).data
    }
    const calm = await load([])
    expect(calm.hourly.weather_code.slice(3, 5)).toEqual([3, 3])
    expect(calm.hourly.precipitation_probability.slice(3, 5)).toEqual([30, 30])
    const alerted = await load([{ id: 'a', properties: { event: 'Flood Watch', severity: 'Moderate' } }])
    expect(alerted.hourly.weather_code.slice(3, 5)).toEqual([80, 80])
    expect(alerted.daily.weather_code).toEqual([80])
  })

  // Last: the stand-down it starts is module state and outlives the test.
  it('stands down after a 429 instead of asking again', async () => {
    const fetch = vi.fn(async () => ({
      ok: false, status: 429, json: async () => ({ reason: 'Hourly API request limit exceeded.' }),
    }))
    vi.stubGlobal('fetch', fetch)
    await expect(loadForecast(LOC)).rejects.toMatchObject({ status: 429 })
    const calls = fetch.mock.calls.length
    await expect(loadForecast(LOC)).rejects.toMatchObject({ status: 429 })
    expect(fetch.mock.calls.length).toBe(calls)
  })
})
