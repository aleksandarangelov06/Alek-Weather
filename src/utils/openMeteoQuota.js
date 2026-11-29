const KEY = 'alek-weather-open-meteo-blocked-until'

const MINUTE_MS = 60 * 1000
const HOUR_MS = 60 * MINUTE_MS

let blockedUntil = (() => {
  try { return Number(localStorage.getItem(KEY)) || 0 } catch { return 0 }
})()

// The APK's shared stand-down, or null on the web.
const native = () => (typeof window !== 'undefined' ? window.AndroidQuota ?? null : null)

// The stand-down as it stands now, folding in one the background jobs started.
function current() {
  try {
    const shared = Number(native()?.blockedUntil()) || 0
    if (shared > blockedUntil) blockedUntil = shared
  } catch { /* bridge gone */ }
  return blockedUntil
}

export class QuotaError extends Error {
  constructor(reason) {
    super(reason || 'Open-Meteo request limit exceeded')
    this.name = 'QuotaError'
    this.status = 429
  }
}

// When the stand-down ends (ms), or null if requests are going out normally.
export function openMeteoBlockedUntil() {
  const until = current()
  return Date.now() < until ? until : null
}

export function clearOpenMeteoBlock() {
  blockedUntil = 0
  try { localStorage.removeItem(KEY) } catch { /* storage off */ }
  try { native()?.clear() } catch { /* bridge gone */ }
}

export function assertOpenMeteoQuota() {
  if (Date.now() < current()) throw new QuotaError()
}

export async function noteOpenMeteo429(res) {
  let reason = ''
  try { reason = (await res.json())?.reason ?? '' } catch { /* no body */ }
  const now = Date.now()
  let until
  if (/minut/i.test(reason)) until = now + MINUTE_MS
  else if (/hour/i.test(reason)) until = Math.ceil(now / HOUR_MS) * HOUR_MS + MINUTE_MS // just past the hour
  else until = now + HOUR_MS // daily, or unstated
  blockedUntil = Math.max(current(), until)
  try { localStorage.setItem(KEY, String(blockedUntil)) } catch { /* storage off */ }
  try { native()?.extend(String(blockedUntil)) } catch { /* bridge gone */ }
  throw new QuotaError(reason)
}
