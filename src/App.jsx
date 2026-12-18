import { useState, useEffect, useEffectEvent, useLayoutEffect, useRef, useCallback, useReducer, useMemo } from 'react'
import {
  Search, MapPin, MapPinOff, AlertCircle, HelpCircle, ArrowLeft, Building2, X, Navigation, Bookmark,
  ArrowUpDown, Check, Plus,
} from 'lucide-react'
import { ReorderList } from './components/ReorderListLazy'
import { preloadReorderList } from './components/reorderChunk'
import { blockMeta } from './components/blockMeta'
import { useCoverHistory } from './utils/detailCover'
import { useWeather } from './hooks/useWeather'
import { useStaleRefresh } from './hooks/useStaleRefresh'
import { RADAR_ENHANCED_KEY, RADAR_SENSITIVITY, RADAR_SENSITIVITY_KEY } from './hooks/useRadarPrecip'
import { radarReading } from './utils/radarReading'
import { inMrmsDomain } from './utils/mrms'
import { useSavedCities } from './hooks/useSavedCities'
import { usePersistentSetting, onByDefault, orDefault } from './hooks/usePersistentSetting'
import { useRecentSearches } from './hooks/useRecentSearches'
import { SearchBar } from './components/SearchBar'
import { StyleCoverArt } from './components/StyleCoverArt'
import { SavedCities } from './components/SavedCities'
import { CurrentWeather } from './components/CurrentWeather'
import { HourlyForecast } from './components/HourlyForecast'
import { WeatherRadar } from './components/WeatherRadarLazy'
import { WeatherCanvas } from './components/WeatherCanvas'
import { SkyStage } from './components/SkyStage'
import { PrecipNowcast } from './components/PrecipNowcast'
import { PrecipTotals } from './components/PrecipTotals'
import { RADAR_SWEEP_KEY } from './components/RadarSweep'
import { WeatherAlerts } from './components/WeatherAlerts'
import { WeatherOverview } from './components/WeatherOverview'
import { BriefingCard } from './components/BriefingCard'
import { briefingDay, placeNow } from './utils/briefing'
import { SettingsPage } from './components/SettingsPageLazy'
// Kept out of the startup code: below the first screen, or opened on request.
import { DailyForecast, WeatherDetails, HelpPage, SearchSheet, SavedCitiesPage } from './components/startupParts'
import { preloadParts } from './components/lazyPart'
import { StormCenterBanner, StormSheet } from './components/StormSheet'
import { ExplorePage } from './components/ExplorePageLazy'
import { isStormAlert, sortAlerts, stormTint } from './utils/stormCenter'
import { resolveStyle } from './utils/alertStyle'
import { useStormCenter, useStormView } from './hooks/useStormCenter'
import { preloadSettings } from './components/settingsChunk'
import { BuildingsIcon, GearIcon, SearchIcon } from './components/headerGlyphs'
import { SlidersIcon } from './components/SlidersIcon'
import { MAX_CARD_TRANSPARENCY, IOS_FULL_CLARITY_AT } from './utils/appearance'
import { loadWebShell, loadedWebShell } from './components/web/webShellChunk'
import { STORM_TAB, TABS as WEB_TABS, useWebTab } from './components/web/tabs'
import { placeFromUrl, tabFromUrl, writeUrl } from './utils/pageUrl'
import { loadHiddenTiles, loadTileOrder, saveHiddenTiles, saveTileOrder } from './utils/detailTiles'
import { SplashCities } from './components/SplashCities'
import { LoadingScreen } from './components/LoadingScreen'
import { liveWeatherCode, getWeatherInfo, toTemp } from './utils/weatherCodes'
import { isSnowing } from './utils/conditions'
import { WeatherIcon } from './components/WeatherIcon'
import { useIconSet, setIconSet } from './utils/iconSet'
import { useLocalConditions, locatedPlace, localConditionsFailed } from './hooks/useLocalConditions'
import { rememberConditions } from './hooks/placeConditions'
import { loadUnits, saveUnit } from './utils/units'
import { APP_VERSION_LABEL, IS_ANDROID_APP } from './utils/version'
import { UpdateToast } from './components/UpdateToast'
import { WebUpdateToast } from './components/WebUpdateToast'
import { useWebUpdateReady } from './utils/webUpdate'
import { SourceNote } from './components/SourceNote'
import { ApkPrompt } from './components/ApkPrompt'
import { IS_PHONE, IS_DESKTOP } from './utils/device'
import { DESKTOP_MQ, PLATFORM_THEME_KEY, initialPlatformTheme } from './utils/platformTheme'
import { applyMaterialTokens, DEFAULT_SEED, isValidSeed, resolveSeed, systemSeed, SYSTEM_SEED } from './utils/materialTheme'
import { useNotifications } from './hooks/useNotifications'
import { useNotificationOpen } from './hooks/useNotificationOpen'
import { useOpenPlace } from './hooks/useOpenPlace'
import {
  OPEN_TO_KEY, MAX_FIX_AGE_MS, loadOpenTo, lastKnownFix, chooseOpenPlace, followedPlace,
  canOpenToNearest, hasInstantFix, loadAutoPlace, hasLocationPermission, askLocationPermission,
} from './utils/openPlace'
import { syncNotificationSettings, notificationPlace, notificationTargetPlace, samePlace } from './utils/notifications'
import { liftNativeBoot, rememberBootLook } from './utils/bootStage'
import { popHeroIcon } from './utils/iconHandoff'
import { armPageTransition } from './utils/pageTransition'
import { installTactilePress } from './utils/tactilePress'
import { haptic, setHapticsEnabled, HAPTICS_KEY } from './utils/haptics'
import './App.css'
import './PhoneShell.css'

function skyClass(code, isDay) {
  if (code == null) return ''
  if (code === 95 || code === 96 || code === 99) return 'sky-storm'
  if ((code >= 51 && code <= 65) || (code >= 80 && code <= 82)) return isDay ? 'sky-rain-day' : 'sky-rain-night'
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return isDay ? 'sky-snow-day' : 'sky-snow-night'
  if (code === 45 || code === 48) return 'sky-fog'
  if (code === 3) return isDay ? 'sky-overcast-day' : 'sky-overcast-night'
  if (code === 2) return isDay ? 'sky-partly-day' : 'sky-partly-night'
  return isDay ? 'sky-clear-day' : 'sky-clear-night'
}

const SKY_LEVEL = {
  'sky-clear-day':     'sky-lvl-slight',
  'sky-clear-night':   'sky-lvl-darkest',
  'sky-partly-day':    'sky-lvl-slight',
  'sky-partly-night':  'sky-lvl-dark',
  'sky-overcast-day':  'sky-lvl-medium',
  'sky-overcast-night':'sky-lvl-darkest',
  'sky-fog':           'sky-lvl-slight',
  'sky-rain-day':      'sky-lvl-dark',
  'sky-rain-night':    'sky-lvl-darkest',
  'sky-snow-day':      'sky-lvl-slight',
  'sky-snow-night':    'sky-lvl-dark',
  'sky-storm':         'sky-lvl-darkest',
}

const SKY_CARD_VARS = {
  'sky-clear-day':      { '--sky-card': '#2a6cb4', '--sky-card-deep': '#235d9e' },
  'sky-clear-night':    { '--sky-card': '#182452', '--sky-card-deep': '#111a3e' },
  'sky-partly-day':     { '--sky-card': '#3d6f9f', '--sky-card-deep': '#335f8a' },
  'sky-partly-night':   { '--sky-card': '#243447', '--sky-card-deep': '#1b2838' },
  'sky-overcast-day':   { '--sky-card': '#4e6572', '--sky-card-deep': '#41545f' },
  'sky-overcast-night': { '--sky-card': '#23343c', '--sky-card-deep': '#1a282e' },
  'sky-fog':            { '--sky-card': '#6b7f8a', '--sky-card-deep': '#5b6d77' },
  'sky-rain-day':       { '--sky-card': '#40535e', '--sky-card-deep': '#34454e' },
  'sky-rain-night':     { '--sky-card': '#1c2930', '--sky-card-deep': '#151f25' },
  'sky-snow-day':       { '--sky-card': '#647a89', '--sky-card-deep': '#556876' },
  'sky-snow-night':     { '--sky-card': '#2a3a42', '--sky-card-deep': '#202d34' },
  'sky-storm':          { '--sky-card': '#1a2038', '--sky-card-deep': '#12172a' },
}

const SKY_THEME_COLOR = {
  'sky-clear-day':      ['#1565c0', '#081627'],
  'sky-clear-night':    ['#050d1f', '#050d1f'],
  'sky-partly-day':     ['#2e6da4', '#0d1926'],
  'sky-partly-night':   ['#0d1520', '#0d1520'],
  'sky-overcast-day':   ['#455a64', '#11181c'],
  'sky-overcast-night': ['#121a1d', '#121a1d'],
  'sky-fog':            ['#90a4ae', '#222b30'],
  'sky-rain-day':       ['#263238', '#0d1316'],
  'sky-rain-night':     ['#0d1418', '#0d1418'],
  'sky-snow-day':       ['#78909c', '#161e23'],
  'sky-snow-night':     ['#1c2529', '#1c2529'],
  'sky-storm':          ['#0a0c14', '#0a0c14'],
}

const SKY_NAV_COLOR = {
  'sky-clear-day':      ['#81d4fa', '#174a7c'],
  'sky-clear-night':    ['#1a237e', '#1a237e'],
  'sky-partly-day':     ['#a8cce8', '#2e4d63'],
  'sky-partly-night':   ['#243040', '#243040'],
  'sky-overcast-day':   ['#90a4ae', '#2d3e47'],
  'sky-overcast-night': ['#243038', '#243038'],
  'sky-fog':            ['#cfd8dc', '#4a575f'],
  'sky-rain-day':       ['#546e7a', '#23323b'],
  'sky-rain-night':     ['#1c272d', '#1c272d'],
  'sky-snow-day':       ['#b0bec5', '#32424b'],
  'sky-snow-night':     ['#2e3d44', '#2e3d44'],
  'sky-storm':          ['#1a1f38', '#1a1f38'],
}

// The night sky's stars, scattered once per page load.
const STARS = Array.from({ length: 40 }, () => ({
  top:   `${Math.random() * 88 + 4}%`,
  left:  `${Math.random() * 92 + 2}%`,
  dur:   `${(Math.random() * 3 + 2).toFixed(1)}s`,
  delay: `${-(Math.random() * 4).toFixed(1)}s`,
}))

const DOCK_LEAD_PX = 140

const THEME_KEY = 'alek-weather-theme'
const MATERIAL_COLOR_KEY = 'alek-weather-material-color' // seed hex for the Material You palette
const CARD_TRANSPARENCY_KEY = 'alek-weather-card-transparency' // 0–90, percent of card fill removed
const CARD_LAYOUT_KEY = 'alek-weather-layout' // 'connected' (one sheet) | 'separate' (a card each)

const MOBILE_MQ = '(max-width: 939.98px)'

function nextIsDesktop(current) {
  if (window.matchMedia(DESKTOP_MQ).matches) return true
  if (window.matchMedia(MOBILE_MQ).matches) return false
  return current
}

const ANDROID_THIN_SCALE = 0.65

const SETTINGS_CLOSE_MS = 260
const STYLE_COVER_IN_MS = 240
// Long enough for the cover's art to play: the robot's wave, the apple's bite.
const STYLE_COVER_HOLD_MS = 900
const STYLE_COVER_OUT_MS = 380
const STYLE_NAMES = { ios: 'iOS', android: 'Android', web: 'Web' }
const SETTINGS_OPEN_MS = 240
const SEARCH_OPEN_MS = 240
const SEARCH_CLOSE_MS = 220
const SPLASH_ENTER_DROP_MS = 250
const SPLASH_ENTER_MS = 340
const PRESS_DIP_MIN_MS = 110
const PRESS_DIP_SELECTOR = '.app-header .header-icon-btn, .app-header .settings-btn, .current-card .fav-btn, .current-card .save-btn'
const LONG_PRESS_MS = 700

function loadJSON(key) {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') }
  catch { return null }
}

