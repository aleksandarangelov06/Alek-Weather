import { useEffect, useState } from 'react'
import { fetchWithin } from '../utils/fetchTimeout'
import { modelCode } from '../utils/weatherCodes'
import { freshConditions, placeKey } from './placeConditions'

// A glance (icon and temperature) for each search result, kept light: one request for
// every result still missing one, asking for only three current values, made once the
// results have settled. Places the app already holds a fresh reading for cost nothing.

const URL = 'https://api.open-meteo.com/v1/forecast'
const SETTLE_MS = 350
const TTL = 10 * 60 * 1000
const TIMEOUT_MS = 6000

const cache = new Map() // placeKey → { at, glance }

/** What the app already knows of the weather at `place`, if it's recent: { temp, code, isDay }, or null. */
export function known(place) {
  const own = cache.get(placeKey(place))
  if (own && Date.now() - own.at < TTL) return own.glance
  const full = freshConditions(place)
  return full ? { temp: full.temp, code: full.code, isDay: full.isDay, severe: full.severe } : null
}

/** `places` are the results on screen. Returns placeKey → { temp (°F), code, isDay }. */
export function useSearchConditions(places) {
  const [, setVersion] = useState(0)
  const keys = places.map(placeKey).join('|')

  useEffect(() => {
    const missing = places.filter(p => !known(p))
    if (!missing.length) return
    const ctl = new AbortController()
    const timer = setTimeout(async () => {
      const q = new URLSearchParams({
        latitude: missing.map(p => p.latitude.toFixed(3)).join(','),
        longitude: missing.map(p => p.longitude.toFixed(3)).join(','),
        current: 'temperature_2m,weather_code,is_day',
        temperature_unit: 'fahrenheit',
        timezone: 'auto',
        forecast_days: '1',
      })
      try {
        const res = await fetchWithin(`${URL}?${q}`, TIMEOUT_MS, { signal: ctl.signal })
        if (!res.ok) return
        const data = await res.json()
        const list = Array.isArray(data) ? data : [data]
        const at = Date.now()
        list.forEach((d, i) => {
          const cur = d?.current
          if (!cur || !missing[i]) return
          cache.set(placeKey(missing[i]), {
            at,
            glance: { temp: cur.temperature_2m, code: modelCode(cur.weather_code), isDay: cur.is_day !== 0 },
          })
        })
        if (!ctl.signal.aborted) setVersion(v => v + 1)
      } catch { /* offline or slow: the rows just go without */ }
    }, SETTLE_MS)
    return () => { clearTimeout(timer); ctl.abort() }
    // `keys` stands for the places.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys])

  return Object.fromEntries(places.map(p => [placeKey(p), known(p)]).filter(([, g]) => g))
}
