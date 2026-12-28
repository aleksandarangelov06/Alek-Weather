import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { usePersistentSetting, onByDefault, orDefault } from './usePersistentSetting'
import { loadJSON } from '../app/launch'
import { loadUnits, saveUnit } from '../utils/units'
import { MAX_CARD_TRANSPARENCY, IOS_FULL_CLARITY_AT } from '../utils/appearance'
import { applyMaterialTokens, DEFAULT_SEED, isValidSeed, resolveSeed, systemSeed, SYSTEM_SEED } from '../utils/materialTheme'
import { useIconSet } from '../utils/iconSet'
import { haptic, setHapticsEnabled, HAPTICS_KEY } from '../utils/haptics'
import { activeColorCoding, readColorSettings } from '../utils/colorCoding'
import { DEV_DEVICE } from '../utils/device'
import { IS_ANDROID_APP } from '../utils/version'

// How the forecast looks: units, theme, card glass, the animated sky, icons and color
// coding. Each is kept on the device; Settings changes them through the returned setters.

const THEME_KEY = 'alek-weather-theme'
const MATERIAL_COLOR_KEY = 'alek-weather-material-color' // seed hex for the Material You palette
const CARD_TRANSPARENCY_KEY = 'alek-weather-card-transparency' // 0–90, percent of card fill removed
const NOWCAST_MODE_KEY = 'alek-weather-nowcast-mode'
const STORM_MODE_KEY = 'alek-weather-storm-center-mode'
const COLOR_CODING_KEY = 'alek-weather-color-coding'
const ICON_MOTION_KEY = 'alek-weather-icon-motion'
const WEB_HOME_KEY = 'alek-weather-web-home' // the Web style's Home: 'forecast' | 'map'

const ANDROID_THIN_SCALE = 0.65

export function useDisplaySettings() {
  const [unit, changeUnit] = usePersistentSetting('alek-weather-unit', orDefault('F'))
  const [units, setUnits] = useState(loadUnits)
  const [darkMode, changeDarkMode] = usePersistentSetting(THEME_KEY, orDefault('system'))
  const [materialColor, setMaterialColor] = useState(() => {
    const saved = localStorage.getItem(MATERIAL_COLOR_KEY)
    if (saved === SYSTEM_SEED) return SYSTEM_SEED
    if (isValidSeed(saved)) return saved.toLowerCase()
    // The stand-in wallpaper color of ?device= is there to pick, not to start from.
    return systemSeed() && !DEV_DEVICE ? SYSTEM_SEED : DEFAULT_SEED
  })
  const [cardTransparency, changeCardTransparency] = usePersistentSetting(CARD_TRANSPARENCY_KEY, (raw) => {
    const saved = Number(raw)
    return Number.isFinite(saved) ? Math.min(MAX_CARD_TRANSPARENCY, Math.max(0, saved)) : 0
  })
  const [nowcastMode, changeNowcastMode] = usePersistentSetting(NOWCAST_MODE_KEY, orDefault('auto'))
  // 'on', 'off', or 'auto': only while a storm is on or near.
  const [stormCenter, changeStormCenter] = usePersistentSetting(STORM_MODE_KEY, (raw) => (raw === 'on' || raw === 'off' ? raw : 'auto'))
  const [webHome, changeWebHome] = usePersistentSetting(WEB_HOME_KEY, (raw) => (raw === 'map' ? 'map' : 'forecast'))
  const [weatherAnimations, changeWeatherAnimations] = usePersistentSetting('alek-weather-animations', onByDefault)
  // Rain and snow falling on the radar map. Off with the weather effects, too.
  const [radarAnimations, changeRadarAnimations] = usePersistentSetting('alek-weather-radar-animations', onByDefault)
  const [gyroscope, storeGyroscope] = usePersistentSetting('alek-weather-gyroscope', onByDefault)
  const [haptics, setHaptics] = useState(() => localStorage.getItem(HAPTICS_KEY) !== 'false')
  const [iconMotion, changeIconMotion] = usePersistentSetting(ICON_MOTION_KEY, onByDefault)
  const iconSet = useIconSet()
  // The choices as Settings shows them, and what they come to for the cards.
  const [colorSettings, setColorSettings] = useState(() => readColorSettings(loadJSON(COLOR_CODING_KEY)))
  const colorCoding = useMemo(() => activeColorCoding(colorSettings), [colorSettings])

  const changeUnitGroup = (group, value) => {
    setUnits(prev => ({ ...prev, [group]: value }))
    saveUnit(group, value)
  }

  const changeColorSetting = (key, value) => {
    setColorSettings(prev => {
      const next = { ...prev, [key]: value }
      localStorage.setItem(COLOR_CODING_KEY, JSON.stringify(next))
      return next
    })
  }

  const changeHaptics = (val) => {
    setHaptics(val)
    setHapticsEnabled(val)
    // Turning them on answers with one, so you feel what you just chose.
    if (val) haptic('tap')
  }

  const changeGyroscope = (val) => {
    storeGyroscope(val)
    if (val && typeof DeviceOrientationEvent !== 'undefined'
        && typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission().catch(() => {})
    }
  }

  const changeMaterialColor = (hex) => {
    if (hex === SYSTEM_SEED) {
      setMaterialColor(SYSTEM_SEED)
      localStorage.setItem(MATERIAL_COLOR_KEY, SYSTEM_SEED)
      return
    }
    if (!isValidSeed(hex)) return
    const seed = hex.toLowerCase()
    setMaterialColor(seed)
    localStorage.setItem(MATERIAL_COLOR_KEY, seed)
  }

  return {
    unit, changeUnit, units, changeUnitGroup,
    darkMode, changeDarkMode,
    materialColor, changeMaterialColor,
    cardTransparency, changeCardTransparency,
    nowcastMode, changeNowcastMode,
    stormCenter, changeStormCenter,
    webHome, changeWebHome,
    weatherAnimations, changeWeatherAnimations,
    radarAnimations, changeRadarAnimations,
    gyroscope, changeGyroscope,
    haptics, changeHaptics,
    iconMotion, changeIconMotion,
    iconSet,
    colorCoding, colorSettings, changeColorSetting,
  }
}

