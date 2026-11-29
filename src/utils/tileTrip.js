const WINDOW_MS = 10 * 1000
const FAILS_TO_TRIP = 8
const BASE_MS = 20 * 1000
const MAX_MS = 5 * 60 * 1000
const JITTER_MS = 2000

const hosts = new Map()

function hostOf(url) {
  try { return new URL(url).host } catch { return '' }
}

function stateOf(url) {
  const host = hostOf(url)
  let s = hosts.get(host)
  if (!s) hosts.set(host, (s = { fails: [], until: 0, strikes: 0 }))
  return s
}

function trip(s, now) {
  s.strikes++
  s.until = now + Math.min(MAX_MS, BASE_MS * 2 ** (s.strikes - 1))
  s.fails = []
}

export function tileWait(url) {
  const s = hosts.get(hostOf(url))
  if (!s) return 0
  const left = s.until - Date.now()
  return left > 0 ? left + Math.random() * JITTER_MS : 0
}

// Waits out a stand-down, however many times it is extended meanwhile.
export async function waitForTileHost(url) {
  let wait
  while ((wait = tileWait(url)) > 0) await new Promise((r) => setTimeout(r, wait))
}

export function noteTileFailure(url, status) {
  const s = stateOf(url)
  const now = Date.now()
  // Already standing down: this is a straggler sent before the trip.
  if (now < s.until) return
  if (status === 429 || status === 503) {
    trip(s, now)
    return
  }
  s.fails = s.fails.filter((t) => now - t < WINDOW_MS)
  s.fails.push(now)
  if (s.fails.length >= FAILS_TO_TRIP) trip(s, now)
}

export function noteTileSuccess(url) {
  const s = hosts.get(hostOf(url))
  if (s && Date.now() >= s.until) s.strikes = 0
}
