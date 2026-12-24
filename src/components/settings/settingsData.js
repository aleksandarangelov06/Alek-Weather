import { useState } from 'react'
import { DEV_DEVICE } from '../../utils/device'
import { SHOW_APP_SETTINGS } from '../../utils/devShell'

// Options, descriptions and helpers shared by the settings pages.

export const isMobileDevice = () => (DEV_DEVICE
  ? DEV_DEVICE !== 'desktop'
  : /iPad|iPhone|iPod|Android|Mobi/i.test(navigator.userAgent))

export function useClearStorage() {
  const [cleared, setCleared] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  async function handleClear() {
    if ('caches' in window) {
      const keys = await caches.keys()
      await Promise.all(keys.map(k => caches.delete(k)))
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations()
      await Promise.all(regs.map(r => r.unregister()))
    }
    setCleared(true)
    setTimeout(() => window.location.reload(), 600)
  }

  async function handleDelete() {
    setDeleting(true)
    localStorage.clear()
    if ('caches' in window) {
      const keys = await caches.keys()
      await Promise.all(keys.map(k => caches.delete(k)))
    }
    setTimeout(() => window.location.reload(), 500)
  }

  return { cleared, confirmDelete, setConfirmDelete, deleting, handleClear, handleDelete }
}

export const DELETE_DESC = "Delete all your saved places, recent searches and settings? This can't be undone."

export const ABOUT_DESC = 'Alek Weather runs on free data from these services.'

export const ABOUT_SOURCES = [
  ['Forecast', 'Open-Meteo, National Weather Service'],
  ['Alerts', 'National Weather Service, Environment Canada, MET Norway, DWD'],
  ['Radar', 'NOAA, Iowa State University, RainViewer'],
  ['Air Quality', 'Open-Meteo'],
  ['Maps', 'OpenFreeMap, OpenStreetMap'],
  ['Places', 'Open-Meteo, BigDataCloud, OpenStreetMap'],
]

export const RADAR_SENSITIVITY_OPTIONS = [
  { value: 'light',    label: 'Light' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'strong',   label: 'Strong' },
]

const RADAR_SENSITIVITY_DESC = {
  light: 'Trusts the forecast unless the radar clearly shows rain, snow or clear skies.',
  balanced: 'Uses the radar for rain, even light rain, and for clear skies.',
  strong: 'Trusts the radar the most, even for light drizzle.',
}

export const ACCURACY_DESC = 'Checks your current conditions against the radar'

const RADAR_SENSITIVITY_OUTSIDE_US = 'Sensitivity only works in the US.'

// The line under the Sensitivity switch, plus the outside-the-US caveat.
export const sensitivityNote = (level, outsideUs) =>
  [RADAR_SENSITIVITY_DESC[level], outsideUs ? RADAR_SENSITIVITY_OUTSIDE_US : null].filter(Boolean).join(' ')

export const OPEN_TO_OPTIONS = [{ value: 'home', label: 'Home' }, { value: 'nearest', label: 'Nearest' }]

// Notifications and widgets only exist in the Android app, so only it mentions them.
export function openToDesc(openTo) {
  if (openTo !== 'nearest') return 'Nearest opens to whichever saved place you’re at.'
  return 'Opens to a saved place within about 15 miles, or Home. ' +
    (SHOW_APP_SETTINGS ? 'Notifications and widgets follow it.' : 'Your location is only compared with your saved places.')
}

// Color Coding. `needsTemps` rows only do something to a colored temperature.
export const COLOR_TEMP_DESC = 'Blue for cold, red for hot. Glow marks the extremes.'
export const COLOR_TEMP_ROWS = [
  { key: 'hourly', label: 'Hourly Forecast' },
  { key: 'daily',  label: 'Daily Forecast' },
  { key: 'glow',   label: 'Glow', needsTemps: true },
]
export const COLOR_CONDITIONS_DESC = 'Color by severity level.'
export const DETAIL_COLOR_OPTIONS = [
  { value: 'off',    label: 'Off' },
  { value: 'alerts', label: 'Alerts' },
  { value: 'all',    label: 'All' },
]
export const COLOR_KEY = [
  { label: 'Mild',     color: 'var(--level-mild)' },
  { label: 'Moderate', color: 'var(--level-moderate)' },
  { label: 'Severe',   color: 'var(--level-severe)' },
]

