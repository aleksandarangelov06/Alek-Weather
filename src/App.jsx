import { useState, useEffect, useEffectEvent, useLayoutEffect, useRef, useCallback, useReducer, useMemo } from 'react'
import {
  Search, MapPin, MapPinOff, AlertCircle, HelpCircle, ArrowLeft, Building2, X, Navigation, Bookmark,
  Check, Plus, TriangleAlert,
} from 'lucide-react'
import { ReorderList } from './components/ReorderListLazy'
import { preloadReorderList } from './components/reorderChunk'
import { blockMeta } from './components/blockMeta'
import { placeName } from './utils/location'
import { leaveCover, useCoverHistory } from './utils/detailCover'
import { EditBlock } from './components/EditBlock'
import { SampleRain, SampleTotals } from './components/SamplePrecip'
import { useWeather } from './hooks/useWeather'
import { useStaleRefresh } from './hooks/useStaleRefresh'
import { radarReading } from './utils/radarReading'
import { inMrmsDomain } from './utils/mrms'
import { useSavedCities } from './hooks/useSavedCities'
import { usePersistentSetting } from './hooks/usePersistentSetting'
import { useRecentSearches } from './hooks/useRecentSearches'
import { SearchBar } from './components/SearchBar'
import { StyleCoverArt } from './components/StyleCoverArt'
import { SavedCities } from './components/SavedCities'
import { CurrentWeather } from './components/CurrentWeather'
import { PullToRefresh } from './components/PullToRefresh'
import { HourlyForecast } from './components/HourlyForecast'
import { WeatherRadar } from './components/WeatherRadarLazy'
import { WeatherCanvas } from './components/WeatherCanvas'
import { SkyStage } from './components/SkyStage'
import { PrecipNowcast } from './components/PrecipNowcast'
import { RainSoon } from './components/RainSoon'
import { rainSoon } from './utils/rainSoon'
import { PrecipTotals } from './components/PrecipTotals'
import { WeatherAlerts } from './components/WeatherAlerts'
import { BriefingCard } from './components/BriefingCard'
import { SettingsPage } from './components/SettingsPageLazy'
// Kept out of the startup code: below the first screen, or opened on request.
import { DailyForecast, WeatherDetails, HelpPage, SearchSheet, SavedCitiesPage } from './components/startupParts'
import { StormDockButton, StormSheet } from './components/StormSheet'
import { SampleStorm, StormCard } from './components/StormCard'
import { ExplorePage } from './components/ExplorePageLazy'
import { firstDays } from './utils/firstDays'
import { isStormAlert, sortAlerts, stormReason, stormTint } from './utils/stormCenter'
import { resolveStyle } from './utils/alertStyle'
import { useStormCenter, useStormView } from './hooks/useStormCenter'
import { preloadSettings } from './components/settingsChunk'
import { BuildingsIcon, GearIcon, SearchIcon } from './components/headerGlyphs'
import { SlidersIcon } from './components/SlidersIcon'
import { loadWebShell, loadedWebShell } from './components/web/webShellChunk'
import { showHelpTip } from './utils/helpTips'
import { EXPLORE_TAB, RADAR_TAB, STORM_TAB, TABS as WEB_TABS, useWebTab } from './components/web/tabs'
import { tabFromUrl, writeUrl } from './utils/pageUrl'
import { SplashCities } from './components/SplashCities'
import { LoadingScreen } from './components/LoadingScreen'
import { BootWeatherMemory } from './components/BootWeatherMemory'
import { heroIcon, launchIcon } from './utils/bootWeather'
import { liveWeatherCode, getWeatherInfo, toTemp } from './utils/weatherCodes'
import { isSnowing } from './utils/conditions'
import { WeatherIcon } from './components/WeatherIcon'
import { setIconSet } from './utils/iconSet'
import { useLocalConditions, locatedPlace, localConditionsFailed } from './hooks/useLocalConditions'
import { rememberConditions } from './hooks/placeConditions'
import { known as knownConditions } from './hooks/useSearchConditions'
import { APP_VERSION_LABEL, IS_ANDROID_APP, SELF_UPDATES } from './utils/version'
import { SHOW_APP_SETTINGS } from './utils/devShell'
import { UpdateToast } from './components/UpdateToast'
import { WebUpdateToast } from './components/WebUpdateToast'
import { UpdatedToast } from './components/UpdatedToast'
import { UPDATED_TO } from './utils/versionSeen'
import { useWebUpdateReady } from './utils/webUpdate'
import { SourceNote } from './components/SourceNote'
import { TestMenu } from './components/TestMenu'
import { NEW_TEST, testForecast, testScene, testSplash } from './utils/testMode'
import { ApkPrompt } from './components/ApkPrompt'
import { IS_PHONE, IS_DESKTOP } from './utils/device'
import { HOLD_LOADING } from './utils/devLoading'
import { DESKTOP_MQ, PLATFORM_THEME_KEY, initialPlatformTheme } from './utils/platformTheme'
import { useNotifications } from './hooks/useNotifications'
import { useNotificationOpen } from './hooks/useNotificationOpen'
import { useNotifyLocation } from './hooks/useNotifyLocation'
import { useOpenPlace } from './hooks/useOpenPlace'
import {
  OPEN_TO_KEY, followedPlace, canOpenToNearest, hasLocationPermission, askLocationPermission,
} from './utils/openPlace'
import { syncNotificationSettings, notificationPlace, notificationTargetPlace, samePlace } from './utils/notifications'
import { armPageTransition } from './utils/pageTransition'
import { installTactilePress } from './utils/tactilePress'
import { haptic } from './utils/haptics'
import { skyClass, SKY_LEVEL, SKY_APP_VARS, STARS } from './app/sky'
import { LAUNCH, INITIAL_CITY, HAS_SAVED_CITY } from './app/launch'
import { FORECAST_SOURCE_KEY, readingSource, validSource } from './utils/forecastSource'
import { useCardLayout, REMOVABLE_BLOCKS } from './hooks/useCardLayout'
import { askStormIntro } from './components/storm/stormIntroOnce'
import { useDisplaySettings, useRootAttributes } from './hooks/useDisplaySettings'
import { useRadarSettings } from './hooks/useRadarSettings'
import { useHeaderDock } from './hooks/useHeaderDock'
import { useSideColumn } from './hooks/useSideColumn'
import { useBriefingFold } from './hooks/useBriefingFold'
import { usePressDip } from './hooks/usePressDip'
import { useBootScreen } from './hooks/useBootScreen'
import { useBelowFold } from './hooks/useBelowFold'
import { useBarColors } from './hooks/useSkyChrome'
import './App.css'
import './PhoneShell.css'


const MOBILE_MQ = '(max-width: 939.98px)'

function nextIsDesktop(current) {
  if (window.matchMedia(DESKTOP_MQ).matches) return true
  if (window.matchMedia(MOBILE_MQ).matches) return false
  return current
}


