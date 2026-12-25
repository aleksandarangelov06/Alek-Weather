const KEY = 'alek-weather-nws-points'
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
const OUTSIDE_MAX_AGE_MS = 24 * 60 * 60 * 1000
// Each entry is a few hundred bytes; this covers every place in regular use.
const MAX_ENTRIES = 30

function readAll() {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return all && typeof all === 'object' ? all : {}
  } catch {
    return {} // corrupt or unavailable storage reads as empty
  }
}

function writeAll(all) {
  try {
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch { /* full or unavailable: the next load just asks again */ }
}

export function cachedNwsPoint(key) {
  const entry = readAll()[key]
  if (!entry || typeof entry.at !== 'number') return undefined
  const maxAge = entry.point ? MAX_AGE_MS : OUTSIDE_MAX_AGE_MS
  return Date.now() - entry.at < maxAge ? entry : undefined
}

export function rememberNwsPoint(key, point) {
  const all = readAll()
  all[key] = { at: Date.now(), point }
  const keys = Object.keys(all).sort((a, b) => (all[b]?.at ?? 0) - (all[a]?.at ?? 0))
  for (const k of keys.slice(MAX_ENTRIES)) delete all[k]
  writeAll(all)
}

// The stations within range of the place, nearest first, as identifiers, and those farther out
// that help tell the visibility (sight.js), as [id, km].
export function rememberNwsStations(key, stations, around) {
  const all = readAll()
  if (!all[key]?.point) return
  all[key].stations = stations
  all[key].around = around
  writeAll(all)
}

export function forgetNwsPoint(key) {
  const all = readAll()
  if (!(key in all)) return
  delete all[key]
  writeAll(all)
}

// Tests only: every load starts from an empty store.
export function clearNwsPoints() {
  try { localStorage.removeItem(KEY) } catch { /* unavailable: nothing stored */ }
}
