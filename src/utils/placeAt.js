import { fetchWithin } from './fetchTimeout'

// The place at a spot picked on the radar map, from OpenStreetMap's geocoder (free, no key,
// meant for lookups a person asks for one at a time). BigDataCloud, which names "my
// location", only allows lookups of the device's own position.
const URL = 'https://nominatim.openstreetmap.org/reverse'
const TIMEOUT_MS = 6000
const KEPT = 30

const cache = new Map() // "lat,lon" → place

export function coordsName(lat, lon) {
  const part = (v, pos, neg) => `${Math.abs(v).toFixed(2)}°${v < 0 ? neg : pos}`
  return `${part(lat, 'N', 'S')}, ${part(lon, 'E', 'W')}`
}

/** A place the app can open, from the geocoder's answer. Open water has only coordinates. */
export function placeFromOsm(data, lat, lon) {
  const a = data?.address ?? {}
  const code = (a.country_code ?? '').toUpperCase()
  const name = a.city ?? a.town ?? a.village ?? a.hamlet ?? a.municipality ?? a.suburb ?? a.county ?? a.state ?? a.country
  return {
    latitude: +lat.toFixed(4),
    longitude: +lon.toFixed(4),
    name: name ?? coordsName(lat, lon),
    admin1: a.state ?? '',
    country: code,
    country_code: code,
  }
}

/** Never fails: with no answer, the place goes by its coordinates. */
export async function placeAt(lat, lon, signal) {
  const key = `${lat.toFixed(3)},${lon.toFixed(3)}`
  if (cache.has(key)) return cache.get(key)
  try {
    const q = new URLSearchParams({
      format: 'jsonv2', lat: lat.toFixed(3), lon: lon.toFixed(3), zoom: '14', 'accept-language': 'en',
    })
    const res = await fetchWithin(`${URL}?${q}`, TIMEOUT_MS, { signal })
    if (!res.ok) return placeFromOsm(null, lat, lon)
    const place = placeFromOsm(await res.json(), lat, lon)
    if (cache.size >= KEPT) cache.delete(cache.keys().next().value)
    cache.set(key, place)
    return place
  } catch {
    return placeFromOsm(null, lat, lon)
  }
}
