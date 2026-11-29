import { useEffect, useState } from 'react'
import { placeKey as coordKey, freshConditions, loadConditions } from './placeConditions'

const LOCATE_URL = 'https://api-bdc.io/data/reverse-geocode-client?localityLanguage=en'

let located = null

// The place key whose last reading failed (see localConditionsFailed).
let lastFailedKey = null

const placeKey = (p) => (p ? coordKey(p) : 'here')

async function locate() {
  let query = ''
  try {
    const status = await navigator.permissions?.query({ name: 'geolocation' })
    if (status?.state === 'granted') {
      const pos = await new Promise((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { maximumAge: 30 * 60 * 1000, timeout: 8000 }))
      query = `&latitude=${pos.coords.latitude.toFixed(2)}&longitude=${pos.coords.longitude.toFixed(2)}`
    }
  } catch { /* no Permissions API (Android WebView), or no fix — fall back to IP */ }
  const r = await fetch(LOCATE_URL + query)
  if (!r.ok) return null
  const d = await r.json()
  if (typeof d.latitude !== 'number' || typeof d.longitude !== 'number') return null
  return {
    latitude: +d.latitude.toFixed(2),
    longitude: +d.longitude.toFixed(2),
    name: d.city || d.locality || d.principalSubdivision || '',
    admin1: d.principalSubdivision || '',
    country: d.countryCode || '',
    country_code: d.countryCode || '',
  }
}

export const locatedPlace = () => located

async function readConditions(chosen) {
  const place = chosen ?? (located ??= await locate())
  if (!place) return null
  return loadConditions(place, { urgent: true })
}

function fresh(place) {
  const p = place ?? located
  return p ? freshConditions(p) : null
}

export function useLocalConditions(enabled, place = null) {
  const key = placeKey(place)
  const [state, setState] = useState(() => ({ key, cond: fresh(place) }))

  const latitude = place?.latitude, longitude = place?.longitude, name = place?.name
  useEffect(() => {
    if (!enabled) return
    const chosen = latitude != null ? { latitude, longitude, name } : null
    if (fresh(chosen)) return
    let live = true
    readConditions(chosen)
      .then(c => {
        lastFailedKey = c ? null : key
        if (live) setState({ key, cond: c })
      })
      .catch(() => {
        lastFailedKey = key
        if (live) setState({ key, cond: null, failed: true })
      })
    return () => { live = false }
  }, [enabled, key, latitude, longitude, name])

  if (!enabled) return null
  return fresh(place) ?? (state.key === key ? state.cond : null)
}

export function localConditionsFailed(place = null) {
  return lastFailedKey === placeKey(place)
}
