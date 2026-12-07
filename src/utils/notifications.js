function bridge() {
  return (typeof window !== 'undefined' && window.AndroidNotify) || null
}

export function getPermission() {
  const b = bridge()
  if (!b) return 'unsupported'
  try { return b.permission() } catch { return 'unsupported' }
}

export function requestPermission() {
  const b = bridge()
  if (!b) return Promise.resolve('unsupported')
  let current = 'default'
  try { current = b.permission() } catch { /* treat as default */ }
  // Already decided — nothing to prompt for.
  if (current === 'granted' || current === 'denied') return Promise.resolve(current)
  return new Promise((resolve) => {
    const onResult = (e) => {
      window.removeEventListener('aleknotifpermission', onResult)
      resolve(typeof e.detail === 'string' ? e.detail : getPermission())
    }
    window.addEventListener('aleknotifpermission', onResult)
    try {
      b.requestPermission()
    } catch {
      window.removeEventListener('aleknotifpermission', onResult)
      resolve('unsupported')
    }
  })
}

export function notificationPlace({ home, cities, location }) {
  return home ?? cities?.[0] ?? location ?? null
}

/** Times offered for tomorrow's summary, in minutes after midnight. */
export const SUMMARY_TIMES = [17 * 60, 18 * 60, 19 * 60, 20 * 60]
export const DEFAULT_SUMMARY_AT = 18 * 60

/** 1080 -> "6 PM" (whole hours only, which is all SUMMARY_TIMES offers). */
export function summaryTimeLabel(minutes) {
  const h = Math.floor(minutes / 60) % 24
  const m = minutes % 60
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`
}

/** Same place, by coordinates (names differ between search results and saved places). */
export function samePlace(a, b) {
  if (!a || !b) return false
  const lat = (p) => p.latitude ?? p.lat
  const lon = (p) => p.longitude ?? p.lon
  if (lat(a) == null || lat(b) == null) return false
  return Math.abs(lat(a) - lat(b)) < 1e-3 && Math.abs(lon(a) - lon(b)) < 1e-3
}

/**
 * The place a notification was about, as the app knows it: Home or a saved place when it
 * is one of those, otherwise a bare place built from the notification.
 */
export function notificationTargetPlace(target, { home, cities }) {
  if (target?.lat == null || target?.lon == null) return null
  const known = [home, ...(cities ?? [])].find((p) => samePlace(p, target))
  return known ?? { name: target.name ?? 'Notification place', latitude: target.lat, longitude: target.lon }
}

/** What the notification that opened the app points at, once; null when there is none. */
export function takeNotificationOpen() {
  const b = bridge()
  if (!b || typeof b.takeOpen !== 'function') return null
  try {
    const raw = b.takeOpen()
    if (!raw) return null
    const target = JSON.parse(raw)
    return target && typeof target.kind === 'string' ? target : null
  } catch { return null }
}

/** Alek Weather's page in system notification settings. */
export function openNotificationSettings() {
  try { bridge()?.openSettings() } catch { /* older shell without the method */ }
}

/** Posts a sample notification; false when the shell couldn't (or can't) send one. */
export function sendTestNotification() {
  try { return Boolean(bridge()?.sendTest()) } catch { return false }
}

export function syncNotificationSettings({ enabled, types, location, unit, units, summaryAt }) {
  const b = bridge()
  if (!b) return
  try {
    b.syncSettings(JSON.stringify({
      enabled: Boolean(enabled),
      types: types ?? [],
      latitude: location?.latitude ?? null,
      longitude: location?.longitude ?? null,
      unit: unit ?? 'F',
      name: location?.name ?? null,
      units: units ? { wind: units.wind, pressure: units.pressure } : null,
      summaryAt: Number.isFinite(summaryAt) ? summaryAt : null,
    }))
  } catch { /* older shell without the method */ }
}
