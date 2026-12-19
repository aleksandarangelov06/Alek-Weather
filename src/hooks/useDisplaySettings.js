import { useEffect, useLayoutEffect, useState } from 'react'
import { usePersistentSetting, onByDefault, orDefault } from './usePersistentSetting'
import { loadJSON } from '../app/launch'
import { loadUnits, saveUnit } from '../utils/units'
import { MAX_CARD_TRANSPARENCY, IOS_FULL_CLARITY_AT } from '../utils/appearance'
import { applyMaterialTokens, DEFAULT_SEED, isValidSeed, resolveSeed, systemSeed, SYSTEM_SEED } from '../utils/materialTheme'
import { useIconSet } from '../utils/iconSet'
import { haptic, setHapticsEnabled, HAPTICS_KEY } from '../utils/haptics'
import { RADAR_SWEEP_KEY } from '../components/RadarSweep'
import { IS_ANDROID_APP } from '../utils/version'

// How the forecast looks: units, theme, card glass, the animated sky, icons and color
// coding. Each is kept on the device; Settings changes them through the returned setters.

const THEME_KEY = 'alek-weather-theme'
const MATERIAL_COLOR_KEY = 'alek-weather-material-color' // seed hex for the Material You palette
const CARD_TRANSPARENCY_KEY = 'alek-weather-card-transparency' // 0–90, percent of card fill removed
const CARD_LAYOUT_KEY = 'alek-weather-layout' // 'connected' (one sheet) | 'separate' (a card each)
const NOWCAST_MODE_KEY = 'alek-weather-nowcast-mode'
const COLOR_CODING_KEY = 'alek-weather-color-coding'
const DEFAULT_COLOR_CODING = { current: false, hourly: true, daily: true, overview: true, details: true, glance: true, glow: true, frost: true }
const ICON_MOTION_KEY = 'alek-weather-icon-motion'

const ANDROID_THIN_SCALE = 0.65

export function useDisplaySettings() {
  const [unit, changeUnit] = usePersistentSetting('alek-weather-unit', orDefault('F'))
  const [units, setUnits] = useState(loadUnits)
  const [darkMode, changeDarkMode] = usePersistentSetting(THEME_KEY, orDefault('system'))
  const [materialColor, setMaterialColor] = useState(() => {
    const saved = localStorage.getItem(MATERIAL_COLOR_KEY)
    if (saved === SYSTEM_SEED) return SYSTEM_SEED
    if (isValidSeed(saved)) return saved.toLowerCase()
    return systemSeed() ? SYSTEM_SEED : DEFAULT_SEED
  })
  const [cardTransparency, changeCardTransparency] = usePersistentSetting(CARD_TRANSPARENCY_KEY, (raw) => {
    const saved = Number(raw)
    return Number.isFinite(saved) ? Math.min(MAX_CARD_TRANSPARENCY, Math.max(0, saved)) : 0
  })
  const [cardLayout, changeCardLayout] = usePersistentSetting(CARD_LAYOUT_KEY, (raw) => (raw === 'separate' ? 'separate' : 'connected'))
  const [nowcastMode, changeNowcastMode] = usePersistentSetting(NOWCAST_MODE_KEY, orDefault('auto'))
  const [weatherAnimations, changeWeatherAnimations] = usePersistentSetting('alek-weather-animations', onByDefault)
  const [gyroscope, storeGyroscope] = usePersistentSetting('alek-weather-gyroscope', onByDefault)
  const [haptics, setHaptics] = useState(() => localStorage.getItem(HAPTICS_KEY) !== 'false')
  const [iconMotion, changeIconMotion] = usePersistentSetting(ICON_MOTION_KEY, onByDefault)
  const [radarSweep, changeRadarSweep] = usePersistentSetting(RADAR_SWEEP_KEY, onByDefault)
  const iconSet = useIconSet()
  const [colorCoding, setColorCoding] = useState(() => {
    const saved = loadJSON(COLOR_CODING_KEY)
    return saved ? { ...DEFAULT_COLOR_CODING, ...saved, current: DEFAULT_COLOR_CODING.current } : DEFAULT_COLOR_CODING
  })

  const changeUnitGroup = (group, value) => {
    setUnits(prev => ({ ...prev, [group]: value }))
    saveUnit(group, value)
  }

  const setAllColorCoding = (on) => {
    setColorCoding(prev => {
      const next = { ...prev }
      for (const key of Object.keys(DEFAULT_COLOR_CODING)) if (key !== 'current') next[key] = on
      localStorage.setItem(COLOR_CODING_KEY, JSON.stringify(next))
      return next
    })
  }

  const toggleColorCoding = (key) => {
    setColorCoding(prev => {
      const next = { ...prev, [key]: !prev[key] }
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
    cardLayout, changeCardLayout,
    nowcastMode, changeNowcastMode,
    weatherAnimations, changeWeatherAnimations,
    gyroscope, changeGyroscope,
    haptics, changeHaptics,
    iconMotion, changeIconMotion,
    radarSweep, changeRadarSweep,
    iconSet,
    colorCoding, toggleColorCoding, setAllColorCoding,
  }
}

// The settings above as attributes and variables on <html>, which the CSS works off.
export function useRootAttributes({
  iconMotion, darkMode, platformTheme, webLayout, cardLayout, materialColor, cardTransparency, weatherAnimations,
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
    if (!webLayout && cardLayout === 'connected') root.setAttribute('data-layout', 'connected')
    else root.removeAttribute('data-layout')
  }, [cardLayout, webLayout])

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
