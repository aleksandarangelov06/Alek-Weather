import { IS_ANDROID_APP } from './version'
import { IS_PHONE, IS_DESKTOP, DEV_DEVICE } from './device'

export const PLATFORM_THEME_KEY = DEV_DEVICE
  ? `alek-weather-platform-theme:${DEV_DEVICE}`
  : 'alek-weather-platform-theme'

export const DESKTOP_MQ = '(min-width: 1100px)'

// When the phone styles go to two columns. The screen's own height (not the window's, which
// a keyboard shrinks) keeps a phone on its side to one. The same query is in the CSS.
export const TWO_COLUMNS_MQ = '(min-width: 1100px), (min-width: 900px) and (min-device-height: 600px)'

// Phones start on Default, the app's own look. iOS and Android stay a pick in Settings.
export function defaultPlatformTheme() {
  if (IS_ANDROID_APP) return 'default'
  if (IS_DESKTOP) return 'web'
  if (DEV_DEVICE === 'tablet') return 'web'
  if (DEV_DEVICE) return 'default'
  return window.matchMedia(DESKTOP_MQ).matches ? 'web' : 'default'
}

// Default arrived after people had picked iOS or Android: move every phone to it once.
// Picking another style afterwards sticks.
const DEFAULT_INTRO_KEY = 'alek-weather-style-default-intro'

export function initialPlatformTheme() {
  if (IS_DESKTOP) return 'web'
  let saved = null
  try {
    saved = localStorage.getItem(PLATFORM_THEME_KEY)
    if (!localStorage.getItem(DEFAULT_INTRO_KEY)) {
      localStorage.setItem(DEFAULT_INTRO_KEY, '1')
      if (saved === 'ios' || saved === 'android') {
        localStorage.setItem(PLATFORM_THEME_KEY, 'default')
        saved = 'default'
      }
    }
  } catch { /* storage unavailable */ }
  if (!saved || (saved === 'web' && IS_PHONE)) return defaultPlatformTheme()
  return saved
}
