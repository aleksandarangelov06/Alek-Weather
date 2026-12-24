import { ANDROID_VERSION, APP_VERSION, IS_ANDROID_APP } from './version'

// Whether the app was updated since it was last open, for the bar that says so.

const SEEN_KEY = 'alek-weather-version-seen'
// Saved with every forecast, so having it means the app was used before.
const USED_KEY = 'alek-weather-readings-index'

// The last versions that didn't save SEEN_KEY: what someone without it is updating from.
const BEFORE_SEEN = { android: '3.2', web: '4.1.2' }

const PLATFORM = IS_ANDROID_APP ? 'android' : 'web'
const CURRENT = IS_ANDROID_APP ? ANDROID_VERSION : APP_VERSION

export function isNewer(a, b) {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number))
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const by = (x[i] || 0) - (y[i] || 0)
    if (by) return by > 0
  }
  return false
}

/** The version just updated to, or null: nothing new, or the app's first time open. */
export function readUpdate(current = CURRENT, platform = PLATFORM) {
  try {
    let seen = localStorage.getItem(SEEN_KEY)
    if (!seen) {
      seen = localStorage.getItem(USED_KEY) ? BEFORE_SEEN[platform] : current
      localStorage.setItem(SEEN_KEY, seen)
    }
    return isNewer(current, seen) ? current : null
  } catch { return null }
}

export function markVersionSeen(current = CURRENT) {
  try { localStorage.setItem(SEEN_KEY, current) } catch { /* storage off */ }
}

// Read as the app loads, before this visit's first forecast is saved.
export const UPDATED_TO = typeof localStorage === 'undefined' ? null : readUpdate()