// The place the app opens to: Home (or the first saved place), or with "Open to: Nearest
// saved place" whichever saved place the device is near. Decided before anything draws, so
// the boot screen and the cached reading are already the right place's. The Android app
// knows the phone's last position at once; a browser only after a moment, so there it opens
// to the place it opened to last time. Either way useOpenPlace checks a fresh position next.
// A link to a place (?place=…&lat=…&lon=…) beats all of that, and nothing moves it off.
const LAUNCH = (() => {
  const linked = placeFromUrl()
  if (linked) return { place: linked, byFix: false, at: Date.now(), linked: true }
  try {
    const home = JSON.parse(localStorage.getItem('alek-weather-home'))
    const cities = JSON.parse(localStorage.getItem('alek-weather-saved')) ?? []
    const openTo = loadOpenTo()
    if (openTo === 'nearest' && !hasInstantFix()) {
      const last = followedPlace({ openTo, autoPlace: loadAutoPlace(), home, cities })
      return { place: last ?? chooseOpenPlace({ openTo, fix: null, home, cities }), byFix: false, at: Date.now() }
    }
    const fix = openTo === 'nearest' ? lastKnownFix() : null
    const usable = !!fix && (fix.at == null || Date.now() - fix.at <= MAX_FIX_AGE_MS)
    return { place: chooseOpenPlace({ openTo, fix, home, cities }), byFix: usable, at: Date.now() }
  } catch { return { place: null, byFix: false, at: Date.now() } }
})()
const INITIAL_CITY = LAUNCH.place
const HAS_SAVED_CITY = !!INITIAL_CITY

// Launch boot screen timing (see the #boot effect in App), in ms since page start.
// Kept short: the launch screen is a still logo, so it gets out of the way fast and,
// when the forecast is slow, hands the wait to LoadingScreen rather than sit there.
const BOOT_MIN_MS = 350
const BOOT_MAX_MS = 1200    // from mount: longest it waits for the forecast
const BOOT_PREP_MS = 150
const BOOT_FADE_MS = 220    // index.html's #boot transition
const BOOT_DONE_MS = 300
const BOOT_SKY_KEY = 'alek-weather-boot-sky'

const BLOCK_ORDER_KEY = 'alek-weather-block-order'
// How many history entries a settings sub-page sits above Settings itself.
// Enhanced accuracy only opens from the Radar page.
const subViewDepth = (view) => (view === 'accuracy' ? 2 : view ? 1 : 0)

const REMOVABLE_BLOCKS = ['overview', 'today', 'totals']
const HIDDEN_BLOCKS_KEY = 'alek-weather-hidden-blocks'
const DEFAULT_BLOCK_ORDER = ['today', 'overview', 'nowcast', 'totals', 'hourly', 'daily', 'details', 'radar']
const SHOW_TODAY_KEY = 'alek-weather-show-today'

// The 'today' block was At a Glance; it's now the Briefing card. Once, put it back on and
// at the top, since a layout that hid or buried At a Glance says nothing about this card.
// After that, hiding and reordering it stick as usual.
const BRIEFING_MOVED_KEY = 'alek-weather-briefing-moved'
;(() => {
  try {
    if (localStorage.getItem(BRIEFING_MOVED_KEY)) return
    const order = JSON.parse(localStorage.getItem(BLOCK_ORDER_KEY) ?? 'null')
    if (Array.isArray(order)) {
      localStorage.setItem(BLOCK_ORDER_KEY, JSON.stringify(['today', ...order.filter(id => id !== 'today')]))
    }
    localStorage.removeItem(SHOW_TODAY_KEY)
    localStorage.setItem(BRIEFING_MOVED_KEY, '1')
  } catch { /* storage off */ }
})()
const NOWCAST_MODE_KEY  = 'alek-weather-nowcast-mode'
const COLOR_CODING_KEY  = 'alek-weather-color-coding'
const DEFAULT_COLOR_CODING = { current: false, hourly: true, daily: true, overview: true, details: true, glance: true, glow: true, frost: true }
const ICON_MOTION_KEY   = 'alek-weather-icon-motion'
const RADAR_MODE_KEY = 'alek-weather-radar-mode' // 'combined' | 'split'
const RADAR_SOURCE_KEY = 'alek-weather-radar-source' // 'rainviewer' | 'auto' | 'mrms' | 'nexrad'
const RADAR_SOURCES = ['rainviewer', 'auto', 'mrms', 'nexrad']

const pressOnKey = (action) => (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return
  e.preventDefault()
  action()
}

// Moves the item at `from` to `to`, the rest shuffling up or down to make room.
function arrayMove(list, from, to) {
  const next = list.slice()
  next.splice(to, 0, next.splice(from, 1)[0])
  return next
}

