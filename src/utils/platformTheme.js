import { IS_ANDROID_APP } from './version'
import { IS_PHONE, IS_DESKTOP, DEV_DEVICE } from './device'

export const PLATFORM_THEME_KEY = DEV_DEVICE
  ? `alek-weather-platform-theme:${DEV_DEVICE}`
  : 'alek-weather-platform-theme'

export const DESKTOP_MQ = '(min-width: 1100px)'

export function defaultPlatformTheme() {
  if (IS_ANDROID_APP) return 'android'
  if (IS_DESKTOP) return 'web'
  // Dev override (see device.js): a pretend phone takes its pretend OS's look.
  if (DEV_DEVICE === 'iphone') return 'ios'
  if (DEV_DEVICE === 'android') return 'android'
  if (DEV_DEVICE === 'tablet') return 'web'
  const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
  if (isApple) return 'ios'
  return window.matchMedia(DESKTOP_MQ).matches ? 'web' : 'android'
}

export function initialPlatformTheme() {
  if (IS_DESKTOP) return 'web'
  let saved = null
  try { saved = localStorage.getItem(PLATFORM_THEME_KEY) } catch { /* storage unavailable */ }
  if (!saved || (saved === 'web' && IS_PHONE)) return defaultPlatformTheme()
  return saved
}