const FIRST_BLOCKS = 6 // enough cards under the current weather to fill a phone's first screen, even if some are empty
const SETTINGS_CLOSE_MS = 260
const STYLE_COVER_IN_MS = 240
// Long enough for the cover's art to play: the robot's wave, the apple's bite.
const STYLE_COVER_HOLD_MS = 900
const STYLE_COVER_OUT_MS = 380
const STYLE_NAMES = { default: 'Default', ios: 'iOS', android: 'Android', web: 'Web', testing: 'Testing' }
// Where testing opens when there is no place to show yet.
const TEST_PLACE = { name: 'New York', admin1: 'New York', country_code: 'US', latitude: 40.71, longitude: -74.01 }
const SETTINGS_OPEN_MS = 240
const SEARCH_OPEN_MS = 240
const SEARCH_CLOSE_MS = 220
const SPLASH_ENTER_DROP_MS = 250
const SPLASH_ENTER_MS = 340
const LONG_PRESS_MS = 700


// How many history entries a settings sub-page sits above Settings itself.
const subViewDepth = (view) => (view ? 1 : 0)


const pressOnKey = (action) => (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return
  e.preventDefault()
  action()
}


function App() {
  const display = useDisplaySettings()
  // The testing mode's picks (utils/testMode.js), or null. Never saved: closing the app ends it.
  const [testing, setTesting] = useState(null)
  const patchTest = (patch) => setTesting(t => t && { ...t, ...patch })
  const darkMode = testing?.darkMode ?? display.darkMode
  const weatherAnimations = testing ? testing.effects : display.weatherAnimations
  const {
    unit, units, materialColor, cardTransparency, nowcastMode, gyroscope, haptics, iconMotion, iconSet, colorCoding, webHome,
  } = display
  const [platformTheme, setPlatformTheme] = useState(initialPlatformTheme)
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
  const [subView, setSubView] = useState(null) // null | 'colorcoding' | 'radar' | 'units' | 'theme' | 'notifications' | 'detailtiles' | 'sources' | 'whatsnew'
  const [isDesktop, setIsDesktop] = useState(() => window.matchMedia(DESKTOP_MQ).matches)
  const [storedTab, storeWebTab] = useWebTab()
  // The Map layout has no Radar tab: Home is the map.
  const webTab = webHome === 'map' ? 'today' : storedTab
  const [webPage, setWebPage] = useState(null)
  // The section the web's Settings opens on, when it isn't the last one used.
  const [webSettingsAt, setWebSettingsAt] = useState(null)
  const [updatedTo, setUpdatedTo] = useState(UPDATED_TO)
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
  // Dev ?loading skips the start screen, which would sit over the loading screen.
  const [splashPhase, setSplashPhase] = useState(HAS_SAVED_CITY || HOLD_LOADING === 'forecast' ? 'done' : 'visible')
  const [splashSaved, setSplashSaved] = useState(false)
  if (splashSaved && splashPhase === 'done') setSplashSaved(false)

  const webSplash = webLayout && splashPhase !== 'done'
  const headerOnSplash = webLayout ? splashPhase !== 'done' : (splashPhase === 'visible' || splashPhase === 'enter')
  const headerRef = useRef(null)
  const contentRef = useRef(null)
  const searchAreaRef = useRef(null)
  const searchOverlayRef = useRef(null)
  const searchBackdropRef = useRef(null)
  const settingsSkyRef = useRef(null)
  const searchHoldTimer = useRef(null)
  const searchLongPressed = useRef(false)
  const [searchHolding, setSearchHolding] = useState(false)
  const {
    blockOrder, moveBlock, isBlockShown, setBlockShown,
    tileOrder, changeTileOrder, hiddenTiles, changeHiddenTiles, shownTiles,
  } = useCardLayout()

  const [reordering, setReordering] = useState(false)
  const endReorder = useCoverHistory(reordering, () => setReordering(false))

  const {
    location, weather: liveWeather, airQuality, alerts: liveAlerts, alertsFailed, lastUpdated, searchResults, loading: fetching, loadingPlace, loadingNow, error,
    searchCity, selectCity, locateMe, setSearchResults, fetchWeather, restoreReading, reset, clearError, retry,
    reapplyRadar,
  } = useWeather(INITIAL_CITY)
  // Dev ?loading keeps the forecast's loading screen up (utils/devLoading.js).
  const loading = fetching || HOLD_LOADING === 'forecast'

  // While testing, the app shows a made-up forecast in place of the real one, which only the
  // refreshing and saving below still see.
  const { weather, stormWeather, alerts } = useMemo(() => (testing && liveWeather
    ? testForecast({ live: liveWeather, alerts: liveAlerts, test: testing })
    : { weather: liveWeather, stormWeather: liveWeather, alerts: liveAlerts }), [testing, liveWeather, liveAlerts])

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
  const refreshIfStale = useStaleRefresh({ initialCity: INITIAL_CITY, location, weather: liveWeather, lastUpdated, fetchWeather })

  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (splashPhase === 'done' && !weather && !loading && !error && !navPageUp) setSplashPhase('visible')
  }, [splashPhase, weather, loading, error, navPageUp])

  useEffect(() => {
    if (liveWeather && location && lastUpdated) rememberConditions(location, liveWeather, lastUpdated.getTime())
  }, [lastUpdated, liveWeather]) // eslint-disable-line react-hooks/exhaustive-deps

  const {
    radarEnhanced, changeRadarEnhanced, radarSource, changeRadarSource,
    radarSensitivity, changeRadarSensitivity,
  } = useRadarSettings(reapplyRadar)

  const [forecastSource, changeForecastSource] = usePersistentSetting(FORECAST_SOURCE_KEY, validSource)
  const [sourceMissed, setSourceMissed] = useState(null) // the source that last failed to load
  const sourceStale = !!liveWeather?.current && readingSource(liveWeather) !== forecastSource
  // A new choice, or a saved reading from before it: the page stays up while the other is fetched.
  useEffect(() => {
    if (!sourceStale || !location || fetching) return
    let live = true
    fetchWeather(location, { silent: true }).then((ok) => { if (live && ok === false) setSourceMissed(forecastSource) })
    return () => { live = false }
  }, [sourceStale, forecastSource, liveWeather, location, fetching, fetchWeather])
  const chooseForecastSource = (next) => {
    setSourceMissed(null)
    changeForecastSource(next)
  }

  const radarClear = radarEnhanced ? (weather?.radarClear ?? null) : null
  const radarTrend = radarEnhanced ? (weather?.current?.radar_trend ?? null) : null

  const { cities, save, remove, isSaved, home, setHome, unsetHome, isHome } = useSavedCities()
  const { recents, addRecent, removeRecent } = useRecentSearches()
  const { notifyEnabled, notifyTypes, permission: notifyPermission, summaryAt: notifySummaryAt, rainLevel: notifyRainLevel, quiet: notifyQuiet, setQuiet: setNotifyQuiet, notifyAt, toggleNotifyEnabled, toggleTypes, setSummaryAt: setNotifySummaryAt, setRainLevel: setNotifyRainLevel, setNotifyAt } = useNotifications()
  // "Location: Current" in Settings > Notifications; null while notifications follow Home.
  const notifyHere = useNotifyLocation(SHOW_APP_SETTINGS && notifyAt === 'here')

  // A place picked on the radar map. Stable, so the memoized radar keeps it.
  const openRadarPlace = useCallback((place) => {
    addRecent(place)
    selectCity(place)
    window.scrollTo(0, 0)
  }, [addRecent, selectCity])

  const saveCurrent = useCallback(() => save(location), [save, location])
  const removeCurrent = useCallback(() => remove(location), [remove, location])
  const setHomeCurrent = useCallback(() => setHome(location), [setHome, location])
  const goHome = useCallback(() => { if (home) fetchWeather(home) }, [home, fetchWeather])
  const refreshCurrent = useCallback(() => fetchWeather(location), [fetchWeather, location])

  // The Web style's refresh, and a pull on the phone styles: the page stays up and the new
  // reading slides in under it.
  // A failure is noted against the reading it left showing, so any newer one clears it.
  const [refreshing, setRefreshing] = useState(false)
  const [refreshFailedOn, setRefreshFailedOn] = useState(null)
  const refreshInPlace = useCallback(async () => {
    if (!location || refreshing) return
    setRefreshing(true)
    const ok = await fetchWeather(location, { silent: true })
    setRefreshing(false)
    setRefreshFailedOn(ok === false ? lastUpdated : null)
    return ok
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
    busy: showSettings || searchOpen || savedOpen || stormOpen || exploreOpen || !!help || !!testing,
  })

  // Notifications (and the widgets) follow the place the app last opened to by nearest
  // place; otherwise Home, as before.
  const notifyPlace = followedPlace({ openTo, autoPlace, home, cities }) ?? notificationPlace({ home, cities, location })
  // Where the next launch opens, for its launch screen.
  const openPlace = followedPlace({ openTo, autoPlace, home, cities }) ?? home ?? cities[0] ?? null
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
      summaryAt: notifySummaryAt, rainLevel: notifyRainLevel, notifyPlace: notifyHere, quiet: notifyQuiet,
    })
  }, [notifyEnabled, notifyTypes, notifyLat, notifyLon, notifyName, unit, windUnit, pressureUnit, notifySummaryAt, notifyRainLevel, notifyHere, notifyQuiet])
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

  useRootAttributes({
    iconMotion, darkMode, platformTheme, webLayout, materialColor, cardTransparency, weatherAnimations,
  })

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


  // The launch screen shows the forecast for this hour. A saved reading from hours ago can say
  // otherwise: then the screen waits a moment for the new one, so the icon lands on its match.
  const [launchedWith] = useState(() => ({ icon: launchIcon(), updated: lastUpdated }))
  const bootSettled = !launchedWith.icon || !weather || lastUpdated !== launchedWith.updated
    || heroIcon(liveWeatherCode(weather.current, weather.minutely_15, radarClear), weather.current) === launchedWith.icon
  const bootGone = useBootScreen({ hasSavedCity: HAS_SAVED_CITY, weather, error, settled: bootSettled })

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

  // The full-screen cover: up, `apply` behind it once `ready` has loaded, and away again.
  const playCover = (to, apply, ready = null) => {
    const switchId = ++styleSwitchRef.current
    const current = () => switchId === styleSwitchRef.current

    // Reduced motion: no cover, just the switch.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (!ready) apply()
      else ready.then(() => { if (current()) apply() }, () => { /* stays as it was */ })
      return
    }

    styleCoverTimers.current.forEach(clearTimeout)
    setStyleCover({ to, leaving: false })
    const root = document.documentElement
    const timers = []
    styleCoverTimers.current = timers
    const lift = () => {
      delete root.dataset.styleCover
      setStyleCover(c => c && { ...c, leaving: true })
      timers.push(setTimeout(() => setStyleCover(null), STYLE_COVER_OUT_MS))
    }
    timers.push(setTimeout(() => {
      Promise.resolve(ready).then(() => {
        if (!current()) return
        root.dataset.styleCover = to
        apply()
        // A beat after the switch, so the new style has painted before it shows.
        timers.push(setTimeout(lift, STYLE_COVER_HOLD_MS))
      }, () => {
        if (current()) lift()
      })
    }, STYLE_COVER_IN_MS))
  }

  // Takes Settings down at once, for a change made behind the cover. Returns how many
  // history entries it leaves to go back over.
  const dropSettings = () => {
    if (!showSettings) return 0
    clearTimeout(settingsOpenTimer.current)
    settingsOpenTimer.current = null
    setSettingsOpening(false)
    setSettingsClosing(false)
    setShowSettings(false)
    setSubView(null)
    return 1 + subViewDepth(subView)
  }

  const changePlatformTheme = (mode) => {
    if (mode === 'web' && IS_PHONE) return
    if (mode !== 'web' && IS_DESKTOP) return
    if (mode === platformTheme) return
    const apply = () => {
      setPlatformTheme(mode)
      // Testing puts the old style back when it ends.
      if (!testing) localStorage.setItem(PLATFORM_THEME_KEY, mode)
      if (mode === 'web' && showSettings) {
        const steps = dropSettings()
        // The style picker lives under Appearance.
        try { localStorage.setItem('alek-weather-web-settings-section', 'appearance') } catch { /* storage unavailable */ }
        setWebPage('settings')
        if (splashPhase !== 'done') setSplashPhase('done')
        window.scrollTo({ top: 0, behavior: 'auto' })
        history.go(-steps)
      }
    }
    playCover(mode, apply, mode === 'web' && !loadedWebShell() ? loadWebShell() : null)
  }

  // Three taps on the Alek Studios mark: to the forecast, with the testing menu over it.
  const startTesting = () => {
    if (testing) return
    haptic('heavy')
    playCover('testing', () => {
      setTesting({ ...NEW_TEST, at: Date.now(), style: platformTheme, fromSplash: !weather })
      const steps = dropSettings()
      if (steps) history.go(-steps)
      if (webLayout) { setWebPage(null); setWebTab('today', { replace: true }) }
      if (!weather) handleSplashCitySelect(home ?? recents[0] ?? cities[0] ?? locatedPlace() ?? TEST_PLACE, { remember: false })
      window.scrollTo({ top: 0, behavior: 'auto' })
    })
  }

  // Back to the real weather and the style it was in, behind that style's own cover.
  const quitTesting = () => {
    playCover(testing.style, () => {
      setPlatformTheme(testing.style)
      setTesting(null)
      let steps = dropSettings()
      if (stormOpen) { setStormOpen(false); steps++ }
      if (steps) history.go(-steps)
      if (webLayout) setWebPage(null)
      if (testing.fromSplash) { reset(); setSplashPhase('visible') }
      window.scrollTo({ top: 0, behavior: 'auto' })
    })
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
  // From Settings to the forecast, with its cards ready to move.
  const editLayout = () => {
    preloadReorderList()
    leaveCover(dismissSettings, () => setReordering(true))
  }

  // Each sub-page's history entry names it, for Back and Forward to land on.
  const openSubView = (view) => {
    history.pushState({ overlay: 'subview', view }, '')
    setSubView(view)
  }

  const closeSubView = () => history.back()

  // Opened from the search page, which stays underneath to come back to.
  const openExplore = () => {
    if (searchClosing) return
    // On the web it's a page in the tab bar.
    if (webLayout) { if (searchOpen) closeSearch(); openNavPage('explore'); return }
    document.activeElement?.blur() // puts the phone's keyboard away
    if (!exploreOpen) history.pushState({ overlay: 'explore' }, '')
    setExploreOpen(true)
  }
  const closeExplore = () => history.back()
  const exploreGo = (place) => {
    exploreGoTo.current = place
    history.go(searchOpen ? -2 : -1)
  }

  const openHelp = (article = null) => {
    if (!help) history.pushState({ overlay: 'help' }, '')
    setHelp({ article })
  }
  const closeHelp = () => history.back()

  const openStormCenter = useCallback(() => {
    if (!stormOpen) history.pushState({ overlay: 'storm' }, '')
    setStormOpen(true)
  }, [stormOpen])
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
    if (headerOnSplash || reordering) return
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


  useEffect(() => installTactilePress(), [])
  usePressDip()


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
          if (searchOpen) doCloseSearch()
          landFirstPick()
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
  // The header's alert button (phone, scrolled down) opens an alert the same way a
  // notification does: as a request the alerts card acts on once.
  const [alertTap, setAlertTap] = useState(null)
  const notifyAlertRequest = notifyTargetHere && notifyTarget.kind === 'alert' ? notifyTarget : null
  const alertOpenRequest = alertTap && (!notifyAlertRequest || alertTap.at > notifyAlertRequest.at) ? alertTap : notifyAlertRequest
  const scrolledFor = useRef(0)
  useEffect(() => {
    if (!notifyTargetHere || scrolledFor.current === notifyTarget.at) return
    // Tomorrow's summary opens the Briefing card, which is covering tomorrow by then.
    // Rain starting soon opens the next hour's precipitation, or the hours if that card is off.
    const blocks = {
      rain: ['hourly'],
      soon: ['nowcast', 'hourly'],
      tomorrow: [isBlockShown('today') ? 'today' : 'daily'],
      radar: ['radar', 'hourly'],
      freeze: ['hourly'],
      heat: ['hourly'],
      wind: ['hourly'],
      air: ['details', 'hourly'],
    }[notifyTarget.kind]
    if (!blocks) return
    scrolledFor.current = notifyTarget.at
    requestAnimationFrame(() => {
      const el = blocks
        .map((b) => document.querySelector(`.sortable-block[data-block="${b}"]`))
        .find(Boolean)
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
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

  const handleSplashCitySelect = (city, { remember = true } = {}) => {
    landFirstPick()
    if (remember) addRecent(city)
    const updated = restoreReading(city)
    if (updated == null) { fetchWeather(city); return }
    refreshIfStale(city, updated)
  }

  const belowFold = useBelowFold(!webLayout && !!weather && !loading)
  // The phone's loading screen has the page to itself: the header is still the last place's.
  const phoneLoading = !webLayout && loading && splashPhase !== 'visible' && !showSettings && !searchOpen
  const placeInHeader = !webLayout && splashPhase !== 'visible' && !!weather && !!location
  // With two columns the current weather stays put on the left, so it never goes up there.
  const docksHero = placeInHeader && !isDesktop
  const { setHeroTemp, nowRef, nowSpaceRef, flyRef, flyIconRef, flyTempRef, flyUnitRef, restRef, restIconRef, restTempRef } =
    useHeaderDock({ placeInHeader: docksHero, reordering, headerRef })

  const placeLine = location ? placeName(location) : ''
  const placeDay = (style) => new Date().toLocaleDateString('en-US', { weekday: style, month: style, day: 'numeric', ...(weather?.timezone ? { timeZone: weather.timezone } : {}) })

  // Also the way out of a failed fetch, which has no forecast to drop.
  const handleLogoClick = () => {
    if ((!weather && !error) || splashPhase !== 'done') return
    if (!webLayout && weather) { setSplashPhase('enter'); return }
    reset()
    setSplashPhase('visible')
  }

  const openNavPage = (id, section = null) => {
    if (!webLayout) return
    setWebSettingsAt(section)
    setSubView(null)
    setWebPage(id)
    if (splashPhase !== 'done') setSplashPhase('done')
    window.scrollTo({ top: 0, behavior: 'auto' })
  }

  const seeWhatsNew = () => {
    setUpdatedTo(null)
    if (webLayout) { openNavPage('settings', 'whatsnew'); return }
    openSettings()
    openSubView('whatsnew')
  }

  const closeNavPage = () => {
    setWebPage(null)
    setSubView(null)
  }

  // A place picked on the web's Explore page opens on Home.
  const openExplored = (place) => {
    closeNavPage()
    firstPickRef.current = false
    if (webTab !== 'today') setWebTab('today', { replace: true })
    addRecent(place)
    fetchWeather(place)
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
  // The Storm Center holds on to a storm for a while after it goes, so each one tested
  // counts as a place of its own.
  const stormKey = testing ? `${placeKey}#${testing.storm}#${testing.sky}` : placeKey
  const stormClear = radarEnhanced ? (stormWeather?.radarClear ?? null) : null
  const stormCode = stormWeather ? liveWeatherCode(stormWeather.current, stormWeather.minutely_15, stormClear) : null
  const { state: stormState, alerts: stormAlerts, now: stormNow } = useStormCenter({ weather: stormWeather, alerts, liveCode: stormCode, placeKey: stormKey })
  const brandEvent = testing?.storm === 'off' ? null : stormState
  const [stormPageOpen, setStormPageOpen] = useStormView(brandEvent, stormKey, !!weather)
  // With no storm on or near there is nothing in the Storm Center, so there's no way into it.
  const stormMode = webLayout && !!weather && !!brandEvent && stormPageOpen
  const phoneStorm = !webLayout && !!weather
  // The Web layout's charts and grids are made for ten days.
  const webWeather = useMemo(() => (webLayout ? firstDays(weather, 10) : null), [webLayout, weather])
  const stormColor = stormTint(sortAlerts(stormAlerts).find(isStormAlert), brandEvent?.kind)
  const phoneStormTint = phoneStorm && brandEvent ? stormColor : null
  const headerAlerts = !webLayout && weather && alerts?.length ? sortAlerts(alerts) : null
  const headerAlert = headerAlerts?.[0] ?? null
  const openHeaderAlert = () => {
    if (!headerAlerts) return
    if (headerAlerts.length === 1) {
      setAlertTap({ id: headerAlert.id, event: headerAlert.properties?.event, at: Date.now() })
      return
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.querySelector('.alerts-card')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
  }
  // Beside the docked reading: the official alerts first, else the storm. An alert's own
  // page leads on to the Storm Center.
  const dockTail = webLayout ? null : headerAlert ? (
    <button
      type="button"
      className="header-now-tail"
      style={{ '--sc-tint': resolveStyle(headerAlert.properties).color }}
      onClick={openHeaderAlert}
      aria-label={headerAlerts.length === 1
        ? `Weather alert: ${headerAlert.properties?.event ?? 'alert'}`
        : `${headerAlerts.length} weather alerts`}
    >
      <TriangleAlert size={20} strokeWidth={2.3} aria-hidden="true" />
      {headerAlerts.length > 1 && <span className="header-now-count" aria-hidden="true">{headerAlerts.length}</span>}
    </button>
  ) : brandEvent ? (
    <StormDockButton event={brandEvent} tint={phoneStormTint} onOpen={openStormCenter} />
  ) : null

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
  const levelC   = platformTheme === 'android' || platformTheme === 'default' || (platformTheme === 'ios' && skyToneLight) ? '' : skyLevel

  const liveLocal   = useLocalConditions(splashPhase !== 'done', recents[0] ?? null)
  const holdSplash = !webLayout && (splashPhase === 'exit' || (splashPhase === 'visible' && (loading || !!weather)))
  const [shownLocal, setShownLocal] = useState(liveLocal)
  if (!holdSplash && shownLocal !== liveLocal) setShownLocal(liveLocal)
  const [shownRecents, setShownRecents] = useState(recents)
  if (!holdSplash && shownRecents !== recents) setShownRecents(recents)
  const splashCond    = holdSplash ? shownLocal : liveLocal
  const localCond     = splashCond && testing ? testSplash(splashCond, testing) : splashCond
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

  // On its own it has the middle of the screen; over a forecast it's a note at the top.
  const errorCardClass = `location-error-card${weather ? '' : ' location-error-card--page'}${!webLayout && stageSky ? ' location-error-card--sky' : ''}`

  const barSkyC = webLayout ? (weather && weatherAnimations ? skyC : '') : (stageSky?.c ?? '')

  useBarColors({ barSkyC, darkMode })

  const skyBgRef = useRef(null)

  // The phone's rain tile: shown by the Precipitation setting (Auto: only while rain is
  // falling or due within two hours), and moved up over the briefing while it is.
  const rainInfo = useMemo(() => (weather && !webLayout ? rainSoon({
    minutely: weather.minutely_15, hourly: weather.hourly, current: weather.current, liveCode, radarClear, radarTrend,
  }) : null), [weather, webLayout, liveCode, radarClear, radarTrend])
  const rainDue = !!(rainInfo?.wet || rainInfo?.likely)
  const rainTile = nowcastMode === 'off' || !rainInfo || (nowcastMode === 'auto' && !rainDue) ? null : rainInfo

  const blockComponents = weather && !loading ? {
    today:   <BriefingCard hourly={weather.hourly} liveCode={liveCode} daily={weather.daily} current={weather.current} yesterday={weather.yesterday} timezone={weather.timezone} unit={unit} units={units} airQuality={airQuality} colorCode={colorCoding.glance} place={location} lean startSaid={!!rainTile && rainDue && isBlockShown('nowcast')} />,
    storm:   phoneStorm && brandEvent
      ? <StormCard event={brandEvent} weather={stormWeather} alerts={stormAlerts} liveCode={stormCode} now={stormNow} onOpen={openStormCenter} />
      : null,
    hourly:  <HourlyForecast hourly={weather.hourly} daily={weather.daily} timezone={weather.timezone} unit={unit} units={units} colorCoding={colorCoding.hourly} glow={colorCoding.glow} frost={colorCoding.frost} current={weather.current} minutely={weather.minutely_15} radarClear={radarClear} />,
    daily:   <DailyForecast daily={weather.daily} hourly={weather.hourly} timezone={weather.timezone} unit={unit} units={units} colorCoding={colorCoding.daily} glow={colorCoding.glow} frost={colorCoding.frost} current={weather.current} minutely={weather.minutely_15} radarClear={radarClear} />,
    details: <WeatherDetails latitude={weather.latitude} longitude={weather.longitude} current={weather.current} daily={weather.daily} hourly={weather.hourly} timezone={weather.timezone} unit={unit} units={units} airQuality={airQuality} colorCoding={colorCoding.details} order={shownTiles} onStormCenter={webLayout || !brandEvent ? null : openStormCenter} />,
    radar:   <WeatherRadar location={location} timezone={weather.timezone} source={radarSource} sky={weatherAnimations ? skyC : ''} rainFx={weatherAnimations && webLayout} snow={isSnowing(weather.current)} metric={units?.visibility === 'km'} unit={unit} onOpenPlace={openRadarPlace} onSourceChange={changeRadarSource} />,
    nowcast: webLayout
      ? <PrecipNowcast minutely={weather.minutely_15} currentTime={weather.current.time} mode={nowcastMode} current={weather.current} radarClear={radarClear} radarTrend={radarTrend} />
      : <RainSoon info={rainTile} hourly={weather.hourly} timezone={weather.timezone} units={units} />,
    totals:  <PrecipTotals hourly={weather.hourly} timezone={weather.timezone} units={units} liveCode={liveCode} current={weather.current} minutely={weather.minutely_15} radarClear={radarClear} />,
  } : null
  const stackable = blockOrder.filter(id => id !== 'aqi'
    && !(isDesktop && (id === 'nowcast' || id === 'today' || id === 'storm')))
  const stackBlocks = stackable.filter(isBlockShown)
  // Rain on the way leads: the tile goes just above the briefing, wherever it was placed.
  const shownBlocks = rainTile && rainDue && stackBlocks.includes('today') && stackBlocks.includes('nowcast')
    ? stackBlocks.filter(id => id !== 'nowcast').flatMap(id => (id === 'today' ? ['nowcast', id] : [id]))
    : stackBlocks
  const removedBlocks = stackable.filter(id => !isBlockShown(id))

  const forecastFailed = !!error && !loading && !weather
  const headerTabs = webLayout && splashPhase === 'done' && (!!weather || navPageUp || forecastFailed)

  const navCity = home ?? recents[0] ?? cities[0] ?? (localCond?.name ? locatedPlace() : null)
  const showNav = headerTabs || webSplash
  const titleIsButton = splashPhase === 'done' && !!weather && !showNav && !placeInHeader

  // The page that is the full radar map: the Radar tab, or Home in the Map layout (but not while
  // the Storm Center stands in for it).
  const radarPageUp = webLayout && !!weather && !navPageUp && webTab === (webHome === 'map' ? 'today' : 'radar') && !stormMode && (headerTabs || splashPhase === 'exit')
  const tabsDisabled = !weather && !navCity && !forecastFailed
  // The Storm Center has its own glowing tab, last in the row, only while a storm is on or near.
  const stormTabKind = webLayout && brandEvent && weather ? brandEvent.kind : null
  const stormTabLabel = stormTabKind ? brandEvent.label : null
  // An alert is named by its pill beside the logo already.
  const stormTabReason = stormTabKind && !brandEvent.alert ? stormReason(brandEvent) : null
  const navTabs = useMemo(() => {
    const pages = [...WEB_TABS, ...(webHome === 'map' ? [] : [RADAR_TAB]), EXPLORE_TAB]
    const tabs = stormTabKind
      ? [...pages, { id: STORM_TAB, label: 'Storm Center', sub: stormTabReason, title: stormTabLabel ?? undefined, className: `web-tab--event web-tab--${stormTabKind}` }]
      : pages
    return tabsDisabled ? tabs.map((t) => (t === EXPLORE_TAB ? t : { ...t, disabled: true })) : tabs
  }, [tabsDisabled, stormTabKind, stormTabLabel, stormTabReason, webHome])
  const navActive = navPageUp ? webPage
    : webSplash && splashPhase === 'visible' && !loading && !splashHold ? 'home'
    : stormMode ? STORM_TAB : webTab
  const handleNavTab = (id) => {
    // Explore needs no place, so it's a page like Settings, though it sits with the tabs.
    if (id === EXPLORE_TAB.id) { openNavPage(id); return }
    const fromPage = navPageUp
    closeNavPage()
    firstPickRef.current = false
    // The Storm Center tab is Home's other view, not a tab of its own in the address.
    if (id === STORM_TAB) {
      askStormIntro()
      if (!stormMode) setStormPageOpen(true)
      if (webTab !== 'today') setWebTab('today')
      return
    }
    // With no forecast yet, this keeps a storm at the place about to load from opening over it.
    if (stormMode || !weather) setStormPageOpen(false)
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
    const id = webHome === 'map' ? 'today' : tabFromUrl() ?? 'today'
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
    onSecret: startTesting,
    // Settings, About, Quick guides: back to the map with that ? card open.
    onHelpTipOpen: webLayout ? (topic) => { showHelpTip(topic); handleNavTab(webHome === 'map' ? 'today' : 'radar') } : undefined,
    darkMode,
    onDarkModeChange: testing ? (v) => patchTest({ darkMode: v }) : display.changeDarkMode,
    platformTheme,
    onPlatformThemeChange: changePlatformTheme,
    materialColor,
    onMaterialColorChange: display.changeMaterialColor,
    cardTransparency,
    onCardTransparencyChange: display.changeCardTransparency,
    unit,
    onUnitChange: display.changeUnit,
    units,
    onUnitGroupChange: display.changeUnitGroup,
    nowcastMode,
    onNowcastModeChange: display.changeNowcastMode,
    webHome,
    onWebHomeChange: (v) => { setWebTab('today', { replace: true }); display.changeWebHome(v) },
    colorSettings: display.colorSettings,
    onColorSettingChange: display.changeColorSetting,
    weatherAnimations,
    onWeatherAnimationsChange: testing ? (v) => patchTest({ effects: v }) : display.changeWeatherAnimations,
    iconMotion,
    onIconMotionChange: display.changeIconMotion,
    iconSet,
    onIconSetChange: setIconSet,
    gyroscope,
    onGyroscopeChange: display.changeGyroscope,
    haptics,
    onHapticsChange: display.changeHaptics,
    radarEnhanced,
    onRadarEnhancedChange: changeRadarEnhanced,
    radarSensitivity,
    onRadarSensitivityChange: changeRadarSensitivity,
    radarReading: radarReading(weather, radarEnhanced, radarSensitivity),
    radarPlace: location?.name ?? null,
    forecastSource,
    onForecastSourceChange: chooseForecastSource,
    forecastSourceState: !sourceStale ? 'ready' : sourceMissed === forecastSource ? 'failed' : 'loading',
    sourceWeather: weather,
    sourceRadarClear: radarClear,
    sourceLocation: location,
    radarSource,
    onRadarSourceChange: changeRadarSource,
    radarOutsideUs: !!location && !inMrmsDomain(location.latitude, location.longitude),
    onRadarHelpOpen: () => openHelp('radar'),
    installPrompt,
    onInstall: handleInstall,
    notifyEnabled,
    notifyTypes,
    notifyPermission,
    onNotifyEnabledChange: toggleNotifyEnabled,
    onNotifyTypeToggle: toggleTypes,
    notifySummaryAt,
    onNotifySummaryAtChange: setNotifySummaryAt,
    notifyRainLevel,
    onNotifyRainLevelChange: setNotifyRainLevel,
    notifyQuiet,
    onNotifyQuietChange: setNotifyQuiet,
    notifyAt,
    onNotifyAtChange: setNotifyAt,
    // Where they're really for: Home still, until there's a current position.
    notifyPlaceName: notifyHere ? (notifyHere.name ?? 'Current location') : notifyName,
    openTo: canOpenToNearest() ? openTo : null,
    // The place "Open to" comes out as right now.
    openToPlaceName: (followedPlace({ openTo, autoPlace, home, cities }) ?? home ?? cities[0])?.name ?? null,
    onOpenToChange: changeOpenTo,
    detailTileOrder: tileOrder,
    onDetailTileOrderChange: changeTileOrder,
    detailTilesHidden: hiddenTiles,
    onDetailTilesHiddenChange: changeHiddenTiles,
  }

  // With two columns the alerts are a button at the top right, so they take none of the left
  // one's room. The briefing and the storm always stay on the left; the rain moves over if it doesn't fit.
  const twoColumns = placeInHeader && !docksHero
  // One column: only the cards the first screen has room for, until the icon has landed.
  const wholePage = belowFold || twoColumns
  const builtBlocks = wholePage ? shownBlocks : shownBlocks.slice(0, FIRST_BLOCKS)
  const sideBriefing = twoColumns && !!blockComponents && isBlockShown('today')
  const sideBlocks = twoColumns && blockComponents && rainTile && isBlockShown('nowcast') ? ['nowcast'] : []
  const { columnRef, spilled } = useSideColumn({
    on: twoColumns, contentRef, blocks: sideBlocks, contentKey: `${stormKey}|${liveCode}|${brandEvent?.kind ?? ''}`,
  })
  const foldRef = useBriefingFold(docksHero && !reordering)
  const sideBlock = (id) => <div key={id} className="sortable-block" data-block={id}>{blockComponents[id]}</div>
  const weatherAlerts = !webLayout && weather && (
    <WeatherAlerts
      alerts={alerts}
      location={location}
      timezone={weather.timezone}
      unit={unit}
      units={units}
      openRequest={alertOpenRequest}
      // Each alert's sheet carries a button into the Storm Center, if there's a storm in it.
      pill={twoColumns}
      onStormCenter={brandEvent ? openStormCenter : null}
    />
  )

  const weatherPanel = weather && !loading && !navPageUp && (webLayout ? web && (
    <web.WebLayout
      tab={webTab}
      webHome={webHome}
      onNavigate={setWebTab}
      weather={webWeather}
      stormWeather={stormWeather}
      testScene={testing ? testScene(testing) : null}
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
      radarSource={radarSource}
      hasActiveAlert={hasActiveAlert}
      places={cities}
      home={home}
      onPlaceSelect={(city) => { addRecent(city); fetchWeather(city) }}
      onOpenPlace={openRadarPlace}
      saved={isSaved(location)}
      onSave={saveCurrent}
      onRemove={removeCurrent}
      isHome={isHome(location)}
      hasHome={!!home}
      onGoHome={goHome}
      onSetHome={setHomeCurrent}
      onUnsetHome={unsetHome}
      onRefresh={refreshInPlace}
      stormOpen={stormMode}
      stormKind={brandEvent?.kind ?? null}
      stormLabel={brandEvent?.label ?? null}
      stormSign={brandEvent?.sign ?? null}
      stormColor={stormColor}
      onStormClose={() => setStormPageOpen(false)}
      homeReset={homeReset}
    />
  ) : (
    <>
      <div ref={columnRef} className="weather-left" hidden={reordering && twoColumns} inert={reordering}>
        {docksHero && weatherAlerts}
        <CurrentWeather
          hideHeader
          compact
          tempRef={setHeroTemp}
          daily={weather.daily}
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
        {sideBriefing && sideBlock('today')}
        {twoColumns && blockComponents?.storm && sideBlock('storm')}
        {sideBlocks.filter(id => !spilled.includes(id)).map(sideBlock)}
      </div>
      <div ref={foldRef} className={`weather-right${reordering ? ' weather-right--reordering' : ''}`}>
        {reordering ? (
          <>
            <ReorderList
              blocks={stackBlocks}
              removable={REMOVABLE_BLOCKS}
              onRemove={(b) => setBlockShown(b, false)}
              onMove={moveBlock}
              View={EditBlock}
              viewProps={(id) => ({
                content: (b) => blockComponents[b],
                sample: (b) => (b === 'nowcast' ? <SampleRain timezone={weather.timezone} />
                  : b === 'totals' ? <SampleTotals timezone={weather.timezone} units={units} />
                  : b === 'storm' ? <SampleStorm timezone={weather.timezone} /> : null),
                first: id === stackBlocks[0],
                last: id === stackBlocks.at(-1),
                onStep: (b, by) => moveBlock(b, stackBlocks[stackBlocks.indexOf(b) + by]),
              })}
            />
            {/* Removed cards, each one tap from coming back. */}
            {removedBlocks.length > 0 && (
              <div className="card reorder-removed">
                <div className="section-label">Removed cards</div>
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
        ) : [...sideBlocks.filter(id => spilled.includes(id)), ...builtBlocks].map(sideBlock)}
        {/* Where this forecast came from, at the foot of the page. */}
        {!reordering && wholePage && <SourceNote current={weather.current} minutely={weather.minutely_15} radarClear={radarClear} />}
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
      className={`app${weatherAnimations && levelC ? ` ${levelC}` : ''}${!weatherAnimations ? ' no-effects' : ''}${weather && weatherAnimations ? ' sky-active' : ' app--no-sky'}${weather && weatherAnimations && skyToneLight ? ' sky-tone-light' : ''}${headerTabs ? ' app--web-tabs' : ''}${radarPageUp ? ' app--web-radar' : ''}${webSplash ? ' app--web-splash' : ''}${webSplash && splashPhase === 'exit' ? ' app--web-splash-exit' : ''}${webLayout && splashPhase !== 'visible' ? ' app--revealed' : ''}${!webLayout && splashPhase === 'visible' ? ' app--splash-cover' : ''}${!webLayout && splashPhase === 'exit' ? ' app--splash-exit' : ''}${splashPhase === 'enter' ? ' app--splash-enter' : ''}${!webLayout && (splashPhase === 'exit' || splashPhase === 'enter' || (splashPhase === 'visible' && weather)) ? ' app--splash-handoff' : ''}${headerOnSplash ? ' app--on-splash' : ''}${searchOpen && !searchClosing ? ' app--search-over' : ''}${savedOpen && !savedClosing ? ' app--saved-over' : ''}`}
      style={weather && weatherAnimations ? SKY_APP_VARS[skyC] : undefined}
      data-sky={weather && !weatherAnimations ? skyC : undefined}
    >
      <header ref={headerRef} className={`app-header${phoneLoading ? ' app-header--loading' : ''}${!weather && !showNav ? ' app-header--no-city' : ''}${showNav ? ' app-header--tabs' : ''}${placeInHeader ? ' app-header--float' : ''}${placeInHeader && !docksHero ? ' app-header--wide' : ''}`}>
        <button
          className={`header-icon-btn${searchHolding ? ' header-icon-btn--holding' : ''}${searchSweeping ? ' is-searching' : ''}${navOwnsCorners ? ' header-btn--gone' : ''}`}
          style={{ '--long-press-ms': `${LONG_PRESS_MS}ms`, '--glass-sweep-ms': `${SEARCH_OPEN_MS}ms` }}
          disabled={reordering}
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
                aria-label={`${placeLine}, ${placeDay('long')}. Go to home`}
              >
                <span className="app-place-name" style={{ '--place-len': placeLine.length }}>{placeLine}</span>
                <span className="app-place-date">{placeDay('short')}</span>
              </span>
            </span>
          )}
          {docksHero && weather && (() => {
            const now = getWeatherInfo(liveCode, !weather.current.is_day, weather.current.severe_storm)
            const t = toTemp(weather.current.temperature_2m, unit)
            return (
              <span className="header-now-wrap">
                {/* useHeaderDock lifts `inert` once the reading has landed. */}
                <span ref={nowRef} className="header-now header-now-box" inert>
                  <button
                    type="button"
                    className="header-now-read"
                    onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                    aria-label={`${t}°${unit}, ${now.label}. Back to top`}
                  >
                    <span className="header-now-temp" ref={nowSpaceRef}>{t}<span className="header-now-unit">°{unit}</span></span>
                    <span className="header-now-icon" />
                  </button>
                  {dockTail}
                </span>
                <span className={`header-now-fly header-now-box${dockTail ? ' header-now-fly--tail' : ''}`} ref={flyRef} aria-hidden="true">
                  <span className="header-now-temp" ref={flyTempRef}>{t}<span className="header-now-unit" ref={flyUnitRef}>°{unit}</span></span>
                  <span className="header-now-icon" ref={flyIconRef}><WeatherIcon id={now.icon} /></span>
                </span>
                {/* Takes over from the flying one where it lands. */}
                <span className={`header-now-fly header-now-box${dockTail ? ' header-now-fly--tail' : ''}`} ref={restRef} aria-hidden="true">
                  <span className="header-now-temp" ref={restTempRef}>{t}<span className="header-now-unit">°{unit}</span></span>
                  <span className="header-now-icon" ref={restIconRef}><WeatherIcon id={now.icon} /></span>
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
            </div>
          )}
        </div>
        {showNav && web && (
          <web.WebBrandMark onClick={radarPageUp && webHome === 'map' ? () => setHomeReset((n) => n + 1) : () => handleNavTab('today')} disabled={tabsDisabled}
            night={weather ? !weather.current.is_day : null}
          />
        )}
        {showNav && web && (
          <web.WebAlertPill
            show={headerTabs && !!weather}
            alerts={stormAlerts}
            failed={alertsFailed}
            onRetry={refreshInPlace}
            retrying={refreshing}
            location={location}
            timezone={weather?.timezone}
          />
        )}
        {web && (
          <web.WebPlaceCard
            show={headerTabs && !!weather && !!location}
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
            saved={!!location && isSaved(location)}
            onSave={saveCurrent}
            onRemove={removeCurrent}
            isHome={!!location && isHome(location)}
            onSetHome={setHomeCurrent}
            onUnsetHome={unsetHome}
          />
        )}
        {twoColumns && !loading && weatherAlerts}
        <button
          className={`settings-btn${settingsOpening ? ' is-opening' : ''}${navOwnsCorners ? ' header-btn--gone' : ''}`}
          style={{ '--cog-spin-ms': `${SETTINGS_OPEN_MS}ms` }}
          disabled={reordering}
          onPointerDown={preloadSettings}
          // On the web, Settings is a page in the tab bar; the cog opens it there.
          onClick={webLayout ? () => openNavPage('settings') : showSettings ? closeSettings : openSettings}
          aria-label="Settings"
        >
          {/* Gear on the phone styles; the web layout keeps the sliders. */}
          {webLayout ? <SlidersIcon size={22} /> : <GearIcon size={22} className="settings-gear" />}
        </button>
        {!webLayout && weather && splashPhase === 'done' && (
          <PullToRefresh
            enabled={!loading && !reordering && !showSettings && !searchOpen && !savedOpen && !stormOpen && !exploreOpen && !help}
            contentRef={contentRef}
            onRefresh={refreshInPlace}
          />
        )}
      </header>

      {!webLayout && !testing && (
        <BootWeatherMemory
          ready={bootGone} openPlace={openPlace} location={location} weather={weather} liveCode={liveCode}
          updated={lastUpdated?.getTime() ?? null} effects={weatherAnimations} darkMode={darkMode}
          iconMotion={iconMotion}
        />
      )}
      <div className="app-grid">
        <main className="main-content">
          {navPageUp && webPage === 'settings' && (
            <div className="weather-content weather-content--web">
              <div className="web-shell">
                <SettingsPage page startSection={webSettingsAt} {...settingsProps} />
              </div>
            </div>
          )}
          {navPageUp && webPage === 'explore' && (
            <div className="weather-content weather-content--web">
              <div className="web-shell">
                <ExplorePage page unit={unit} units={units} onGo={openExplored} />
              </div>
            </div>
          )}
          {loading && !navPageUp && (webLayout ? web && <web.WebLoadingScreen tab={webHome === 'map' ? 'radar' : webTab} /> : <LoadingScreen place={loadingPlace ? placeName(loadingPlace) : ''} now={loadingPlace && (knownConditions(loadingPlace) ?? loadingNow)} />)}
          {error && !loading && !navPageUp && (
            error.startsWith('geo:') ? (
              <div className={errorCardClass} role="alert">
                <button className="location-error-close" onClick={clearError} aria-label="Dismiss">
                  <X size={18} />
                </button>
                <MapPinOff size={40} strokeWidth={1.75} className="location-error-icon" aria-hidden="true" />
                <p className="location-error-msg">{error.slice(4)}</p>
                <button className="location-error-search" onClick={openSearch}>Search for a city instead</button>
              </div>
            ) : (
              <div className={errorCardClass} role="alert">
                <AlertCircle size={40} strokeWidth={1.75} className="location-error-icon" aria-hidden="true" />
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
          <div ref={contentRef} className={`weather-content${webLayout ? ' weather-content--web' : ''}`}>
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
                active={splashPhase === 'visible' && !showSettings && !savedOpen && !searchOpen && !splashSaved && !exploreOpen}
                showSaved={splashSaved}
                onCloseSaved={closeSplashSaved}
                onSelect={handleSplashCitySelect}
                onRemoveRecent={removeRecent}
                onRemoveSaved={remove}
                onSearch={searchCity}
                searchResults={searchResults}
                onSelectResult={handleSplashSearchSelect}
                onUseLocation={() => { landFirstPick(); locateMe() }}
                onExplore={openExplore}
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
          <div ref={searchOverlayRef} className={`search-overlay search-overlay--main${searchClosing ? ' closing' : ''}${!webLayout ? ' search-overlay--sheet' : ''}${splashOwnsSky ? ' search-overlay--sky' : ''}`}>
            {!webLayout ? (
              <SearchSheet
                barRef={searchAreaRef}
                initialQuery={searchInitialQuery}
                onBack={closeSearch}
                onSearch={searchCity}
                results={searchResults}
                unit={unit}
                onClear={() => { setSearchResults([]); setSearchInitialQuery('') }}
                onSelect={handleSelectCity}
                onSelectPlace={handleSavedCitySelect}
                onUseLocation={handleUseLocation}
                onExplore={openExplore}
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
                unit={unit}
                onSelect={handleSelectCity}
                onUseLocation={handleUseLocation}
                onExplore={openExplore}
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
          onUnitsOpen={() => openSubView('units')}
          onThemeOpen={() => openSubView('theme')}
          onNotificationsOpen={() => openSubView('notifications')}
          onDetailTilesOpen={() => openSubView('detailtiles')}
          onSourcesOpen={() => openSubView('sources')}
          onWhatsNewOpen={() => openSubView('whatsnew')}
          onEditLayout={!webLayout && blockComponents ? editLayout : undefined}
          onSubViewBack={closeSubView}
          {...settingsProps}
          closing={settingsClosing}
        />
      )}
      {/* Waits for the forecast to be in view, and has the bottom of the screen to itself. */}
      {updatedTo && splashPhase === 'done' && !webUpdateReady && !testing && !reordering && webPage !== 'settings'
        && !showSettings && !searchOpen && !savedOpen && !exploreOpen && !stormOpen && !help && (
        <UpdatedToast version={updatedTo} onOpen={seeWhatsNew} onClose={() => setUpdatedTo(null)} />
      )}
      {SELF_UPDATES && !updatedTo && splashPhase === 'done' && <UpdateToast />}
      {!IS_ANDROID_APP && <WebUpdateToast />}
      {!IS_ANDROID_APP && !updatedTo && !webUpdateReady && splashPhase === 'done' && <ApkPrompt />}
      {reordering && weather && !webLayout && (
        <button type="button" className="edit-done" onClick={endReorder}>
          <Check size={18} strokeWidth={2.5} aria-hidden="true" />Done
        </button>
      )}
      {stormOpen && !webLayout && weather && location && (
        <StormSheet
          tint={stormColor}
          onClose={closeStormCenter}
          onNavigate={stormNavigate}
          stormKind={brandEvent?.kind ?? null}
          stormLabel={brandEvent?.label ?? null}
          stormSign={brandEvent?.sign ?? null}
          weather={stormWeather}
          testScene={testing ? testScene(testing) : null}
          location={location}
          alerts={stormAlerts}
          unit={unit}
          units={units}
          radarClear={stormClear}
          radarTrend={radarTrend}
          nowcastMode={nowcastMode}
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
        <ExplorePage
          unit={unit} units={units} onClose={closeExplore} onGo={exploreGo}
          sky={splashOwnsSky} backdrop={!searchOpen}
        />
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
      {testing && (
        <TestMenu
          test={testing}
          onChange={patchTest}
          look={{ style: platformTheme, darkMode, effects: weatherAnimations }}
          onStyle={webLayout ? null : changePlatformTheme}
          stormOpen={webLayout ? stormMode : stormOpen}
          onStorm={webLayout
            ? () => handleNavTab(stormMode ? 'today' : STORM_TAB)
            : stormOpen ? closeStormCenter : openStormCenter}
          ready={!!weather && !!location && !loading && (!!brandEvent || stormMode || stormOpen)}
          onQuit={quitTesting}
        />
      )}
      {styleCover && (
        <div
          className={`style-cover style-cover--${styleCover.to}${styleCover.leaving ? ' leaving' : ''}`}
          style={{ '--style-cover-in': `${STYLE_COVER_IN_MS}ms`, '--style-cover-out': `${STYLE_COVER_OUT_MS}ms` }}
          role="status"
          aria-label={styleCover.to === 'testing' ? 'Switching to testing' : `Switching to the ${STYLE_NAMES[styleCover.to]} style`}
        >
          <div className="style-cover-inner">
            <StyleCoverArt to={styleCover.to} />
            <span className="style-cover-mark">{styleCover.to === 'testing' ? 'Switching to…' : 'Theme switching to…'}</span>
            <span className="style-cover-name">{STYLE_NAMES[styleCover.to]}</span>
          </div>
        </div>
      )}
    </>
  )
}

export default App
