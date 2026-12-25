// "Open to Nearby Place" (Settings > General). The app opens to whichever saved place
// (Home included) the device is near, and to Home anywhere else. In the Android app,
// weather notifications and the widgets follow the place it last opened to this way.
// The position is only compared with the saved places here; the app never sends it anywhere.
//
// Where the position comes from:
// - Android app: the AndroidLocation bridge (PlaceLocator.kt). Its last known position is
//   there at once, so the first place is picked before anything draws.
// - Browsers (the desktop site, an installed web app): navigator.geolocation, which always
//   takes a moment. The app opens to the place it opened to last time, then moves if the
//   browser's position says otherwise (useOpenPlace).
import { samePlace } from './notifications'
import { IS_ANDROID_APP } from './version'

export const OPEN_TO_KEY = 'alek-weather-open-to' // 'home' | 'nearest'
const AUTO_PLACE_KEY = 'alek-weather-auto-place'

/** Near enough to count as being at a saved place (about 15 miles). */
export const NEAR_KM = 25
/** A fix older than this says little about where the phone is now. */
export const MAX_FIX_AGE_MS = 12 * 60 * 60 * 1000

function bridge() {
  return (typeof window !== 'undefined' && window.AndroidLocation) || null
}

const webGeo = () => (!bridge() && typeof navigator !== 'undefined' && navigator.geolocation) || null

export const canOpenToNearest = () => !!bridge() || !!webGeo()

/** Whether the position is there at launch (Android), or only arrives later (browsers). */
export const hasInstantFix = () => !!bridge()

export function loadOpenTo() {
  try { return localStorage.getItem(OPEN_TO_KEY) === 'nearest' ? 'nearest' : 'home' } catch { return 'home' }
}

/** Great-circle distance in km. */
export function distanceKm(a, b) {
  const rad = Math.PI / 180
  const dLat = (b.latitude - a.latitude) * rad
  const dLon = (b.longitude - a.longitude) * rad
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Home and the saved places, once each. */
export function knownPlaces({ home, cities }) {
  const out = []
  for (const p of [home, ...(cities ?? [])]) {
    if (p?.latitude != null && p?.longitude != null && !out.some(q => samePlace(q, p))) out.push(p)
  }
  return out
}

/** The saved place (or Home) within NEAR_KM of the fix, nearest first; null when none is. */
export function nearestSavedPlace(fix, places) {
  if (!fix) return null
  let best = null, bestKm = Infinity
  for (const p of knownPlaces(places)) {
    const km = distanceKm(fix, p)
    if (km < bestKm) { best = p; bestKm = km }
  }
  return bestKm <= NEAR_KM ? best : null
}

/**
 * The place to open to. With 'nearest', a recent fix near a saved place picks that place;
 * otherwise (no fix, a stale one, or far from everything) it's Home, as with 'home'.
 */
export function chooseOpenPlace({ openTo, fix, home, cities, now = Date.now() }) {
  const fallback = home ?? cities?.[0] ?? null
  if (openTo !== 'nearest' || !fix) return fallback
  if (fix.at != null && now - fix.at > MAX_FIX_AGE_MS) return fallback
  return nearestSavedPlace(fix, { home, cities }) ?? fallback
}

/** The position the phone already has, at once: { latitude, longitude, at } or null. */
export function lastKnownFix() {
  const b = bridge()
  if (!b) return null
  try { return parseFix(b.lastKnown()) } catch { return null }
}

export function parseFix(raw) {
  if (!raw) return null
  const d = typeof raw === 'string' ? JSON.parse(raw) : raw
  if (typeof d?.lat !== 'number' || typeof d?.lon !== 'number') return null
  return { latitude: d.lat, longitude: d.lon, at: typeof d.at === 'number' ? d.at : null }
}

/** Asks for a fresh fix; it arrives as an aleklocation event (see useOpenPlace). */
export function requestFreshFix() {
  if (bridge()) {
    try { bridge().refresh() } catch { /* older shell without the method */ }
    return
  }
  const geo = webGeo()
  if (!geo) return
  const send = (detail) => window.dispatchEvent(new CustomEvent('aleklocation', { detail }))
  const ask = () => geo.getCurrentPosition(
    (pos) => send({ lat: pos.coords.latitude, lon: pos.coords.longitude, at: pos.timestamp }),
    () => send(null),
    // Coarse and recent is plenty: saved places are miles apart.
    { enableHighAccuracy: false, maximumAge: 10 * 60 * 1000, timeout: 15000 },
  )
  // Only once location is allowed, so opening the app never brings up the browser's prompt
  // (turning the setting on is what asks).
  const perms = navigator.permissions?.query?.({ name: 'geolocation' })
  if (!perms) { ask(); return }
  perms.then((s) => { if (s.state === 'granted') ask() }, ask)
}

export function hasLocationPermission() {
  try { return !!bridge()?.hasPermission() } catch { return false }
}

/** Shows the location prompt if needed: the browser's, or in the Android app the WebView's (as "use my location" does). */
export function askLocationPermission() {
  if (hasLocationPermission()) return Promise.resolve(true)
  if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(false)
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      () => resolve(true),
      () => resolve(hasLocationPermission()),
      { maximumAge: Infinity, timeout: 20000 },
    )
  })
}

/** The place picked last time the app opened by nearest place; notifications follow it. */
export function loadAutoPlace() {
  try { return JSON.parse(localStorage.getItem(AUTO_PLACE_KEY) ?? 'null') } catch { return null }
}

export function saveAutoPlace(place) {
  try {
    if (place) localStorage.setItem(AUTO_PLACE_KEY, JSON.stringify(place))
    else localStorage.removeItem(AUTO_PLACE_KEY)
  } catch { /* storage off */ }
}

/**
 * The place notifications (and the widgets) are about. With 'nearest' it's the place the
 * app last opened to, while that's still saved; otherwise Home, as before.
 */
export function followedPlace({ openTo, autoPlace, home, cities }) {
  if (openTo !== 'nearest' || !autoPlace) return null
  return knownPlaces({ home, cities }).find(p => samePlace(p, autoPlace)) ?? null
}

/** The line under the setting: what it does, or why it can't right now. */
export function openToDesc(openTo, { refused = false, places = 0, app = IS_ANDROID_APP } = {}) {
  if (refused) return `Couldn’t get your location. Check that it’s allowed in your ${app ? 'phone' : 'browser'}’s settings.`
  const what = 'When you’re within about 15 miles of a saved place, the app opens there instead of Home.'
  if (places < 2) return `${what} Save another place to use this.`
  if (openTo !== 'nearest') return what
  return `${what} ${app ? 'Notifications and widgets follow it.' : 'Your location is only compared with your saved places.'}`
}