// The settings above as attributes and variables on <html>, which the CSS works off.
export function useRootAttributes({
  iconMotion, darkMode, platformTheme, webLayout, materialColor, cardTransparency, weatherAnimations,
}) {
  useEffect(() => {
    if (IS_ANDROID_APP) document.documentElement.setAttribute('data-native', 'android')
  }, [])

  useEffect(() => {
    const root = document.documentElement
    if (iconMotion) root.removeAttribute('data-icon-motion')
    else root.setAttribute('data-icon-motion', 'off')
  }, [iconMotion])

  useLayoutEffect(() => {
    const root = document.documentElement
    if (darkMode === 'on') root.setAttribute('data-theme', 'dark')
    else if (darkMode === 'off') root.setAttribute('data-theme', 'light')
    else root.removeAttribute('data-theme')
  }, [darkMode])

  useLayoutEffect(() => {
    const root = document.documentElement
    root.setAttribute('data-shell', webLayout ? 'desktop' : 'mobile')
    root.setAttribute('data-platform', platformTheme === 'ios' ? 'ios' : 'android')
    // Default is built on the Android structure, with its own type and palette on top.
    if (platformTheme === 'default' && !webLayout) root.setAttribute('data-style', 'default')
    else root.removeAttribute('data-style')
  }, [platformTheme, webLayout])

  useLayoutEffect(() => {
    const root = document.documentElement
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const paint = () => {
      const dark = darkMode === 'on' || (darkMode === 'system' && mq.matches)
      const seed = platformTheme === 'android' ? resolveSeed(materialColor) : null
      applyMaterialTokens(root, seed, dark ? 'dark' : 'light')
    }
    paint()
    mq.addEventListener('change', paint)
    const onVisible = () => { if (materialColor === SYSTEM_SEED && !document.hidden) paint() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      mq.removeEventListener('change', paint)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [materialColor, platformTheme, darkMode])

  useEffect(() => {
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame(() => document.documentElement.removeAttribute('data-booting'))
    })
    return () => cancelAnimationFrame(id)
  }, [])

  useLayoutEffect(() => {
    const root = document.documentElement
    const thinned = cardTransparency > 0 && weatherAnimations
    if (thinned && platformTheme === 'android') {
      root.style.setProperty('--md-card-alpha', `${100 - cardTransparency * ANDROID_THIN_SCALE}%`)
      root.setAttribute('data-card-glass', 'on')
    } else {
      root.style.removeProperty('--md-card-alpha')
      root.removeAttribute('data-card-glass')
    }
    if (thinned && platformTheme === 'ios') {
      root.style.setProperty('--ios-glass-clarity', String(cardTransparency / IOS_FULL_CLARITY_AT))
    } else {
      root.style.removeProperty('--ios-glass-clarity')
    }
    if (thinned && platformTheme !== 'web') {
      root.style.setProperty('--card-glass-t', String(cardTransparency / MAX_CARD_TRANSPARENCY))
    } else {
      root.style.removeProperty('--card-glass-t')
    }
  }, [cardTransparency, platformTheme, weatherAnimations])
}