export const ICON_SET_OPTIONS = [
  { value: 'color', label: 'Color' },
  { value: 'line',  label: 'Line'  },
]

// The Theme page's props, out of the settings' own.
export function themeViewProps(bodyProps) {
  return {
    darkMode: bodyProps.darkMode,
    onDarkModeChange: bodyProps.onDarkModeChange,
    platformTheme: bodyProps.platformTheme,
    onPlatformThemeChange: bodyProps.onPlatformThemeChange,
    materialColor: bodyProps.materialColor,
    onMaterialColorChange: bodyProps.onMaterialColorChange,
    cardTransparency: bodyProps.cardTransparency,
    onCardTransparencyChange: bodyProps.onCardTransparencyChange,
    weatherAnimations: bodyProps.weatherAnimations,
    onWeatherAnimationsChange: bodyProps.onWeatherAnimationsChange,
    gyroscope: bodyProps.gyroscope,
    onGyroscopeChange: bodyProps.onGyroscopeChange,
    iconSet: bodyProps.iconSet,
    onIconSetChange: bodyProps.onIconSetChange,
    iconMotion: bodyProps.iconMotion,
    onIconMotionChange: bodyProps.onIconMotionChange,
  }
}

export function unitsViewProps(bodyProps) {
  return {
    unit: bodyProps.unit,
    onUnitChange: bodyProps.onUnitChange,
    units: bodyProps.units,
    onUnitGroupChange: bodyProps.onUnitGroupChange,
  }
}

export const RADAR_SOURCES = [
  { id: 'auto',       name: 'Default',    desc: 'The national radar zoomed out, the nearest station zoomed in' },
  { id: 'mrms',       name: 'MRMS',       desc: 'NOAA’s national radar, smooth at any zoom' },
  { id: 'nexrad',     name: 'NEXRAD',     desc: 'The nearest station: the sharpest, but only reaches about 140 miles (230 km)' },
  { id: 'rainviewer', name: 'RainViewer', desc: 'Covers the world, with less detail and fewer updates' },
]
export const radarSourceName = (id) => RADAR_SOURCES.find((s) => s.id === id)?.name

export function radarViewProps(bodyProps) {
  return {
    radarSource: bodyProps.radarSource,
    onRadarSourceChange: bodyProps.onRadarSourceChange,
    radarOutsideUs: bodyProps.radarOutsideUs,
    onRadarHelpOpen: bodyProps.onRadarHelpOpen,
    radarEnhanced: bodyProps.radarEnhanced,
    onRadarEnhancedChange: bodyProps.onRadarEnhancedChange,
    radarSensitivity: bodyProps.radarSensitivity,
    onRadarSensitivityChange: bodyProps.onRadarSensitivityChange,
    radarReading: bodyProps.radarReading,
    radarPlace: bodyProps.radarPlace,
  }
}

export function sourcesViewProps(bodyProps) {
  return {
    source: bodyProps.forecastSource,
    onSourceChange: bodyProps.onForecastSourceChange,
    state: bodyProps.forecastSourceState,
    weather: bodyProps.sourceWeather,
    radarClear: bodyProps.sourceRadarClear,
    location: bodyProps.sourceLocation,
    unit: bodyProps.unit,
  }
}

export const SUB_VIEW_TITLES = { colorcoding: 'Color Coding', radar: 'Radar', units: 'Units', theme: 'Theme', notifications: 'Notifications', detailtiles: 'Detail Tiles', sources: 'Sources', whatsnew: 'What’s New' }