function App() {
  const [unit, changeUnit] = usePersistentSetting('alek-weather-unit', orDefault('F'))
  const [units, setUnits] = useState(loadUnits)
  const [darkMode, changeDarkMode] = usePersistentSetting(THEME_KEY, orDefault('system'))
  const [platformTheme, setPlatformTheme] = useState(initialPlatformTheme)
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
  const [showToday, changeShowToday] = usePersistentSetting(SHOW_TODAY_KEY, onByDefault)
  const [nowcastMode, changeNowcastMode] = usePersistentSetting(NOWCAST_MODE_KEY, orDefault('auto'))
  const [weatherAnimations, changeWeatherAnimations] = usePersistentSetting('alek-weather-animations', onByDefault)
  const [gyroscope, storeGyroscope] = usePersistentSetting('alek-weather-gyroscope', onByDefault)
  const [haptics, setHaptics] = useState(() => localStorage.getItem(HAPTICS_KEY) !== 'false')
  const [iconMotion, changeIconMotion] = usePersistentSetting(ICON_MOTION_KEY, onByDefault)
  const [radarSweep, changeRadarSweep] = usePersistentSetting(RADAR_SWEEP_KEY, onByDefault)
  const iconSet = useIconSet()
  const [radarEnhanced, changeRadarEnhanced] = usePersistentSetting(RADAR_ENHANCED_KEY, onByDefault)
  const [radarMode, changeRadarMode] = usePersistentSetting(RADAR_MODE_KEY, (saved) => {
    // Combined unless split was picked in Settings.
    return saved === 'split' ? 'split' : 'combined'
  })
  const [radarSource, changeRadarSource] = usePersistentSetting(RADAR_SOURCE_KEY, (saved) => (RADAR_SOURCES.includes(saved) ? saved : 'auto'))
  const [colorCoding, setColorCoding] = useState(() => {
    const saved = loadJSON(COLOR_CODING_KEY)
    return saved ? { ...DEFAULT_COLOR_CODING, ...saved, current: DEFAULT_COLOR_CODING.current } : DEFAULT_COLOR_CODING
  })
  const [installPrompt, setInstallPrompt] = useState(null)
  const webUpdateReady = useWebUpdateReady()
  const [showSettings, setShowSettings] = useState(false)
  const [settingsClosing, setSettingsClosing] = useState(false)
  // True only while the cog is turning, before the panel is mounted.
  const [settingsOpening, setSettingsOpening] = useState(false)
  // The full-screen cover over an app-style switch: { to, leaving } or null.
  const [styleCover, setStyleCover] = useState(null)
  const styleCoverTimers = useRef([])
  const styleSwitchRef = useRef(0)
  useEffect(() => () => styleCoverTimers.current.forEach(clearTimeout), [])
  const settingsOpenTimer = useRef(null)
  // The same, for the magnifier's sweep and the search overlay.
  const [searchSweeping, setSearchSweeping] = useState(false)
  const searchOpenTimer = useRef(null)
  const [subView, setSubView] = useState(null) // null | 'colorcoding' | 'radar' | 'accuracy' | 'effects' | 'units' | 'theme' | 'notifications' | 'detailtiles'
  const [isDesktop, setIsDesktop] = useState(() => window.matchMedia(DESKTOP_MQ).matches)
  const [webTab, storeWebTab] = useWebTab()
  const [webPage, setWebPage] = useState(null)
  // Counts clicks on the Alek Weather mark while Home is up: each resets Home's view.
  const [homeReset, setHomeReset] = useState(0)
  const [help, setHelp] = useState(null) // { article } while the Help page is open
  const [stormOpen, setStormOpen] = useState(false)
  const stormGoTo = useRef(null)
  const [exploreOpen, setExploreOpen] = useState(false)
  const exploreGoTo = useRef(null)

  const webLayout = platformTheme === 'web'
  const navPageUp = webLayout && webPage != null
  if (!webLayout && webPage != null) setWebPage(null)

  // A tab the person picks goes in the browser history, so Back steps through the tabs.
  // `replace` is for the app's own moves (back to Home on a new place), which don't.
  const setWebTab = useCallback((id, { replace = false } = {}) => {
    storeWebTab(id)
    if (webLayout && !replace) writeUrl({ tab: id }, { push: true })
  }, [storeWebTab, webLayout])
  useEffect(() => { writeUrl({ tab: webLayout ? webTab : null }) }, [webLayout, webTab])

  const web = webLayout ? loadedWebShell() : null
  const [, webShellLanded] = useReducer((n) => n + 1, 0)
  useEffect(() => {
    if (webLayout && !loadedWebShell()) loadWebShell().then(webShellLanded, () => {})
  }, [webLayout])

  const [searchOpen, setSearchOpen] = useState(false)
  const [searchClosing, setSearchClosing] = useState(false)
  const [searchInitialQuery, setSearchInitialQuery] = useState('')
  const [savedOpen, setSavedOpen] = useState(false)
  const [savedClosing, setSavedClosing] = useState(false)
  const [splashPhase, setSplashPhase] = useState(HAS_SAVED_CITY ? 'done' : 'visible')
  const [splashSaved, setSplashSaved] = useState(false)
  if (splashSaved && splashPhase === 'done') setSplashSaved(false)

  const webSplash = webLayout && splashPhase !== 'done'
  const headerOnSplash = webLayout ? splashPhase !== 'done' : (splashPhase === 'visible' || splashPhase === 'enter')
  const headerRef = useRef(null)
  const searchAreaRef = useRef(null)
  const searchOverlayRef = useRef(null)
  const searchBackdropRef = useRef(null)
  const settingsSkyRef = useRef(null)
  const searchHoldTimer = useRef(null)
  const searchLongPressed = useRef(false)
  const [searchHolding, setSearchHolding] = useState(false)
  const [blockOrder, setBlockOrder] = useState(() => {
    const saved = loadJSON(BLOCK_ORDER_KEY)
    if (!saved) return DEFAULT_BLOCK_ORDER
    const order = [...saved]
    DEFAULT_BLOCK_ORDER.forEach((id, i) => {
      if (order.includes(id)) return
      const after = DEFAULT_BLOCK_ORDER.slice(0, i).reverse().find(p => order.includes(p))
      order.splice(after ? order.indexOf(after) + 1 : 0, 0, id)
    })
    return order
  })

  const [reordering, setReordering] = useState(false)
  const endReorder = useCoverHistory(reordering, () => setReordering(false))

  // A row dropped onto another (see ReorderList).
  // The Details card's tiles, in the order set in Settings > Tiles > Details.
  const [tileOrder, setTileOrder] = useState(loadTileOrder)
  const changeTileOrder = useCallback((next) => {
    setTileOrder(next)
    saveTileOrder(next)
  }, [])
  const [hiddenTiles, setHiddenTiles] = useState(loadHiddenTiles)
  const changeHiddenTiles = useCallback((next) => {
    setHiddenTiles(next)
    saveHiddenTiles(next)
  }, [])
  const shownTiles = useMemo(() => tileOrder.filter((id) => !hiddenTiles.includes(id)), [tileOrder, hiddenTiles])

  const moveBlock = (id, overId) => {
    setBlockOrder(prev => {
      const next = arrayMove(prev, prev.indexOf(id), prev.indexOf(overId))
      localStorage.setItem(BLOCK_ORDER_KEY, JSON.stringify(next))
      return next
    })
  }

  const {
    location, weather, airQuality, alerts, lastUpdated, searchResults, loading, error,
    searchCity, selectCity, locateMe, setSearchResults, fetchWeather, restoreReading, reset, clearError, retry,
    reapplyRadar,
  } = useWeather(INITIAL_CITY)

  const placeKey = location ? `${location.latitude},${location.longitude}` : ''
  const [reorderPlace, setReorderPlace] = useState(placeKey)
  if (reorderPlace !== placeKey) {
    setReorderPlace(placeKey)
    setReordering(false)
  }
  useEffect(() => {
    if (reordering) window.scrollTo(0, 0)
  }, [reordering])

  // Launch load, background refresh, and refresh-after-restore (see the hook).
  const refreshIfStale = useStaleRefresh({ initialCity: INITIAL_CITY, location, weather, lastUpdated, fetchWeather })

  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (splashPhase === 'done' && !weather && !loading && !error && !navPageUp) setSplashPhase('visible')
  }, [splashPhase, weather, loading, error, navPageUp])

  useEffect(() => {
    if (weather && location && lastUpdated) rememberConditions(location, weather, lastUpdated.getTime())
  }, [lastUpdated, weather]) // eslint-disable-line react-hooks/exhaustive-deps

  const [radarSensitivity, storeRadarSensitivity] = usePersistentSetting(
    RADAR_SENSITIVITY_KEY, (saved) => (Object.hasOwn(RADAR_SENSITIVITY, saved ?? '') ? saved : 'balanced'))
  // Stored first, so the radar verdict run again reads the new level.
  const changeRadarSensitivity = useCallback((next) => {
    storeRadarSensitivity(next)
    reapplyRadar()
  }, [storeRadarSensitivity, reapplyRadar])

  const radarClear = radarEnhanced ? (weather?.radarClear ?? null) : null
  const radarTrend = radarEnhanced ? (weather?.current?.radar_trend ?? null) : null

  const { cities, save, remove, isSaved, home, setHome, unsetHome, isHome } = useSavedCities()
  const { recents, addRecent, removeRecent } = useRecentSearches()
  const { notifyEnabled, notifyTypes, permission: notifyPermission, summaryAt: notifySummaryAt, toggleNotifyEnabled, toggleType, setSummaryAt: setNotifySummaryAt } = useNotifications()

  const saveCurrent = useCallback(() => save(location), [save, location])
  const removeCurrent = useCallback(() => remove(location), [remove, location])
  const setHomeCurrent = useCallback(() => setHome(location), [setHome, location])
  const goHome = useCallback(() => { if (home) fetchWeather(home) }, [home, fetchWeather])
  const refreshCurrent = useCallback(() => fetchWeather(location), [fetchWeather, location])

  // The Web style's refresh: the page stays up and the new reading slides in under it.
  // A failure is noted against the reading it left showing, so any newer one clears it.
  const [refreshing, setRefreshing] = useState(false)
  const [refreshFailedOn, setRefreshFailedOn] = useState(null)
  const refreshInPlace = useCallback(async () => {
    if (!location || refreshing) return
    setRefreshing(true)
    const ok = await fetchWeather(location, { silent: true })
    setRefreshing(false)
    setRefreshFailedOn(ok === false ? lastUpdated : null)
  }, [fetchWeather, location, refreshing, lastUpdated])
  const refreshFailed = refreshFailedOn != null && refreshFailedOn === lastUpdated

  // The address names the place on show, so a link or a reload opens on it. Kept while
  // a place is loading or failed to load, so a retry still has it.
  useEffect(() => {
    if (location) writeUrl({ place: location })
    else if (!loading && !error) writeUrl({ place: null })
  }, [location, loading, error])

  const [openTo, storeOpenTo] = usePersistentSetting(OPEN_TO_KEY, (raw) => (raw === 'nearest' ? 'nearest' : 'home'))
  const changeOpenTo = async (next) => {
    // Nearest needs the phone's position: ask first, and stay on Home if it's refused.
    if (next === 'nearest' && !hasLocationPermission() && !(await askLocationPermission())) return
    storeOpenTo(next)
  }
  const { autoPlace, stopAutoSwitch } = useOpenPlace({
    openTo, home, cities, location, launch: LAUNCH, fetchWeather,
    busy: showSettings || searchOpen || savedOpen || stormOpen || exploreOpen || !!help,
  })

  // Notifications (and the widgets) follow the place the app last opened to by nearest
  // place; otherwise Home, as before.
  const notifyPlace = followedPlace({ openTo, autoPlace, home, cities }) ?? notificationPlace({ home, cities, location })
  const notifyLat = notifyPlace?.latitude ?? null
  const notifyLon = notifyPlace?.longitude ?? null
  // The widgets show this place too, under its name and in these units.
  const notifyName = notifyPlace?.name ?? null
  const windUnit = units.wind
  const pressureUnit = units.pressure
  useEffect(() => {
    if (!IS_ANDROID_APP) return
    const place = notifyLat != null && notifyLon != null ? { latitude: notifyLat, longitude: notifyLon, name: notifyName } : null
    syncNotificationSettings({
      enabled: notifyEnabled, types: notifyTypes, location: place, unit,
      units: { wind: windUnit, pressure: pressureUnit },
      summaryAt: notifySummaryAt,
    })
  }, [notifyEnabled, notifyTypes, notifyLat, notifyLon, notifyName, unit, windUnit, pressureUnit, notifySummaryAt])
  useEffect(() => {
    const handler = (e) => { e.preventDefault(); setInstallPrompt(e) }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  const handleInstall = async () => {
    if (!installPrompt) return
    installPrompt.prompt()
    const { outcome } = await installPrompt.userChoice
    if (outcome === 'accepted') setInstallPrompt(null)
  }

  useEffect(() => {
    const wide = window.matchMedia(DESKTOP_MQ)
    const narrow = window.matchMedia(MOBILE_MQ)
    const handler = () => setIsDesktop(nextIsDesktop)
    wide.addEventListener('change', handler)
    narrow.addEventListener('change', handler)
    handler()
    return () => {
      wide.removeEventListener('change', handler)
      narrow.removeEventListener('change', handler)
    }
  }, [])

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

  const firstOpenRef = useRef(true)
  const [splashHold, setSplashHold] = useState(false)
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (splashPhase !== 'visible') return
    if (error && !weather) { setSplashHold(false); setSplashPhase('done'); return }
    if (!weather) return
    if (!firstOpenRef.current) { setSplashHold(false); setSplashPhase('exit'); return }
    firstOpenRef.current = false
    setSplashHold(true)
    const exit = () => { setSplashHold(false); setSplashPhase('exit') }
    const ric = window.requestIdleCallback
    let t = 0, idle = 0
    if (ric) idle = ric(exit, { timeout: 450 })
    else t = setTimeout(exit, 450)
    return () => {
      clearTimeout(t)
      if (idle) window.cancelIdleCallback?.(idle)
    }
  }, [weather, error]) // eslint-disable-line react-hooks/exhaustive-deps
  /* eslint-enable react-hooks/set-state-in-effect */

  const bootReady = !HAS_SAVED_CITY || !!weather || !!error
  const [bootHadReading] = useState(() => !!weather)
  const [bootTimedOut, setBootTimedOut] = useState(false)
  const [bootGone, setBootGone] = useState(() => !document.getElementById('boot'))
  useEffect(() => {
    const t = setTimeout(() => setBootTimedOut(true), BOOT_MAX_MS)
    return () => clearTimeout(t)
  }, [])
  useEffect(() => {
    if (!bootReady && !bootTimedOut) return
    const root = document.documentElement
    const boot = document.getElementById('boot')
    if (!boot) { delete root.dataset.boot; liftNativeBoot(); return }
    if (boot.classList.contains('boot--out')) return
    const ric = window.requestIdleCallback
    let t, idle
    const lift = () => {
      boot.classList.add('boot--out')
      root.dataset.boot = 'lifting'
      // The forecast's icon pops in as the launch screen fades.
      popHeroIcon()
      liftNativeBoot()
      setTimeout(() => {
        boot.remove()
        delete root.dataset.boot
        root.removeAttribute('data-boot-sky')
        root.style.removeProperty('--boot-sky')
        setBootGone(true)
      }, Math.max(BOOT_FADE_MS, BOOT_DONE_MS))
    }
    // In the APK the native screen does the fade and has been up since before the page
    // started, so there's no flash to hold off and no layer to prep: go once the
    // page has painted.
    if (root.hasAttribute('data-native-boot')) {
      let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(lift) })
      return () => cancelAnimationFrame(frame)
    }
    t = setTimeout(() => {
      boot.classList.add('boot--prep')
      t = setTimeout(() => {
        if (ric) idle = ric(lift, { timeout: 300 })
        else t = setTimeout(lift, 50)
      }, BOOT_PREP_MS)
    }, bootHadReading ? 0 : Math.max(0, BOOT_MIN_MS - performance.now()))
    return () => {
      clearTimeout(t)
      if (idle) window.cancelIdleCallback?.(idle)
    }
  }, [bootReady, bootTimedOut, bootHadReading])

  const firstPickRef = useRef(true)
  useEffect(() => { if (weather) firstPickRef.current = false }, [weather])
  const landFirstPick = () => {
    if (!firstPickRef.current || weather) return
    firstPickRef.current = false
    if (webTab !== 'today') setWebTab('today', { replace: true })
  }

  useEffect(() => {
    if (splashPhase !== 'exit') return
    const t = setTimeout(() => setSplashPhase('done'), 700)
    return () => clearTimeout(t)
  }, [splashPhase])

  useEffect(() => {
    if (splashPhase !== 'enter') return
    const drop = setTimeout(reset, SPLASH_ENTER_DROP_MS)
    const settle = setTimeout(() => setSplashPhase('visible'), SPLASH_ENTER_MS)
    return () => { clearTimeout(drop); clearTimeout(settle) }
  }, [splashPhase, reset])

  const splashLock = splashPhase !== 'done' && !webSplash
  useEffect(() => {
    if (!splashLock) return
    const root = document.documentElement
    root.classList.add('splash-lock')
    return () => root.classList.remove('splash-lock')
  }, [splashLock])

  useEffect(() => {
    // Nor on the Locations or Settings page, where a key press is meant for the page.
    if (!isDesktop || weather || loading || searchOpen || webSplash || navPageUp) return
    const handler = (e) => {
      if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return
      setSearchInitialQuery(e.key)
      history.pushState({ overlay: 'search' }, '')
      setSearchOpen(true)
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [isDesktop, weather, loading, searchOpen, webSplash, navPageUp])

  const changeUnitGroup = (group, value) => {
    setUnits(prev => ({ ...prev, [group]: value }))
    saveUnit(group, value)
  }

  const [hiddenBlocks, setHiddenBlocks] = useState(() => {
    const saved = loadJSON(HIDDEN_BLOCKS_KEY)
    return Array.isArray(saved) ? saved : []
  })
  const isBlockShown = (id) => (!REMOVABLE_BLOCKS.includes(id) ? true
    : id === 'today' ? showToday
    : !hiddenBlocks.includes(id))
  const setBlockShown = (id, shown) => {
    if (id === 'today') { changeShowToday(shown); return }
    setHiddenBlocks(prev => {
      const next = shown ? prev.filter(b => b !== id) : [...prev.filter(b => b !== id), id]
      localStorage.setItem(HIDDEN_BLOCKS_KEY, JSON.stringify(next))
      return next
    })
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

  const changePlatformTheme = (mode) => {
    if (mode === 'web' && IS_PHONE) return
    if (mode !== 'web' && IS_DESKTOP) return
    if (mode === platformTheme) return
    const apply = () => {
      setPlatformTheme(mode)
      localStorage.setItem(PLATFORM_THEME_KEY, mode)
      if (mode === 'web' && showSettings) {
        clearTimeout(settingsOpenTimer.current)
        settingsOpenTimer.current = null
        setSettingsOpening(false)
        setSettingsClosing(false)
        setShowSettings(false)
        setSubView(null)
        // The style picker lives under Appearance.
        try { localStorage.setItem('alek-weather-web-settings-section', 'appearance') } catch { /* storage unavailable */ }
        setWebPage('settings')
        if (splashPhase !== 'done') setSplashPhase('done')
        window.scrollTo({ top: 0, behavior: 'auto' })
        history.go(-(1 + subViewDepth(subView)))
      }
    }
    const ready = mode === 'web' ? loadWebShell() : Promise.resolve()
    const switchId = ++styleSwitchRef.current
    const current = () => switchId === styleSwitchRef.current

    // Reduced motion: no cover, just the switch.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (mode !== 'web' || loadedWebShell()) apply()
      else ready.then(() => { if (current()) apply() }, () => { /* stays on this style */ })
      return
    }

    styleCoverTimers.current.forEach(clearTimeout)
    setStyleCover({ to: mode, leaving: false })
    const root = document.documentElement
    const timers = []
    styleCoverTimers.current = timers
    const lift = () => {
      delete root.dataset.styleCover
      setStyleCover(c => c && { ...c, leaving: true })
      timers.push(setTimeout(() => setStyleCover(null), STYLE_COVER_OUT_MS))
    }
    timers.push(setTimeout(() => {
      ready.then(() => {
        if (!current()) return
        root.dataset.styleCover = mode
        apply()
        // A beat after the switch, so the new style has painted before it shows.
        timers.push(setTimeout(lift, STYLE_COVER_HOLD_MS))
      }, () => {
        if (current()) lift()
      })
    }, STYLE_COVER_IN_MS))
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

  const settingsReopen = useRef(false)
  const searchReopen = useRef(false)

  const openSettings = () => {
    if (settingsClosing) { settingsReopen.current = true; return }
    if (showSettings) return
    setSubView(null)
    history.pushState({ overlay: 'settings' }, '')
    setShowSettings(true)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    clearTimeout(settingsOpenTimer.current)
    setSettingsOpening(true)
    settingsOpenTimer.current = setTimeout(() => {
      settingsOpenTimer.current = null
      setSettingsOpening(false)
    }, SETTINGS_OPEN_MS)
  }

  const doCloseSettings = () => {
    setSettingsClosing(true)
    setTimeout(() => { setShowSettings(false); setSettingsClosing(false); setSubView(null) }, SETTINGS_CLOSE_MS)
  }
  useEffect(() => {
    if (showSettings || !settingsReopen.current) return
    settingsReopen.current = false
    openSettings()
  }, [showSettings]) // eslint-disable-line react-hooks/exhaustive-deps

  const closeSettings = () => history.back()

  const dismissSettings = () => history.go(-(1 + subViewDepth(subView)))

  // Each sub-page's history entry names it, so Back from a nested one (Enhanced
  // accuracy, opened from Radar) lands on the page it came from.
  const openSubView = (view) => {
    history.pushState({ overlay: 'subview', view }, '')
    setSubView(view)
  }

  const closeSubView = () => history.back()

  const openExplore = () => {
    if (!exploreOpen) history.pushState({ overlay: 'explore' }, '')
    setExploreOpen(true)
  }
  const closeExplore = () => history.back()
  const exploreGo = (place) => {
    exploreGoTo.current = place
    history.go(-(1 + (showSettings ? 1 + subViewDepth(subView) : 0)))
  }

  const openHelp = (article = null) => {
    if (!help) history.pushState({ overlay: 'help' }, '')
    setHelp({ article })
  }
  const closeHelp = () => history.back()

  const openStormCenter = () => {
    if (!stormOpen) history.pushState({ overlay: 'storm' }, '')
    setStormOpen(true)
  }
  const closeStormCenter = () => history.back()
  const stormNavigate = (id) => {
    stormGoTo.current = id
    history.back()
  }

  const openSearch = () => {
    history.pushState({ overlay: 'search' }, '')
    setSearchOpen(true)
  }

  const sweepThenOpenSearch = () => {
    if (searchClosing) { searchReopen.current = true; return }
    if (searchOpen) return
    openSearch()
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    clearTimeout(searchOpenTimer.current)
    setSearchSweeping(true)
    searchOpenTimer.current = setTimeout(() => {
      searchOpenTimer.current = null
      setSearchSweeping(false)
    }, SEARCH_OPEN_MS)
  }

  const doCloseSearch = () => {
    setSearchClosing(true)
    setSearchInitialQuery('')
    setTimeout(() => {
      setSearchOpen(false)
      setSearchClosing(false)
      setSearchResults([])
    }, SEARCH_CLOSE_MS)
  }
  useEffect(() => {
    if (searchOpen || !searchReopen.current) return
    searchReopen.current = false
    sweepThenOpenSearch()
  }, [searchOpen]) // eslint-disable-line react-hooks/exhaustive-deps

  const closeSearch = () => history.back()

  useLayoutEffect(() => {
    if (!searchOpen) return
    const release = [searchBackdropRef.current, searchOverlayRef.current].map(armPageTransition)
    return () => release.forEach((undo) => undo())
  }, [searchOpen])
  useLayoutEffect(() => {
    if (showSettings) return armPageTransition(settingsSkyRef.current)
  }, [showSettings])

  const startSearchHold = () => {
    if (headerOnSplash) return
    searchLongPressed.current = false
    setSearchHolding(true)
    searchHoldTimer.current = setTimeout(() => {
      searchLongPressed.current = true
      setSearchHolding(false)
      haptic('heavy')
      locateMe()
    }, LONG_PRESS_MS)
  }

  const endSearchHold = () => {
    clearTimeout(searchHoldTimer.current)
    setSearchHolding(false)
  }

  const handleSearchButton = () => {
    // Swallow the click that trails a completed hold so it doesn't also open search.
    if (searchLongPressed.current) { searchLongPressed.current = false; return }
    if (headerOnSplash) {
      // On the web, the places you've been are already listed on Home.
      if (!webLayout) openSaved()
      return
    }
    sweepThenOpenSearch()
  }

  useEffect(() => () => clearTimeout(searchHoldTimer.current), [])

  useEffect(() => {
    if (!bootGone) return
    const ric = window.requestIdleCallback
    // Everything split out of the startup code, so nothing waits when it's first opened.
    const preload = () => { preloadSettings(); preloadParts() }
    if (ric) {
      const id = ric(preload, { timeout: 3000 })
      return () => window.cancelIdleCallback?.(id)
    }
    const t = setTimeout(preload, 1500)
    return () => clearTimeout(t)
  }, [bootGone])

  useEffect(() => installTactilePress(), [])

  useEffect(() => {
    let pressed = null
    let downAt = 0
    let releaseTimer = 0
    const release = () => {
      const el = pressed
      if (!el) return
      pressed = null
      const wait = Math.max(0, PRESS_DIP_MIN_MS - (performance.now() - downAt))
      releaseTimer = setTimeout(() => el.removeAttribute('data-pressed'), wait)
    }
    const onDown = (e) => {
      const el = e.target.closest?.(PRESS_DIP_SELECTOR)
      if (!el) return
      clearTimeout(releaseTimer)
      if (pressed && pressed !== el) pressed.removeAttribute('data-pressed')
      pressed = el
      downAt = performance.now()
      el.setAttribute('data-pressed', '')
    }
    document.addEventListener('pointerdown', onDown, { passive: true })
    document.addEventListener('pointerup', release, { passive: true })
    document.addEventListener('pointercancel', release, { passive: true })
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('pointerup', release)
      document.removeEventListener('pointercancel', release)
      clearTimeout(releaseTimer)
    }
  }, [])

  const openSaved = () => {
    history.pushState({ overlay: 'saved' }, '')
    setSavedOpen(true)
  }

  const doCloseSaved = () => {
    setSavedClosing(true)
    setTimeout(() => { setSavedOpen(false); setSavedClosing(false) }, SETTINGS_CLOSE_MS)
  }

  const closeSaved = () => history.back()

  const openSplashSaved = () => {
    history.pushState({ overlay: 'splash-saved' }, '')
    setSplashSaved(true)
  }
  const closeSplashSaved = () => history.back()

  // Close search overlay on Escape key
  useEffect(() => {
    if (!searchOpen) return
    const handler = (e) => { if (e.key === 'Escape') closeSearch() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [searchOpen])

  useEffect(() => {
    if (!showSettings || !webLayout) return
    const handler = (e) => { if (e.key === 'Escape') closeSettings() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [showSettings, webLayout])

  // Hardware back button / Android back gesture
  useEffect(() => {
    const handler = () => {
      if (settingsOpenTimer.current) {
        clearTimeout(settingsOpenTimer.current)
        settingsOpenTimer.current = null
        setSettingsOpening(false)
      }
      if (searchOpenTimer.current) {
        clearTimeout(searchOpenTimer.current)
        searchOpenTimer.current = null
        setSearchSweeping(false)
      }
      if (help) { setHelp(null); return }
      if (stormOpen) {
        if (history.state?.overlay === 'storm') return
        setStormOpen(false)
        const id = stormGoTo.current
        stormGoTo.current = null
        if (id) {
          requestAnimationFrame(() => {
            document.querySelector(`.sortable-block[data-block="${id}"]`)
              ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          })
        }
        return
      }
      if (exploreOpen) {
        if (history.state?.overlay === 'explore') return
        setExploreOpen(false)
        const place = exploreGoTo.current
        exploreGoTo.current = null
        if (place) {
          if (showSettings) doCloseSettings()
          // closeNavPage, which is declared further down.
          if (webPage != null) { setWebPage(null); setSubView(null) }
          landFirstPick()
          if (webLayout) setWebTab('today', { replace: true })
          addRecent(place)
          selectCity(place)
        }
        return
      }
      if (subView && history.state?.overlay === 'settings') setSubView(null)
      else if (subView && history.state?.overlay === 'subview') setSubView(history.state.view ?? null)
      else if (showSettings) doCloseSettings()
      else if (searchOpen) doCloseSearch()
      else if (savedOpen) doCloseSaved()
      else if (splashSaved) setSplashSaved(false)
    }
    window.addEventListener('popstate', handler)
    return () => window.removeEventListener('popstate', handler)
  }, [help, stormOpen, exploreOpen, subView, showSettings, searchOpen, savedOpen, splashSaved, webPage]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (webLayout && stormOpen) history.back()
  }, [webLayout]) // eslint-disable-line react-hooks/exhaustive-deps

  // Escape backs out of the splash's saved view, as it does out of every page.
  useEffect(() => {
    if (!splashSaved || showSettings || searchOpen || help) return
    const onKey = (e) => { if (e.key === 'Escape') history.back() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [splashSaved, showSettings, searchOpen, help])

  useEffect(() => {
    if (!exploreOpen || help) return
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); history.back() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [exploreOpen, help])

  // Escape closes the Help page.
  useEffect(() => {
    if (!help) return
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); history.back() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [help])

  // A tapped weather notification (see useNotificationOpen): show its place, then the alert
  // it was about, or the forecast it summed up.
  const [notifyTarget, setNotifyTarget] = useState(null)
  useNotificationOpen((target) => {
    // The notification chose the place; a fresh position mustn't move off it.
    stopAutoSwitch()
    if (showSettings) dismissSettings()
    const place = notificationTargetPlace(target, { home, cities })
    // On a cold start the first place is still loading, with no location yet.
    if (place && !samePlace(place, location ?? INITIAL_CITY)) {
      landFirstPick()
      fetchWeather(place)
    }
    setNotifyTarget(target)
  })
  const notifyTargetHere = notifyTarget && weather && !loading && samePlace(location, notifyTarget)
  const alertOpenRequest = notifyTargetHere && notifyTarget.kind === 'alert' ? notifyTarget : null
  const scrolledFor = useRef(0)
  useEffect(() => {
    if (!notifyTargetHere || scrolledFor.current === notifyTarget.at) return
    // Tomorrow's summary opens the Briefing card, which is covering tomorrow by then.
    const block = { rain: 'hourly', tomorrow: isBlockShown('today') ? 'today' : 'daily' }[notifyTarget.kind]
    if (!block) return
    scrolledFor.current = notifyTarget.at
    requestAnimationFrame(() => {
      document.querySelector(`.sortable-block[data-block="${block}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
  }, [notifyTargetHere, notifyTarget]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleSavedPageSelect = (city) => {
    addRecent(city)
    fetchWeather(city)
    closeSaved()
  }

  const handleSavedCitySelect = (city) => {
    addRecent(city)
    fetchWeather(city)
    closeSearch()
  }

  const handleSelectCity = (city) => {
    addRecent(city)
    selectCity(city)
    closeSearch()
  }

  const handleUseLocation = () => {
    locateMe()
    closeSearch()
  }

  const handleSplashSearchSelect = (city) => {
    landFirstPick()
    addRecent(city)
    selectCity(city)
  }

  const handleSplashCitySelect = (city) => {
    landFirstPick()
    addRecent(city)
    const updated = restoreReading(city)
    if (updated == null) { fetchWeather(city); return }
    refreshIfStale(city, updated)
  }

  const placeInHeader = !webLayout && splashPhase !== 'visible' && !!weather && !!location
  const [scrolledDown, setScrolledDown] = useState(false)
  useEffect(() => {
    if (!placeInHeader) return
    const onScroll = () => setScrolledDown(window.scrollY > 8)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [placeInHeader])
  const heroTempRef = useRef(null)
  const [heroUp, setHeroUp] = useState(false)
  const setHeroTemp = useCallback((el) => {
    heroTempRef.current = el
    setHeroUp(!!el)
  }, [])
  const nowRef = useRef(null)
  const nowSpaceRef = useRef(null)
  const flyRef = useRef(null)
  const flyIconRef = useRef(null)
  const flyTempRef = useRef(null)
  const flyUnitRef = useRef(null)
  useEffect(() => {
    const pill = nowRef.current
    const space = nowSpaceRef.current
    const fly = flyRef.current
    const flyIcon = flyIconRef.current
    const flyTemp = flyTempRef.current
    const flyUnit = flyUnitRef.current
    const heroTemp = heroTempRef.current
    if (!placeInHeader || !heroUp || !heroTemp || !pill || !fly || !flyIcon || !flyTemp || reordering) return
    const heroIcon = heroTemp.parentElement?.querySelector('.current-icon')
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const range = document.createRange()
    let headerBottom = 0
    let tempRatio = 1
    let unitFrom = 1
    let raf = 0
    let docked = null
    let lastP = -1

    const spaceUnit = space?.querySelector('.header-now-unit')
    const heroUnit = heroTemp.querySelector('.current-temp-unit')
    // The flying reading wears the hero's own look (ink, glow, spacing, where the unit
    // sits), so the hand-off between the two is invisible. Spacing and offsets go over
    // in em, so they shrink with it on the way up.
    const copyLook = () => {
      const cs = getComputedStyle(heroTemp)
      const size = parseFloat(cs.fontSize) || 1
      const ls = cs.letterSpacing === 'normal' ? '' : `${parseFloat(cs.letterSpacing) / size}em`
      for (const el of [flyTemp, space]) {
        if (!el) continue
        el.style.fontFamily = cs.fontFamily
        el.style.fontWeight = cs.fontWeight
        el.style.letterSpacing = ls
      }
      flyTemp.style.color = cs.color
      // The glow is in px and the flying copy is scaled up to the hero's size: shrink it to match.
      const k = size / (parseFloat(getComputedStyle(flyTemp).fontSize) || size)
      flyTemp.style.textShadow = cs.textShadow === 'none'
        ? ''
        : cs.textShadow.replace(/(-?[\d.]+)px/g, (_, n) => `${n / k}px`)
      if (heroUnit) {
        const us = getComputedStyle(heroUnit)
        const uSize = parseFloat(us.fontSize) || 1
        for (const el of [flyUnit, spaceUnit]) {
          if (!el) continue
          el.style.top = `${(parseFloat(us.top) || 0) / uSize}em`
          el.style.marginLeft = `${(parseFloat(us.marginLeft) || 0) / uSize}em`
        }
      }
    }

    const measure = () => {
      headerBottom = headerRef.current?.getBoundingClientRect().bottom ?? 0
      copyLook()
      const cs = getComputedStyle(heroTemp)
      tempRatio = parseFloat(cs.fontSize) / (parseFloat(getComputedStyle(flyTemp).fontSize) || 1)
      if (heroUnit && flyUnit) {
        const heroShare = parseFloat(getComputedStyle(heroUnit).fontSize) / parseFloat(cs.fontSize)
        const pillShare = parseFloat(getComputedStyle(flyUnit).fontSize) / parseFloat(getComputedStyle(flyTemp).fontSize)
        unitFrom = heroShare / (pillShare || 1)
      }
    }

    const apply = () => {
      raf = 0
      // Every read comes before any write, so a frame never forces a second layout.
      const r = heroTemp.getBoundingClientRect()
      const p = r.height === 0
        ? 0
        : Math.min(1, Math.max(0, (headerBottom + DOCK_LEAD_PX - r.top) / (DOCK_LEAD_PX + r.height / 2)))
      if (p === lastP) return
      // Taking off: the hero's ink may have changed with a new reading since the last flight.
      if (lastP <= 0 && p > 0) copyLook()
      lastP = p
      const flying = !reduce && p > 0 && p < 1
      const e = p * p * (3 - 2 * p)
      let tempT = '', unitT = '', iconT = ''
      if (flying) {
        const box = fly.getBoundingClientRect()
        range.selectNodeContents(heroTemp)
        const ht = range.getBoundingClientRect()
        const tx = box.left + flyTemp.offsetLeft
        const ty = box.top + flyTemp.offsetTop + flyTemp.offsetHeight / 2
        const ts = tempRatio + (1 - tempRatio) * e
        unitT = `scale(${unitFrom + (1 - unitFrom) * e})`
        tempT = `translate(${(ht.left - tx) * (1 - e)}px, ${(ht.top + ht.height / 2 - ty) * (1 - e)}px) scale(${ts})`

        // The icon: centre onto centre, the glyph's own size onto the pill's.
        const glyph = heroIcon?.firstElementChild
        if (glyph) {
          const hi = glyph.getBoundingClientRect()
          const ix = box.left + flyIcon.offsetLeft + flyIcon.offsetWidth / 2
          const iy = box.top + flyIcon.offsetTop + flyIcon.offsetHeight / 2
          const k = hi.height / (flyIcon.offsetHeight || 1)
          const is = k + (1 - k) * e
          iconT = `translate(${(hi.left + hi.width / 2 - ix) * (1 - e)}px, ${(hi.top + hi.height / 2 - iy) * (1 - e)}px) scale(${is})`
        }
      }

      // A clean swap, not a cross-fade: two copies half-visible at once show every
      // pixel the flying one trails the scroll by, and a 60 Hz frame trails twice as far.
      // Reduced motion keeps the soft fade: there the copy waits in the pill, clear of the hero.
      const lift = reduce ? Math.min(1, p / 0.08) : p > 0 ? 1 : 0
      heroTemp.style.opacity = String(1 - lift)
      if (heroIcon) heroIcon.style.opacity = String(1 - lift)
      fly.style.opacity = String(lift)
      // The glass arrives around the reading as it lands.
      const glass = Math.min(1, Math.max(0, (p - 0.55) / 0.4))
      pill.style.opacity = String(glass)
      flyTemp.style.transform = tempT
      flyIcon.style.transform = iconT
      if (flyUnit) flyUnit.style.transform = unitT
      if (!reduce) pill.style.scale = flying ? String(0.9 + 0.1 * glass) : p === 1 ? '' : '0.9'

      const nowIn = p > 0.6
      if (nowIn !== docked) {
        docked = nowIn
        pill.classList.toggle('header-now--docked', nowIn)
        pill.tabIndex = nowIn ? 0 : -1
        if (nowIn) pill.removeAttribute('aria-hidden')
        else pill.setAttribute('aria-hidden', 'true')
      }
    }
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(apply) }
    const onResize = () => {
      measure()
      lastP = -1
      onScroll()
    }
    measure()
    apply()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
      heroTemp.style.opacity = ''
      if (heroIcon) heroIcon.style.opacity = ''
      fly.style.opacity = ''
      flyTemp.style.transform = ''
      flyIcon.style.transform = ''
      if (flyUnit) flyUnit.style.transform = ''
      pill.style.opacity = ''
      pill.style.scale = ''
      pill.classList.remove('header-now--docked')
      pill.tabIndex = -1
      pill.setAttribute('aria-hidden', 'true')
    }
  }, [placeInHeader, heroUp, reordering])

  const placeLine = location
    ? [location.name, location.admin1 && location.admin1 !== location.name ? location.admin1 : null].filter(Boolean).join(', ')
    : ''
  const placeDate = weather
    ? new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', ...(weather.timezone ? { timeZone: weather.timezone } : {}) })
    : ''

  // Also the way out of a failed fetch, which has no forecast to drop.
  const handleLogoClick = () => {
    if ((!weather && !error) || splashPhase !== 'done') return
    if (!webLayout && weather) { setSplashPhase('enter'); return }
    reset()
    setSplashPhase('visible')
  }

  const openNavPage = (id) => {
    if (!webLayout) return
    setSubView(null)
    setWebPage(id)
    if (splashPhase !== 'done') setSplashPhase('done')
    window.scrollTo({ top: 0, behavior: 'auto' })
  }

  const closeNavPage = () => {
    setWebPage(null)
    setSubView(null)
  }

  const handleNavHome = () => {
    const wasOnPage = navPageUp
    closeNavPage()
    if ((weather || error) && splashPhase === 'done') handleLogoClick()
    else if (wasOnPage && splashPhase === 'done') setSplashPhase('visible')
  }

  const hasActiveAlert = alerts.some(a =>
    a.properties?.severity === 'Extreme' || a.properties?.severity === 'Severe'
  )

  const liveCode = weather ? liveWeatherCode(weather.current, weather.minutely_15, radarClear) : null

  // The browser tab reads "48° Cloudy · College Park · Alek Weather".
  const tabTemp = weather?.current?.temperature_2m
  const tabCond = weather ? getWeatherInfo(liveCode, !weather.current.is_day, weather.current.severe_storm).label : null
  const tabPlace = location?.name
  useEffect(() => {
    document.title = weather && tabPlace && Number.isFinite(tabTemp)
      ? `${toTemp(tabTemp, unit)}° ${tabCond} · ${tabPlace} · Alek Weather`
      : 'Alek Weather'
  }, [weather, tabTemp, tabCond, tabPlace, unit])
  const { state: brandEvent, alerts: stormAlerts } = useStormCenter({ weather, alerts, liveCode, placeKey })
  const [stormPageOpen, setStormPageOpen] = useStormView(brandEvent, placeKey)
  const stormMode = webLayout && !!brandEvent && !!weather && stormPageOpen
  const stormOffer = webLayout && !!brandEvent && !!weather && !stormPageOpen
  const phoneStorm = !webLayout && !!brandEvent && !!weather
  const stormBannerTint = brandEvent ? stormTint(sortAlerts(stormAlerts).find(isStormAlert), brandEvent.kind) : null
  const phoneStormTint = phoneStorm ? stormBannerTint : null
  // The most pressing alert in effect here, for the Alek Weather mark's glow.
  const topAlert = webLayout ? sortAlerts(stormAlerts)[0] ?? null : null

  const openWebSearch = () => {
    if (webSplash) { if (splashSaved) closeSplashSaved() }
    else handleNavHome()
    let tries = 12
    const focus = () => {
      const input = document.querySelector('.splash-bg--web .splash-search input')
      if (input) input.focus()
      else if (--tries > 0) requestAnimationFrame(focus)
    }
    requestAnimationFrame(focus)
  }
  const skyC     = weather ? skyClass(liveCode, weather.current.is_day) : ''
  const skyLevel = SKY_LEVEL[skyC] ?? ''
  const skyToneLight = !!skyC && skyLevel !== 'sky-lvl-dark' && skyLevel !== 'sky-lvl-darkest'
  const levelC   = platformTheme === 'android' || (platformTheme === 'ios' && skyToneLight) ? '' : skyLevel

  const liveLocal   = useLocalConditions(splashPhase !== 'done', recents[0] ?? null)
  const holdSplash = !webLayout && (splashPhase === 'exit' || (splashPhase === 'visible' && (loading || !!weather)))
  const [shownLocal, setShownLocal] = useState(liveLocal)
  if (!holdSplash && shownLocal !== liveLocal) setShownLocal(liveLocal)
  const [shownRecents, setShownRecents] = useState(recents)
  if (!holdSplash && shownRecents !== recents) setShownRecents(recents)
  const localCond     = holdSplash ? shownLocal : liveLocal
  const splashRecents = holdSplash ? shownRecents : recents
  const splashSkyC  = localCond && weatherAnimations ? skyClass(localCond.code, localCond.isDay) : ''
  const splashIcon  = localCond ? getWeatherInfo(localCond.code, !localCond.isDay, localCond.severe) : null

  const splashHere = !webLayout && splashPhase !== 'done' && splashIcon && !splashRecents.length && localCond?.name
    ? locatedPlace()
    : null
  const hasSplashHere = !!splashHere
  const splashExiting = splashPhase === 'exit'
  const splashTextRef = useRef(null)
  const [splashHereTop, setSplashHereTop] = useState(null)
  useLayoutEffect(() => {
    const el = splashTextRef.current
    if (!hasSplashHere || splashExiting || !el) return
    const measure = () => setSplashHereTop(el.getBoundingClientRect().bottom)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    const logo = el.parentElement
    logo?.addEventListener('animationend', measure)
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      logo?.removeEventListener('animationend', measure)
      window.removeEventListener('resize', measure)
    }
  }, [hasSplashHere, splashExiting])

  const splashSkyTone = splashSkyC && splashPhase !== 'done'
    ? (SKY_LEVEL[splashSkyC] === 'sky-lvl-dark' || SKY_LEVEL[splashSkyC] === 'sky-lvl-darkest' ? 'dark' : 'light')
    : ''
  useLayoutEffect(() => {
    const root = document.documentElement
    if (splashSkyTone) root.dataset.splashSky = splashSkyTone
    else delete root.dataset.splashSky
  }, [splashSkyTone])

  const splashOwnsSky = !webLayout && !!splashSkyC && (splashPhase === 'visible' || !weather)
  const stageSky = splashOwnsSky
    ? { c: splashSkyC, code: localCond.code }
    : weather && weatherAnimations ? { c: skyC, code: liveCode } : null

  const barSkyC = webLayout ? (weather && weatherAnimations ? skyC : '') : (stageSky?.c ?? '')
  useEffect(() => {
    const metas = document.querySelectorAll('meta[name="theme-color"]')
    const skyActive = barSkyC && SKY_THEME_COLOR[barSkyC]
    const apply = (dark) => {
      const color = skyActive ? SKY_THEME_COLOR[barSkyC][dark ? 1 : 0] : (dark ? '#000000' : '#f0f2f5')
      metas.forEach(m => { m.content = color })
      document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
      document.body.style.backgroundColor = skyActive ? SKY_NAV_COLOR[barSkyC][dark ? 1 : 0] : ''
    }
    if (darkMode === 'on')  { apply(true);  return }
    if (darkMode === 'off') { apply(false); return }
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    apply(mq.matches)
    const handler = (e) => apply(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [darkMode, barSkyC])

  const skyBgRef = useRef(null)
  const hasWeather = !!weather
  const skyLat = location?.latitude
  const skyLon = location?.longitude
  useEffect(() => {
    if (!hasWeather || splashOwnsSky) return
    const save = () => {
      const bg = skyBgRef.current ? getComputedStyle(skyBgRef.current).backgroundImage : ''
      const sky = bg.includes('gradient(') ? bg : null
      try {
        if (sky && skyLat != null) {
          const at = [Math.round(skyLat * 100) / 100, Math.round(skyLon * 100) / 100]
          localStorage.setItem(BOOT_SKY_KEY, JSON.stringify({ bg: sky, at }))
        } else localStorage.removeItem(BOOT_SKY_KEY)
      } catch { /* not kept: the next boot screen is plain */ }
      rememberBootLook()
      if (!document.getElementById('boot')) return
      const root = document.documentElement
      if (sky) {
        root.style.setProperty('--boot-sky', sky)
        root.setAttribute('data-boot-sky', '')
      } else root.removeAttribute('data-boot-sky')
    }
    save()
    // On the System theme the sky's dark version follows the OS setting.
    if (darkMode !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', save)
    return () => mq.removeEventListener('change', save)
  }, [darkMode, skyC, hasWeather, weatherAnimations, skyLat, skyLon, splashOwnsSky])

  const briefingShown = isBlockShown('today')
  const briefingOnTomorrow = !!weather && briefingDay({ daily: weather.daily, ...placeNow(weather.timezone) }) === 'tomorrow'
  const blockComponents = weather && !loading ? {
    today:   <BriefingCard hourly={weather.hourly} daily={weather.daily} current={weather.current} yesterday={weather.yesterday} timezone={weather.timezone} unit={unit} units={units} airQuality={airQuality} colorCode={colorCoding.glance} />,
    // With the Briefing card up, what to wear (and, in the evening, tomorrow) is said there.
    overview: <WeatherOverview hourly={weather.hourly} daily={weather.daily} current={weather.current} minutely={weather.minutely_15} radarClear={radarClear} timezone={weather.timezone} hasActiveAlert={hasActiveAlert} unit={unit} units={units} airQuality={airQuality} colorCode={colorCoding.overview} showClothing={!briefingShown} skipTomorrow={briefingShown && briefingOnTomorrow} />,
    hourly:  <HourlyForecast hourly={weather.hourly} daily={weather.daily} timezone={weather.timezone} unit={unit} units={units} colorCoding={colorCoding.hourly} glow={colorCoding.glow} frost={colorCoding.frost} current={weather.current} minutely={weather.minutely_15} radarClear={radarClear} />,
    daily:   <DailyForecast daily={weather.daily} hourly={weather.hourly} timezone={weather.timezone} unit={unit} units={units} colorCoding={colorCoding.daily} glow={colorCoding.glow} frost={colorCoding.frost} current={weather.current} minutely={weather.minutely_15} radarClear={radarClear} yesterday={weather.yesterday} airQuality={airQuality} />,
    details: <WeatherDetails latitude={weather.latitude} longitude={weather.longitude} current={weather.current} daily={weather.daily} hourly={weather.hourly} timezone={weather.timezone} unit={unit} units={units} airQuality={airQuality} colorCoding={colorCoding.details} order={shownTiles} />,
    radar:   <WeatherRadar location={location} timezone={weather.timezone} mode={radarMode} source={radarSource} sky={weatherAnimations ? skyC : ''} rainFx={weatherAnimations && webLayout} snow={isSnowing(weather.current)} />,
    nowcast: <PrecipNowcast minutely={weather.minutely_15} currentTime={weather.current.time} mode={nowcastMode} current={weather.current} radarClear={radarClear} radarTrend={radarTrend} />,
    totals:  <PrecipTotals hourly={weather.hourly} timezone={weather.timezone} units={units} liveCode={liveCode} current={weather.current} minutely={weather.minutely_15} radarClear={radarClear} />,
  } : null
  const stackable = blockOrder.filter(id => id !== 'aqi'
    && !(isDesktop && (id === 'nowcast' || id === 'overview' || id === 'today')))
  const stackBlocks = stackable.filter(isBlockShown)
  const removedBlocks = stackable.filter(id => !isBlockShown(id))

  const forecastFailed = !!error && !loading && !weather
  const headerTabs = webLayout && splashPhase === 'done' && (!!weather || navPageUp || forecastFailed)

  const navCity = home ?? recents[0] ?? cities[0] ?? (localCond?.name ? locatedPlace() : null)
  const showNav = headerTabs || webSplash
  const titleIsButton = splashPhase === 'done' && !!weather && !showNav && !placeInHeader

  // Home is the radar map too (but not while the Storm Center stands in for it).
  const radarPageUp = webLayout && !!weather && !navPageUp && webTab === 'today' && !stormMode && (headerTabs || splashPhase === 'exit')
  const tabsDisabled = !weather && !navCity && !forecastFailed
  // While a storm is on, the Storm Center gets its own tab to the right of Home.
  const stormTabKind = webLayout && brandEvent && weather ? brandEvent.kind : null
  const stormTabLabel = stormTabKind ? brandEvent.label : null
  const navTabs = useMemo(() => {
    const tabs = stormTabKind
      ? [...WEB_TABS, { id: STORM_TAB, label: 'Storm Center', title: stormTabLabel, className: `web-tab--event web-tab--${stormTabKind}` }]
      : WEB_TABS
    return tabsDisabled ? tabs.map((t) => ({ ...t, disabled: true })) : tabs
  }, [tabsDisabled, stormTabKind, stormTabLabel])
  const navActive = navPageUp ? webPage
    : webSplash && splashPhase === 'visible' && !loading && !splashHold ? 'home'
    : stormMode ? STORM_TAB : webTab
  const handleNavTab = (id) => {
    const fromPage = navPageUp
    closeNavPage()
    firstPickRef.current = false
    // The Storm Center tab is Home's other view, not a tab of its own in the address.
    if (id === STORM_TAB) {
      if (!stormMode) setStormPageOpen(true)
      if (webTab !== 'today') setWebTab('today')
      return
    }
    if (stormMode) setStormPageOpen(false)
    setWebTab(id)
    if (!weather && !loading && navCity && ((webSplash && splashPhase === 'visible') || fromPage)) {
      handleSplashCitySelect(navCity)
    } else if (!weather && !loading && error && !fromPage) {
      // On a failed fetch, a tab is another go at the place that failed.
      retry()
    }
  }
  const navPages = [
    { id: 'settings', label: 'Settings', onSelect: () => openNavPage('settings') },
  ]

  // Back and Forward. An entry further back may name a place since left (a search's entry
  // is made before the pick), so the address is put back on the place on show. In the Web
  // style, an entry that isn't an overlay's is a tab: Back steps to it.
  const onHistoryStep = useEffectEvent(() => {
    if (location) writeUrl({ place: location })
    if (!webLayout || history.state?.overlay) return
    const id = tabFromUrl() ?? 'today'
    if (id === webTab) return
    closeNavPage()
    storeWebTab(id)
  })
  useEffect(() => {
    window.addEventListener('popstate', onHistoryStep)
    return () => window.removeEventListener('popstate', onHistoryStep)
  }, [])

  // 1 to 4 pick a tab and R refreshes, with a forecast up and nothing open over it.
  const shortcutsOn = webLayout && headerTabs && !!weather
  const onShortcut = useEffectEvent((e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
    const el = e.target
    if (el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
    if (searchOpen || help || exploreOpen || stormOpen || document.querySelector('[aria-modal="true"]')) return
    const n = /^[1-9]$/.test(e.key) ? Number(e.key) : 0
    if (n) {
      const t = navTabs[n - 1]
      if (!t || t.disabled) return
      e.preventDefault()
      handleNavTab(t.id)
    } else if (e.key.toLowerCase() === 'r' && !loading && !navPageUp) {
      e.preventDefault()
      refreshInPlace()
    }
  })
  useEffect(() => {
    if (!shortcutsOn) return
    document.addEventListener('keydown', onShortcut)
    return () => document.removeEventListener('keydown', onShortcut)
  }, [shortcutsOn])
  const navOwnsCorners = webLayout && showNav

  useEffect(() => {
    if (!webLayout) return
    const root = document.documentElement
    const ro = new ResizeObserver(() => {
      const gutter = Math.max(0, Math.round(window.innerWidth - root.getBoundingClientRect().width))
      if (gutter > 0) root.style.setProperty('--scrollbar-w', `${gutter}px`)
    })
    ro.observe(root)
    return () => {
      ro.disconnect()
      root.style.removeProperty('--scrollbar-w')
    }
  }, [webLayout])

  useEffect(() => {
    const el = headerRef.current
    if (!el || !headerTabs) return
    const ro = new ResizeObserver(([entry]) => {
      const h = entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height
      el.parentElement?.style.setProperty('--web-header-h', `${Math.ceil(h)}px`)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [headerTabs])

  const settingsProps = {
    onHelpOpen: () => openHelp(),
    onExploreOpen: openExplore,
    darkMode,
    onDarkModeChange: changeDarkMode,
    platformTheme,
    onPlatformThemeChange: changePlatformTheme,
    materialColor,
    onMaterialColorChange: changeMaterialColor,
    cardTransparency,
    onCardTransparencyChange: changeCardTransparency,
    cardLayout,
    onCardLayoutChange: changeCardLayout,
    unit,
    onUnitChange: changeUnit,
    units,
    onUnitGroupChange: changeUnitGroup,
    nowcastMode,
    onNowcastModeChange: changeNowcastMode,
    colorCoding,
    onColorCodingToggle: toggleColorCoding,
    onColorCodingAll: setAllColorCoding,
    weatherAnimations,
    onWeatherAnimationsChange: changeWeatherAnimations,
    iconMotion,
    onIconMotionChange: changeIconMotion,
    radarSweep,
    onRadarSweepChange: changeRadarSweep,
    iconSet,
    onIconSetChange: setIconSet,
    gyroscope,
    onGyroscopeChange: changeGyroscope,
    haptics,
    onHapticsChange: changeHaptics,
    radarEnhanced,
    onRadarEnhancedChange: changeRadarEnhanced,
    radarSensitivity,
    onRadarSensitivityChange: changeRadarSensitivity,
    radarReading: radarReading(weather, radarEnhanced, radarSensitivity),
    radarPlace: location?.name ?? null,
    radarMode,
    onRadarModeChange: changeRadarMode,
    radarSource,
    onRadarSourceChange: changeRadarSource,
    radarOutsideUs: !!location && !inMrmsDomain(location.latitude, location.longitude),
    onRadarHelpOpen: () => openHelp('outside-us'),
    installPrompt,
    onInstall: handleInstall,
    notifyEnabled,
    notifyTypes,
    notifyPermission,
    onNotifyEnabledChange: toggleNotifyEnabled,
    onNotifyTypeToggle: toggleType,
    notifySummaryAt,
    onNotifySummaryAtChange: setNotifySummaryAt,
    openTo: canOpenToNearest() ? openTo : null,
    onOpenToChange: changeOpenTo,
    detailTileOrder: tileOrder,
    onDetailTileOrderChange: changeTileOrder,
    detailTilesHidden: hiddenTiles,
    onDetailTilesHiddenChange: changeHiddenTiles,
  }

  const weatherPanel = weather && !loading && !navPageUp && (webLayout ? web && (
    <web.WebLayout
      tab={webTab}
      onNavigate={setWebTab}
      weather={weather}
      location={location}
      airQuality={airQuality}
      alerts={alerts}
      unit={unit}
      units={units}
      radarClear={radarClear}
      radarTrend={radarTrend}
      lastUpdated={lastUpdated}
      loading={refreshing}
      refreshFailed={refreshFailed}
      colorCoding={colorCoding}
      weatherAnimations={weatherAnimations}
      nowcastMode={nowcastMode}
      radarMode={radarMode}
      radarSource={radarSource}
      hasActiveAlert={hasActiveAlert}
      places={cities}
      home={home}
      onPlaceSelect={(city) => { addRecent(city); fetchWeather(city) }}
      saved={isSaved(location)}
      onSave={saveCurrent}
      onRemove={removeCurrent}
      isHome={isHome(location)}
      hasHome={!!home}
      onGoHome={goHome}
      onSetHome={setHomeCurrent}
      onUnsetHome={unsetHome}
      onRefresh={refreshInPlace}
      stormKind={stormMode ? brandEvent.kind : null}
      stormLabel={stormMode ? brandEvent.label : null}
      stormPhase={stormMode ? brandEvent.mode : null}
      stormScore={stormMode ? brandEvent.score : null}
      onStormClose={() => setStormPageOpen(false)}
      stormOfferKind={stormOffer ? brandEvent.kind : null}
      stormOfferLabel={stormOffer ? brandEvent.label : null}
      stormOfferPhase={stormOffer ? brandEvent.mode : null}
      stormOfferTint={stormOffer ? stormBannerTint : null}
      onStormOpen={() => setStormPageOpen(true)}
      homeReset={homeReset}
    />
  ) : (
    <>
      <div className="weather-left" hidden={reordering}>
        {phoneStorm && (
          <StormCenterBanner
            kind={brandEvent.kind}
            label={brandEvent.label}
            phase={brandEvent.mode}
            tint={phoneStormTint}
            onOpen={openStormCenter}
          />
        )}
        <WeatherAlerts
          alerts={alerts}
          location={location}
          openRequest={alertOpenRequest}
          // Each alert's sheet carries a button into the Storm Center.
          onStormCenter={webLayout ? null : openStormCenter}
        />
        <CurrentWeather
          hideHeader
          tempRef={setHeroTemp}
          current={weather.current}
          minutely={weather.minutely_15}
          radarClear={radarClear}
          location={location}
          timezone={weather.timezone}
          unit={unit}
          saved={isSaved(location)}
          onSave={saveCurrent}
          onRemove={removeCurrent}
          isHome={isHome(location)}
          hasHome={!!home}
          onGoHome={goHome}
          onSetHome={setHomeCurrent}
          onUnsetHome={unsetHome}
          lastUpdated={lastUpdated}
          onRefresh={refreshCurrent}
          loading={loading}
          colorCoding={colorCoding.current}
          glow={colorCoding.glow}
          frost={colorCoding.frost}
        />
        {isDesktop && isBlockShown('today') && blockComponents.today}
        {isDesktop && isBlockShown('nowcast') && blockComponents.nowcast}
        {isDesktop && isBlockShown('overview') && blockComponents.overview}
      </div>
      <div className={`weather-right${reordering ? ' weather-right--reordering' : ''}`}>
        {reordering ? (
          <>
            <ReorderList
              blocks={stackBlocks}
              removable={REMOVABLE_BLOCKS}
              onRemove={(b) => setBlockShown(b, false)}
              onMove={moveBlock}
            />
            {/* Removed cards, each one tap from coming back. */}
            {removedBlocks.length > 0 && (
              <div className="card reorder-removed">
                <div className="section-label">REMOVED CARDS</div>
                {removedBlocks.map(id => {
                  const { label, Icon } = blockMeta(id)
                  return (
                    <button
                      key={id}
                      type="button"
                      className="reorder-removed-row"
                      onClick={() => setBlockShown(id, true)}
                      aria-label={`Add ${label} back`}
                    >
                      <span className="reorder-row-action reorder-row-action--add" aria-hidden="true">
                        <Plus size={16} strokeWidth={3} />
                      </span>
                      <Icon size={19} className="reorder-row-icon" aria-hidden="true" />
                      <span className="reorder-row-label">{label}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </>
        ) : stackBlocks.map(id => (
          <div key={id} className="sortable-block" data-block={id}>{blockComponents[id]}</div>
        ))}
        {/* Under the last card: the way into reorder mode, and out of it. */}
        <button
          type="button"
          className={`card reorder-btn${reordering ? ' reorder-btn--done' : ''}`}
          onPointerDown={reordering ? undefined : preloadReorderList}
          onClick={reordering ? endReorder : () => setReordering(true)}
        >
          {reordering
            ? <><Check size={18} aria-hidden="true" />Done</>
            : <><ArrowUpDown size={18} aria-hidden="true" />Reorder cards</>}
        </button>
        {/* Where this forecast came from, at the foot of the page. */}
        {!reordering && <SourceNote current={weather.current} minutely={weather.minutely_15} radarClear={radarClear} />}
      </div>
    </>
  ))

  return (
    <>
      {webLayout ? (
        <>
          {weather && weatherAnimations && <div ref={skyBgRef} className={`sky-bg ${skyC}`} aria-hidden="true" />}
          {weather && weatherAnimations && <WeatherCanvas code={liveCode} gyro={gyroscope} />}
          {weather && weatherAnimations && <div className="sky-tint" aria-hidden="true" />}
        </>
      ) : (
        <SkyStage
          sky={stageSky}
          gyro={gyroscope}
          hold={loading && splashPhase === 'done'}
          animate={bootGone}
          bgRef={skyBgRef}
        />
      )}
      {/* Weather effects off: a still wash in the sky's colors instead of a flat page. */}
      {weather && !weatherAnimations && <div className="calm-wash" data-sky={skyC} aria-hidden="true" />}
    <div
      className={`app${weatherAnimations && levelC ? ` ${levelC}` : ''}${!weatherAnimations ? ' no-effects' : ''}${weather && weatherAnimations ? ' sky-active' : ''}${weather && weatherAnimations && skyToneLight ? ' sky-tone-light' : ''}${headerTabs ? ' app--web-tabs' : ''}${radarPageUp ? ' app--web-radar' : ''}${webSplash ? ' app--web-splash' : ''}${webSplash && splashPhase === 'exit' ? ' app--web-splash-exit' : ''}${webLayout && splashPhase !== 'visible' ? ' app--revealed' : ''}${!webLayout && splashPhase === 'visible' ? ' app--splash-cover' : ''}${!webLayout && splashPhase === 'exit' ? ' app--splash-exit' : ''}${splashPhase === 'enter' ? ' app--splash-enter' : ''}${!webLayout && (splashPhase === 'exit' || splashPhase === 'enter' || (splashPhase === 'visible' && weather)) ? ' app--splash-handoff' : ''}${headerOnSplash ? ' app--on-splash' : ''}`}
      style={weather && weatherAnimations ? SKY_CARD_VARS[skyC] : undefined}
      data-sky={weather && !weatherAnimations ? skyC : undefined}
    >
      <header ref={headerRef} className={`app-header${!weather && !showNav ? ' app-header--no-city' : ''}${showNav ? ' app-header--tabs' : ''}${placeInHeader ? ' app-header--float' : ''}${placeInHeader && scrolledDown ? ' app-header--scrolled' : ''}`}>
        <button
          className={`header-icon-btn${searchHolding ? ' header-icon-btn--holding' : ''}${searchSweeping ? ' is-searching' : ''}${navOwnsCorners ? ' header-btn--gone' : ''}`}
          style={{ '--long-press-ms': `${LONG_PRESS_MS}ms`, '--glass-sweep-ms': `${SEARCH_OPEN_MS}ms` }}
          onClick={handleSearchButton}
          onPointerDown={startSearchHold}
          onPointerUp={endSearchHold}
          onPointerLeave={endSearchHold}
          onPointerCancel={endSearchHold}
          onContextMenu={(e) => e.preventDefault()}
          aria-label="Search. Hold to use my location"
        >
          <span className="header-search-icons">
            {(() => {
              const LocIcon = webLayout ? Building2 : BuildingsIcon
              const FindIcon = webLayout ? Search : SearchIcon
              return (
                <>
                  <LocIcon size={24} style={{ opacity: headerOnSplash ? 1 : 0, pointerEvents: headerOnSplash ? undefined : 'none' }} />
                  <FindIcon size={24} style={{ opacity: headerOnSplash ? 0 : 1, pointerEvents: headerOnSplash ? 'none' : undefined }} />
                </>
              )
            })()}
          </span>
        </button>
        <div className="app-title-wrapper">
          <span
            className={`app-title${placeInHeader ? ' app-title--behind-place' : ''}${splashPhase === 'visible' || splashPhase === 'enter' ? ' app-title--splash' : ''}${splashPhase === 'exit' ? ' app-title--splash-exit' : ''}${splashPhase === 'done' && weather ? ' app-title--home' : ''}${showNav ? ' app-title--handed-off' : ''}`}
            onClick={handleLogoClick}
            role={titleIsButton ? 'button' : undefined}
            tabIndex={titleIsButton ? 0 : undefined}
            onKeyDown={titleIsButton ? pressOnKey(handleLogoClick) : undefined}
            aria-label={titleIsButton ? 'Go to home' : undefined}
            aria-hidden={showNav || placeInHeader || undefined}
          >Alek Weather</span>
          {placeInHeader && (
            <span className="app-place-slot">
              <span
                className={`app-place${splashPhase === 'exit' ? ' app-place--handoff' : ''}${splashPhase === 'enter' ? ' app-place--leaving' : ''}`}
                onClick={handleLogoClick}
                role="button"
                tabIndex={0}
                onKeyDown={pressOnKey(handleLogoClick)}
                aria-label={`${placeLine}, ${placeDate}. Go to home`}
              >
                <span className="app-place-name">{placeLine}</span>
                <span className="app-place-date">{placeDate}</span>
              </span>
            </span>
          )}
          {placeInHeader && weather && (() => {
            const now = getWeatherInfo(liveCode, !weather.current.is_day, weather.current.severe_storm)
            const t = toTemp(weather.current.temperature_2m, unit)
            return (
              <span className="header-now-wrap">
                <button
                  ref={nowRef}
                  type="button"
                  className="header-now header-now-box"
                  onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                  tabIndex={-1}
                  aria-hidden="true"
                  aria-label={`${t}°${unit}, ${now.label}. Back to top`}
                >
                  <span className="header-now-icon" />
                  <span className="header-now-temp" ref={nowSpaceRef}>{t}<span className="header-now-unit">°{unit}</span></span>
                </button>
                <span className="header-now-fly header-now-box" ref={flyRef} aria-hidden="true">
                  <span className="header-now-icon" ref={flyIconRef}><WeatherIcon id={now.icon} /></span>
                  <span className="header-now-temp" ref={flyTempRef}>{t}<span className="header-now-unit" ref={flyUnitRef}>°{unit}</span></span>
                </span>
              </span>
            )
          })()}
          {showNav && web && (
            <div className="web-tabs-row">
              <web.WebTabs
                tabs={navTabs} active={navActive} onChange={handleNavTab}
                pages={navPages}
                shortcuts={shortcutsOn}
                brand={
                  <span
                    className={`web-brand web-brand--search${navActive === 'home' ? ' web-brand--active web-tab--active' : ''}`}
                    onClick={openWebSearch}
                    role="button"
                    tabIndex={0}
                    aria-current={navActive === 'home' ? 'page' : undefined}
                    onKeyDown={pressOnKey(openWebSearch)}
                    aria-label="Search for a place"
                  >
                    <span className="web-tab-pill web-brand-pill" aria-hidden="true" />
                    <span className="web-brand-logo" aria-hidden="true">
                      <Search size={22} strokeWidth={2.3} className="web-brand-glyph" />
                    </span>
                    <span className="web-brand-name" aria-hidden="true">
                      <span className="web-brand-search-word">Search</span>
                    </span>
                  </span>
                }
              />
              {headerTabs && weather && <web.WebAlertPill alerts={alerts} tab={navPageUp ? webPage : webTab} location={location} />}
            </div>
          )}
        </div>
        {showNav && web && (
          <web.WebBrandMark onClick={radarPageUp ? () => setHomeReset((n) => n + 1) : () => handleNavTab('today')} disabled={tabsDisabled}
            sky={skyC ? skyC.slice(4) : null}
            night={weather ? !weather.current.is_day : null}
            animate={weatherAnimations}
            alertColor={topAlert ? resolveStyle(topAlert.properties).color : null}
            alertName={topAlert?.properties?.event ?? null}
            alertUrgent={!!topAlert && /warning$/i.test((topAlert.properties?.event ?? '').trim())}
          />
        )}
        {headerTabs && weather && location && web && (
          <web.WebPlaceCard
            location={location}
            weather={weather}
            liveCode={liveCode}
            unit={unit}
            places={cities}
            recents={recents}
            home={home}
            onPlaceSelect={(city) => { closeNavPage(); addRecent(city); fetchWeather(city) }}
            lastUpdated={lastUpdated}
            loading={refreshing}
            onRefresh={refreshInPlace}
            refreshFailed={refreshFailed}
            saved={isSaved(location)}
            onSave={saveCurrent}
            onRemove={removeCurrent}
            isHome={isHome(location)}
            onSetHome={setHomeCurrent}
            onUnsetHome={unsetHome}
          />
        )}
        <button
          className={`settings-btn${settingsOpening ? ' is-opening' : ''}${navOwnsCorners ? ' header-btn--gone' : ''}`}
          style={{ '--cog-spin-ms': `${SETTINGS_OPEN_MS}ms` }}
          onPointerDown={preloadSettings}
          // On the web, Settings is a page in the tab bar; the cog opens it there.
          onClick={webLayout ? () => openNavPage('settings') : showSettings ? closeSettings : openSettings}
          aria-label="Settings"
        >
          {/* Gear on the phone styles; the web layout keeps the sliders. */}
          {webLayout ? <SlidersIcon size={22} /> : <GearIcon size={22} className="settings-gear" />}
        </button>
      </header>

      <div className="app-grid">
        <main className="main-content">
          {navPageUp && webPage === 'settings' && (
            <div className="weather-content weather-content--web">
              <div className="web-shell">
                <SettingsPage page {...settingsProps} />
              </div>
            </div>
          )}
          {loading && !navPageUp && (webLayout ? web && <web.WebLoadingScreen tab="radar" /> : <LoadingScreen />)}
          {error && !loading && !navPageUp && (
            error.startsWith('geo:') ? (
              <div className="location-error-card">
                <button className="location-error-close" onClick={clearError} aria-label="Dismiss">
                  <X size={18} />
                </button>
                <MapPinOff size={32} className="location-error-icon" />
                <p className="location-error-msg">{error.slice(4)}</p>
                <button className="location-error-search" onClick={openSearch}>Search for a city instead</button>
              </div>
            ) : (
              <div className="location-error-card">
                <AlertCircle size={32} className="location-error-icon" />
                <p className="location-error-msg">{error.replace(/^quota:/, '')}</p>
                <div className="location-error-actions">
                  <button className="location-error-search" onClick={retry}>Try again</button>
                  <button className="location-error-search" onClick={handleNavHome}>{webLayout ? 'Search' : 'Home'}</button>
                  {error.startsWith('quota:') && (
                    <button className="location-error-search location-error-help" onClick={() => openHelp('request-limits')}>
                      <HelpCircle size={15} aria-hidden="true" />
                      Help
                    </button>
                  )}
                </div>
              </div>
            )
          )}
          {!weather && !loading && !error && !navPageUp && splashPhase === 'done' && (
            <div className="empty-state" onClick={openSearch} role="button" tabIndex={0} onKeyDown={pressOnKey(openSearch)} aria-label="Search for a location">
              <MapPin size={72} className="empty-pin-icon" />
              <p className="empty-text">{isDesktop ? 'Click anywhere or begin typing to search for a city' : 'Tap to find a location'}</p>
            </div>
          )}
          <div className={`weather-content${webLayout ? ' weather-content--web' : ''}`}>
            {weatherPanel}
          </div>
        </main>

      </div>

      {/* Splash screen — big logo centered, animates to header on city select */}
      {splashPhase !== 'done' && (
        <>
          <div className={`splash-bg${webSplash ? ' splash-bg--web' : ''}${splashSkyC ? ' splash-bg--sky' : ''}${!webLayout && splashPhase === 'exit' ? ' splash-bg--exit' : ''}${splashPhase === 'enter' ? ' splash-bg--enter' : ''}`} aria-hidden={webSplash ? undefined : true}>
            {splashSkyC && webLayout && (
              <div className={`splash-sky ${splashSkyC}`} aria-hidden="true">
                <WeatherCanvas code={localCond.code} gyro={gyroscope} />
              </div>
            )}
            {splashIcon ? (
              <span
                className={`splash-logo-img splash-logo-icon${splashPhase === 'exit' ? ' splash-logo-img--exit' : ''}`}
                aria-hidden="true"
              >
                <WeatherIcon id={splashIcon.icon} />
              </span>
            ) : (
              <>
                <img
                  src={`${import.meta.env.BASE_URL}logo-transparent.svg`}
                  alt=""
                  className={`splash-logo-img splash-logo-img-light${splashPhase === 'exit' ? ' splash-logo-img--exit' : ''}`}
                  aria-hidden="true"
                />
                <img
                  src={`${import.meta.env.BASE_URL}logo-dark.svg`}
                  alt=""
                  className={`splash-logo-img splash-logo-img-dark${splashPhase === 'exit' ? ' splash-logo-img--exit' : ''}`}
                  aria-hidden="true"
                />
              </>
            )}
            <div className="splash-clouds" aria-hidden="true">
              <div className="splash-el e1" /><div className="splash-el e2" /><div className="splash-el e3" />
              <div className="splash-el e4" /><div className="splash-el e5" /><div className="splash-el e6" />
            </div>
            <div className={`splash-logo${splashPhase === 'exit' ? ' splash-logo--exit' : ''}`}>
              <span className="splash-logo-text" ref={splashTextRef}>
                {localCond?.headline ?? splashIcon?.label ?? (
                  webSplash && !localConditionsFailed(recents[0] ?? null) ? 'Checking the weather…' : 'Alek Weather'
                )}
              </span>
            </div>
            {webSplash && web && (
              <web.SplashHome
                recents={recents}
                savedCities={cities}
                home={home}
                onRemoveHome={() => setHome(null)}
                unit={unit}
                exiting={splashPhase === 'exit'}
                busy={loading || splashHold}
                active={splashPhase === 'visible' && !showSettings && !savedOpen && !searchOpen && !splashSaved}
                showSaved={splashSaved}
                onCloseSaved={closeSplashSaved}
                onSelect={handleSplashCitySelect}
                onRemoveRecent={removeRecent}
                onRemoveSaved={remove}
                onSearch={searchCity}
                searchResults={searchResults}
                onSelectResult={handleSplashSearchSelect}
                onUseLocation={() => { landFirstPick(); locateMe() }}
                onClearSearch={() => setSearchResults([])}
                isSaved={isSaved}
                isHome={isHome}
                here={splashIcon && !recents.length && localCond?.name ? locatedPlace() : null}
              />
            )}
            <div className="splash-stars" aria-hidden="true">
              {STARS.map((s, i) => (
                <div key={i} className="splash-star" style={{ top: s.top, left: s.left, animationDuration: s.dur, animationDelay: s.delay }} />
              ))}
            </div>
            {webSplash ? (
              !splashSaved && (
                <button
                  className={`splash-saved-btn${splashPhase === 'exit' ? ' splash-wordmark--exit' : ''}`}
                  onClick={openSplashSaved}
                  disabled={splashPhase !== 'visible'}
                >
                  <Bookmark size={15} aria-hidden="true" />
                  Saved locations
                </button>
              )
            ) : splashIcon && (
              <span className={`splash-wordmark${splashPhase === 'exit' ? ' splash-wordmark--exit' : ''}`}>Alek Weather</span>
            )}
            <p className="splash-version">Version {APP_VERSION_LABEL}</p>
          </div>
          {(splashPhase === 'visible' || splashPhase === 'enter') && !webSplash && (
            <div className="splash-overlay" aria-hidden="true" />
          )}
          {splashHere && splashHereTop != null && (
            <button
              className={`splash-place${splashExiting ? ' splash-place--exit' : ''}`}
              style={{ top: splashHereTop }}
              onClick={() => handleSplashCitySelect(splashHere)}
              disabled={splashPhase !== 'visible'}
              aria-label={`Show weather for ${splashHere.name}`}
            >
              <Navigation size={13} aria-hidden="true" />
              {splashHere.name}
            </button>
          )}
          {!webSplash && (
            <SplashCities
              recents={splashRecents}
              savedCities={cities}
              unit={unit}
              exiting={splashPhase === 'exit'}
              entering={splashPhase === 'enter'}
              busy={loading}
              onSelect={handleSplashCitySelect}
              isHome={isHome}
              // The hold menu on each card.
              isSaved={isSaved}
              onSave={save}
              onUnsave={remove}
              onSetHome={setHome}
              onClearHome={() => setHome(null)}
              onRemoveRecent={removeRecent}
              onSearch={cities.length === 0 && !home && (splashPhase === 'visible' || splashPhase === 'enter') ? openSearch : undefined}
            />
          )}
        </>
      )}

      {/* Search overlay — slides down from top */}
      {searchOpen && (
        <>
          <div ref={searchBackdropRef} className={`search-backdrop${searchClosing ? ' closing' : ''}`} onClick={closeSearch} />
          <div ref={searchOverlayRef} className={`search-overlay${searchClosing ? ' closing' : ''}${!webLayout ? ' search-overlay--sheet' : ''}${splashOwnsSky ? ' search-overlay--sky' : ''}`}>
            {!webLayout ? (
              <SearchSheet
                barRef={searchAreaRef}
                initialQuery={searchInitialQuery}
                onBack={closeSearch}
                onSearch={searchCity}
                results={searchResults}
                onClear={() => { setSearchResults([]); setSearchInitialQuery('') }}
                onSelect={handleSelectCity}
                onSelectPlace={handleSavedCitySelect}
                onUseLocation={handleUseLocation}
                recents={recents}
                onRemoveRecent={removeRecent}
                cities={cities}
                onRemoveSaved={remove}
                home={home}
                onRemoveHome={() => setHome(null)}
                isSaved={isSaved}
                isHome={isHome}
                currentLocation={weather ? location : null}
                onSaveCurrent={() => save(location)}
                onUnsaveCurrent={() => remove(location)}
                onSetHomeCurrent={() => setHome(location)}
                onUnsetHomeCurrent={unsetHome}
              />
            ) : (
            <div className="search-overlay-bar" ref={searchAreaRef}>
              <button className="header-icon-btn" onClick={closeSearch} aria-label="Cancel search">
                <ArrowLeft size={20} />
              </button>
              <SearchBar
                autoFocus
                initialQuery={searchInitialQuery}
                onSearch={searchCity}
                results={searchResults}
                onSelect={handleSelectCity}
                onUseLocation={handleUseLocation}
                onClear={() => { setSearchResults([]); setSearchInitialQuery('') }}
                onActivate={() => {}}
                recents={recents}
                onRemoveRecent={removeRecent}
                isSaved={isSaved}
                isHome={isHome}
              >
                {(cities.length > 0 || home) && (
                  <SavedCities
                    cities={cities}
                    onSelect={handleSavedCitySelect}
                    onRemove={remove}
                    currentLocation={location}
                    home={home}
                    onRemoveHome={() => setHome(null)}
                  />
                )}
              </SearchBar>
            </div>
            )}
          </div>
        </>
      )}

      {savedOpen && (
        <SavedCitiesPage
          cities={cities}
          onSelect={handleSavedPageSelect}
          onRemove={remove}
          onBack={closeSaved}
          currentLocation={location}
          closing={savedClosing}
          recents={recents}
          onRemoveRecent={removeRecent}
          home={home}
          onRemoveHome={() => setHome(null)}
        />
      )}

      {showSettings && !webLayout && weather && weatherAnimations && (
        <div ref={settingsSkyRef} className={`settings-sky ${skyC}${settingsClosing ? ' closing' : ''}`} aria-hidden="true" />
      )}
      {showSettings && webLayout && (
        <div
          className={`settings-backdrop${settingsClosing ? ' closing' : ''}`}
          onClick={dismissSettings}
          aria-hidden="true"
        />
      )}
      {showSettings && (
        <SettingsPage
          modal={webLayout}
          onBack={closeSettings}
          onDismiss={dismissSettings}
          subView={subView}
          onColorCodingOpen={() => openSubView('colorcoding')}
          onRadarOpen={() => openSubView('radar')}
          onAccuracyOpen={() => openSubView('accuracy')}
          onWeatherEffectsOpen={() => openSubView('effects')}
          onUnitsOpen={() => openSubView('units')}
          onThemeOpen={() => openSubView('theme')}
          onNotificationsOpen={() => openSubView('notifications')}
          onDetailTilesOpen={() => openSubView('detailtiles')}
          onSubViewBack={closeSubView}
          {...settingsProps}
          closing={settingsClosing}
        />
      )}
      {IS_ANDROID_APP && splashPhase === 'done' && <UpdateToast />}
      {!IS_ANDROID_APP && <WebUpdateToast />}
      {!IS_ANDROID_APP && !webUpdateReady && splashPhase === 'done' && <ApkPrompt />}
      {stormOpen && !webLayout && weather && location && (
        <StormSheet
          onClose={closeStormCenter}
          onNavigate={stormNavigate}
          stormKind={brandEvent?.kind ?? null}
          stormLabel={brandEvent?.label ?? null}
          stormPhase={brandEvent?.mode ?? null}
          stormScore={brandEvent?.score ?? null}
          weather={weather}
          location={location}
          alerts={stormAlerts}
          unit={unit}
          units={units}
          radarClear={radarClear}
          radarTrend={radarTrend}
          nowcastMode={nowcastMode}
          radarMode={radarMode}
          radarSource={radarSource}
          weatherAnimations={weatherAnimations}
          lastUpdated={lastUpdated}
          loading={loading}
          onRefresh={refreshCurrent}
          saved={isSaved(location)}
          onSave={saveCurrent}
          onRemove={removeCurrent}
          isHome={isHome(location)}
          onSetHome={setHomeCurrent}
          onUnsetHome={unsetHome}
        />
      )}
      {exploreOpen && (
        <ExplorePage unit={unit} units={units} onClose={closeExplore} onGo={exploreGo} />
      )}
      {help && (
        <HelpPage
          article={help.article}
          onSelect={(article) => setHelp({ article })}
          onClose={closeHelp}
        />
      )}
      <div id="alert-portal-root" />
    </div>
      {styleCover && (
        <div
          className={`style-cover style-cover--${styleCover.to}${styleCover.leaving ? ' leaving' : ''}`}
          style={{ '--style-cover-in': `${STYLE_COVER_IN_MS}ms`, '--style-cover-out': `${STYLE_COVER_OUT_MS}ms` }}
          role="status"
          aria-label={`Switching to the ${STYLE_NAMES[styleCover.to]} style`}
        >
          <div className="style-cover-inner">
            <StyleCoverArt to={styleCover.to} />
            <span className="style-cover-mark">Theme switching to…</span>
            <span className="style-cover-name">{STYLE_NAMES[styleCover.to]}</span>
          </div>
        </div>
      )}
    </>
  )
}

export default App
