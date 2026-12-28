import './devShell' // puts a stand-in for the bridge in place on a computer (dev only)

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

/** How much rain or snow is worth a notice (NotifyLogic.minSeverity and soonMeets). */
export const RAIN_LEVELS = [
  { value: 'any', label: 'Any' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'storms', label: 'Severe' },
]
export const readRainLevel = (raw) => (RAIN_LEVELS.some((l) => l.value === raw) ? raw : 'any')

/** When only severe weather comes through; minutes after midnight on the phone's clock. */
export const DEFAULT_QUIET = { on: true, start: 22 * 60, end: 7 * 60 }
export function readQuiet(raw) {
  try {
    const q = JSON.parse(raw)
    const ok = (m) => Number.isInteger(m) && m >= 0 && m < 24 * 60
    return q && ok(q.start) && ok(q.end) ? { on: q.on !== false, start: q.start, end: q.end } : DEFAULT_QUIET
  } catch { return DEFAULT_QUIET }
}

/** 1320 <-> "22:00", the value of a time input; null for an empty or half-typed one. */
export const minutesToTime = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export function timeToMinutes(value) {
  const m = /^(\d{2}):(\d{2})/.exec(value ?? '')
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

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

/** Whether widgets are on the home screen and the phone's battery saving may stop them (WidgetBattery.kt). */
export function widgetsHeldBack() {
  try { return bridge()?.widgetsHeldBack?.() === true } catch { return false }
}

/** Alek Weather's App info page, which leads to its battery setting. */
export function openBatterySettings() {
  try { bridge()?.openAppInfo() } catch { /* older shell without the method */ }
}

export const WIDGETS_HELD_NOTE = 'Your phone may pause them to save battery. Tap Open, then Battery, then Unrestricted.'

/** One kind's page in system notification settings, where its sound is picked. */
export function openSoundSettings(kind) {
  const b = bridge()
  try {
    if (typeof b?.openSound === 'function') b.openSound(kind)
    else b?.openSettings()
  } catch { /* older shell without the method */ }
}

/** What a test notification's result means for the person (WeatherNotifier.testSound). */
const TEST_RESULTS = {
  ok: 'Sent. If you hear nothing, turn up the notification volume.',
  blocked: "Couldn't send. Check that notifications are allowed in system settings.",
  channel: 'Turned off in system settings. Tap the name to turn it on.',
  silent: 'Set to silent. Tap the name to give it a sound.',
  ringer: 'Sent, but your phone is on silent or vibrate.',
  volume: 'Sent, but your notification volume is all the way down.',
  dnd: 'Sent, but Do Not Disturb may keep it quiet.',
}

/** Posts a sample notification of one kind; returns a line saying whether it can be heard. */
export function testNotificationSound(kind) {
  let result = 'blocked'
  try { result = bridge()?.testSound(kind) } catch { /* couldn't be sent */ }
  return TEST_RESULTS[result] ?? TEST_RESULTS.blocked
}

export function syncNotificationSettings({ enabled, types, location, unit, units, summaryAt, rainLevel, notifyPlace, quiet, forecastSource }) {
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
      rainLevel: rainLevel ?? null,
      quiet: quiet ?? null,
      forecastSource: forecastSource ?? null, // the widgets, notifications and watch follow it
      // Only when notifications are about somewhere other than `location`.
      notifyPlace: notifyPlace
        ? { latitude: notifyPlace.latitude, longitude: notifyPlace.longitude, name: notifyPlace.name ?? null }
        : null,
    }))
  } catch { /* older shell without the method */ }
}

const lastReadings = {} // by place

/** Gives the widgets, notifications and watch the page's own reading (widgetReading.js), when it says something new. */
export function syncWidgets(reading) {
  const b = bridge()
  if (!b || typeof b.syncForecast !== 'function' || !reading) return
  const json = JSON.stringify(reading)
  const place = `${reading.lat},${reading.lon}`
  if (json === lastReadings[place]) return
  try {
    b.syncForecast(json)
    lastReadings[place] = json
  } catch { /* the phone makes its own */ }
}
