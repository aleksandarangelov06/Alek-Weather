// Each service has its own allowance, so its own stand-down: running out of averages
// doesn't stop the forecast.
const KEYS = {
  forecast: 'alek-weather-open-meteo-blocked-until',
  archive: 'alek-weather-open-meteo-archive-blocked-until',
}

const MINUTE_MS = 60 * 1000
const HOUR_MS = 60 * MINUTE_MS

const blockedUntil = Object.fromEntries(Object.entries(KEYS).map(([service, key]) => {
  try { return [service, Number(localStorage.getItem(key)) || 0] } catch { return [service, 0] }
}))

// The APK's shared stand-down, or null on the web. Its background jobs only ask for forecasts.
const native = (service) => (service === 'forecast' && typeof window !== 'undefined' ? window.AndroidQuota ?? null : null)

// The stand-down as it stands now, folding in one the background jobs started.
function current(service) {
  try {
    const shared = Number(native(service)?.blockedUntil()) || 0
    if (shared > blockedUntil[service]) blockedUntil[service] = shared
  } catch { /* bridge gone */ }
  return blockedUntil[service]
}

export class QuotaError extends Error {
  constructor(reason) {
    super(reason || 'Open-Meteo request limit exceeded')
    this.name = 'QuotaError'
    this.status = 429
  }
}

// When the stand-down ends (ms), or null if requests are going out normally.
export function openMeteoBlockedUntil(service = 'forecast') {
  const until = current(service)
  return Date.now() < until ? until : null
}

export function clearOpenMeteoBlock(service = 'forecast') {
  blockedUntil[service] = 0
  try { localStorage.removeItem(KEYS[service]) } catch { /* storage off */ }
  try { native(service)?.clear() } catch { /* bridge gone */ }
}

export function assertOpenMeteoQuota(service = 'forecast') {
  if (Date.now() < current(service)) throw new QuotaError()
}

export async function noteOpenMeteo429(res, service = 'forecast') {
  let reason = ''
  try { reason = (await res.json())?.reason ?? '' } catch { /* no body */ }
  const now = Date.now()
  let until
  if (/minut/i.test(reason)) until = now + MINUTE_MS
  else if (/hour/i.test(reason)) until = Math.ceil(now / HOUR_MS) * HOUR_MS + MINUTE_MS // just past the hour
  else until = now + HOUR_MS // daily, or unstated
  blockedUntil[service] = Math.max(current(service), until)
  try { localStorage.setItem(KEYS[service], String(blockedUntil[service])) } catch { /* storage off */ }
  try { native(service)?.extend(String(blockedUntil[service])) } catch { /* bridge gone */ }
  throw new QuotaError(reason)
}
