// The page's address: which place is showing (?place=…&lat=…&lon=…) and, in the Web
// style, which tab (#week, #details; Home has none). So a link opens on the same
// place and tab, Back steps between tabs, and a second browser tab doesn't just inherit
// the first one's.

const TAB_HASH = { today: '' }
// Old links to the Radar, This week and Details tabs open Home, which holds them all now.
const HASH_TAB = { '': 'today', radar: 'today', week: 'today', details: 'today' }
const PLACE_KEYS = ['place', 'region', 'cc', 'lat', 'lon']

/** The tab named in the address, or null when there's none or it isn't a tab's. */
export function tabFromUrl() {
  const hash = window.location.hash.replace(/^#/, '')
  return hash && Object.hasOwn(HASH_TAB, hash) ? HASH_TAB[hash] : null
}

/** The place named in the address, shaped like a saved place, or null. */
export function placeFromUrl() {
  try {
    const q = new URLSearchParams(window.location.search)
    const latitude = Number(q.get('lat'))
    const longitude = Number(q.get('lon'))
    const name = q.get('place')?.trim()
    if (!name || !q.has('lat') || !q.has('lon')) return null
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
    if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null
    return {
      name: name.slice(0, 120),
      admin1: q.get('region')?.trim().slice(0, 120) ?? '',
      country_code: q.get('cc')?.trim().slice(0, 4).toUpperCase() ?? '',
      latitude,
      longitude,
    }
  } catch { return null }
}

/**
 * Puts a tab and/or a place in the address. `tab: null` drops the tab, `place: null`
 * drops the place; leaving either out keeps what's there. With `push`, Back returns to
 * the address before this one; otherwise this one takes its place.
 */
export function writeUrl({ tab, place } = {}, { push = false } = {}) {
  const url = new URL(window.location.href)
  if (tab !== undefined) url.hash = tab ? TAB_HASH[tab] ?? '' : ''
  if (place !== undefined) {
    for (const k of PLACE_KEYS) url.searchParams.delete(k)
    if (place && Number.isFinite(place.latitude) && Number.isFinite(place.longitude)) {
      url.searchParams.set('place', place.name ?? '')
      if (place.admin1 && place.admin1 !== place.name) url.searchParams.set('region', place.admin1)
      if (place.country_code) url.searchParams.set('cc', place.country_code)
      url.searchParams.set('lat', place.latitude.toFixed(4))
      url.searchParams.set('lon', place.longitude.toFixed(4))
    }
  }
  if (url.href === window.location.href) return
  try {
    if (push) history.pushState({ webTab: tab ?? null }, '', url)
    else history.replaceState(history.state, '', url)
  } catch { /* some embedded webviews refuse; the address just stays put */ }
}
