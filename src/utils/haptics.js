import { IS_ANDROID_APP } from './version'

export const HAPTICS_KEY = 'alek-weather-haptics'

let enabled = (() => {
  try { return localStorage.getItem(HAPTICS_KEY) !== 'false' } catch { return true }
})()

export const HAS_HAPTICS = IS_ANDROID_APP

export function setHapticsEnabled(on) {
  enabled = on
  try { localStorage.setItem(HAPTICS_KEY, String(on)) } catch { /* private mode */ }
}

export function haptic(kind = 'tap') {
  if (!enabled || !IS_ANDROID_APP) return
  const bridge = window.AndroidHaptics
  if (!bridge) return
  try {
    if (kind === 'heavy') bridge.heavy()
    else bridge.tap()
  } catch { /* bridge gone mid-reload */ }
}
