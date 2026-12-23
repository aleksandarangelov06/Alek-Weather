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
    if (!confirmDelete) {
      setConfirmDelete(true)
      setTimeout(() => setConfirmDelete(false), 3500)
      return
    }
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

export const ABOUT_DESC = 'Alek Weather uses free, open-source weather APIs. Open-Meteo provides the forecast, including the full seven-day outlook. In the US, current conditions and the next day or two of hourly detail come from NWS instead, for the range it forecasts hour by hour.'

export const ABOUT_APIS = [
  ['Weather & Forecast', 'api.open-meteo.com'],
  ['US Current & Hourly', 'api.weather.gov'],
  ['US Weather Alerts', 'api.weather.gov'],
  ['Canada Weather Alerts', 'api.weather.gc.ca'],
  ['Norway Weather Alerts', 'api.met.no'],
  ['Germany Weather Alerts', 'maps.dwd.de'],
  ['Air Quality', 'air-quality-api.open-meteo.com'],
  ['Geocoding', 'geocoding-api.open-meteo.com'],
  ['Radar Map Place Names', 'nominatim.openstreetmap.org'],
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

export const ACCURACY_DESC = 'Uses the radar to more accurately show the current conditions for your area.'

const RADAR_SENSITIVITY_OUTSIDE_US = 'Sensitivity only works in the US.'

// The line under the Sensitivity switch, plus the outside-the-US caveat.
export const sensitivityNote = (level, outsideUs) =>
  [RADAR_SENSITIVITY_DESC[level], outsideUs ? RADAR_SENSITIVITY_OUTSIDE_US : null].filter(Boolean).join(' ')

export const OPEN_TO_OPTIONS = [{ value: 'home', label: 'Home' }, { value: 'nearest', label: 'Nearest' }]

// Notifications and widgets only exist in the Android app, so only it mentions them.
export function openToDesc(openTo) {
  if (openTo !== 'nearest') return "Always opens to Home. Choose Nearest to open to whichever saved place you're at."
  return "Opens to the saved place you're near (within about 15 miles), and to Home anywhere else. " +
    (SHOW_APP_SETTINGS
      ? 'Notifications and widgets follow the place it last opened to.'
      : "Uses this browser's location, which Alek Weather only compares with your saved places.")
}

// Color Coding. `needsTemps` rows only do something to a colored temperature.
export const COLOR_TEMP_DESC = 'Represent the temperature from cold blue to hot red or glow in extreme conditions.'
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

// A line under the radar source picker saying what the selected one does.
export const RADAR_SOURCE_DESC = {
  auto: 'NOAA radar throughout: the national mosaic zoomed out, the radar station nearest the middle of the map zoomed in, and the HRRR model for the forecast. It changes radars as you move the map.',
  rainviewer: 'RainViewer\'s global radar, with NOAA\'s HRRR model for the forecast. Coarser and updated less often than NOAA\'s own radar.',
  mrms: 'NOAA\'s national radar mosaic, updated every few minutes. Smooth coverage at any zoom.',
  nexrad: 'The nearest single radar station. The sharpest detail, but it only reaches about 230 km out.',
}

export function radarViewProps(bodyProps) {
  return {
    radarSource: bodyProps.radarSource,
    onRadarSourceChange: bodyProps.onRadarSourceChange,
    radarOutsideUs: bodyProps.radarOutsideUs,
    onRadarHelpOpen: bodyProps.onRadarHelpOpen,
  }
}

export function accuracyViewProps(bodyProps) {
  return {
    radarEnhanced: bodyProps.radarEnhanced,
    onRadarEnhancedChange: bodyProps.onRadarEnhancedChange,
    radarSensitivity: bodyProps.radarSensitivity,
    onRadarSensitivityChange: bodyProps.onRadarSensitivityChange,
    radarReading: bodyProps.radarReading,
    radarPlace: bodyProps.radarPlace,
    radarOutsideUs: bodyProps.radarOutsideUs,
  }
}

export const SUB_VIEW_TITLES = { colorcoding: 'Color Coding', radar: 'Radar', accuracy: 'Enhanced Accuracy', effects: 'Weather Effects', units: 'Units', theme: 'Theme', notifications: 'Notifications', detailtiles: 'Details' }
