import { useSyncExternalStore } from 'react'
import {
  createLucideIcon, Sun, Cloud, CloudSun, CloudFog, CloudRain, CloudLightning,
  CloudSunRain, CloudDrizzle, CloudRainWind, Snowflake, Thermometer,
} from 'lucide-react'

export const ICON_SET_KEY = 'alek-weather-icon-set'
export const ICON_SETS = ['color', 'line']
const DEFAULT_ICON_SET = 'color'

function readStored() {
  try {
    const v = localStorage.getItem(ICON_SET_KEY)
    return ICON_SETS.includes(v) ? v : DEFAULT_ICON_SET
  } catch {
    return DEFAULT_ICON_SET
  }
}

function markRoot(value) {
  if (typeof document === 'undefined') return
  if (value === 'line') document.documentElement.setAttribute('data-icon-set', 'line')
  else document.documentElement.removeAttribute('data-icon-set')
}

let current = readStored()
markRoot(current)
const listeners = new Set()

export function getIconSet() {
  return current
}

export function setIconSet(value) {
  if (!ICON_SETS.includes(value) || value === current) return
  current = value
  try { localStorage.setItem(ICON_SET_KEY, value) } catch { /* not remembered, that's all */ }
  markRoot(value)
  listeners.forEach(l => l())
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useIconSet() {
  return useSyncExternalStore(subscribe, getIconSet, getIconSet)
}

const CrescentMoon = createLucideIcon('crescent-moon', [
  ['path', { d: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z', key: 'crescent' }],
])

// Lucide's snow cloud has dots, which read as rain at small sizes: this one has flakes.
const SnowCloud = createLucideIcon('snow-cloud', [
  ['path', { d: 'M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242', key: 'cloud' }],
  ['path', { d: 'M8 13.6v4.8M5.92 14.8l4.16 2.4M5.92 17.2l4.16-2.4', strokeWidth: 1.2, key: 'flake-left' }],
  ['path', { d: 'M12 18.4v4.8M9.92 19.6l4.16 2.4M9.92 22l4.16-2.4', strokeWidth: 1.2, key: 'flake-mid' }],
  ['path', { d: 'M16 13.6v4.8M13.92 14.8l4.16 2.4M13.92 17.2l4.16-2.4', strokeWidth: 1.2, key: 'flake-right' }],
])

export const LINE_ICON_FOR_ID = {
  sun: Sun, moon: CrescentMoon, sunSmall: Sun, sunCloud: CloudSun, cloud: Cloud,
  fog: CloudFog, sunRain: CloudSunRain, rain: CloudRain,
  rainLight: CloudDrizzle, rainHeavy: CloudRainWind, snow: SnowCloud,
  snowflake: Snowflake, storm: CloudLightning, stormStrong: CloudLightning, therm: Thermometer,
}
