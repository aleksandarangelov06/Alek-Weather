import { useState, useCallback, useEffect } from 'react'
import { usePersistentSetting } from './usePersistentSetting'
import { hasLocationPermission, askLocationPermission } from '../utils/openPlace'
import { getPermission, requestPermission, DEFAULT_SUMMARY_AT, readRainLevel, readQuiet } from '../utils/notifications'

const NOTIFY_KEY = 'alek-weather-notify'
const NOTIFY_TYPES_KEY = 'alek-weather-notify-types'
const SUMMARY_AT_KEY = 'alek-weather-notify-summary-at'
const RAIN_LEVEL_KEY = 'alek-weather-notify-rain-level'
const QUIET_KEY = 'alek-weather-notify-quiet'
const NOTIFY_AT_KEY = 'alek-weather-notify-at'
// The first freeze, heat, wind and air types start off: they're for whoever wants them.
export const DEFAULT_TYPES = ['rain', 'soon', 'alerts', 'tomorrow']
// 'soon' (rain starting soon) came after the other types. Once, turn it on for anyone
// whose choices were saved before it existed; after that, turning it off sticks.
const SOON_ADDED_KEY = 'alek-weather-notify-soon-added'

const readNotifyAt = (raw) => (raw === 'here' ? 'here' : 'home')

function loadTypes() {
  try {
    const stored = localStorage.getItem(NOTIFY_TYPES_KEY)
    if (!stored) return DEFAULT_TYPES
    const types = JSON.parse(stored)
    if (!Array.isArray(types)) return DEFAULT_TYPES
    if (localStorage.getItem(SOON_ADDED_KEY) || types.includes('soon')) return types
    const next = [...types, 'soon']
    localStorage.setItem(NOTIFY_TYPES_KEY, JSON.stringify(next))
    localStorage.setItem(SOON_ADDED_KEY, '1')
    return next
  } catch { return DEFAULT_TYPES }
}

export function useNotifications() {
  const [notifyEnabled, setNotifyEnabled] = useState(() =>
    localStorage.getItem(NOTIFY_KEY) === 'on'
  )
  const [notifyTypes, setNotifyTypes] = useState(loadTypes)
  const [summaryAt, setSummaryAtState] = useState(() => {
    const stored = Number(localStorage.getItem(SUMMARY_AT_KEY))
    return Number.isFinite(stored) && stored > 0 ? stored : DEFAULT_SUMMARY_AT
  })
  const [permission, setPermission] = useState(() => getPermission())

  // Notifications can be turned on or off in system settings while the app is in the
  // background (the Settings page links there), so look again on the way back.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') setPermission(getPermission())
    }
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [])

  const toggleNotifyEnabled = useCallback(async (enabled) => {
    if (enabled) {
      const perm = await requestPermission()
      setPermission(perm)
      if (perm === 'granted') {
        setNotifyEnabled(true)
        localStorage.setItem(NOTIFY_KEY, 'on')
      }
    } else {
      setNotifyEnabled(false)
      localStorage.setItem(NOTIFY_KEY, 'off')
    }
  }, [])

  // One switch can stand for several types.
  const toggleTypes = useCallback((types, on) => {
    setNotifyTypes(prev => {
      const others = prev.filter(t => !types.includes(t))
      const next = on ? [...others, ...types] : others
      localStorage.setItem(NOTIFY_TYPES_KEY, JSON.stringify(next))
      return next
    })
  }, [])

  const setSummaryAt = useCallback((minutes) => {
    setSummaryAtState(minutes)
    localStorage.setItem(SUMMARY_AT_KEY, String(minutes))
  }, [])

  const [rainLevel, setRainLevel] = usePersistentSetting(RAIN_LEVEL_KEY, readRainLevel)
  const [quiet, setQuiet] = usePersistentSetting(QUIET_KEY, readQuiet, JSON.stringify)
  const [notifyAt, storeNotifyAt] = usePersistentSetting(NOTIFY_AT_KEY, readNotifyAt)
  const setNotifyAt = useCallback(async (next) => {
    // My location needs the phone's position: ask first, and stay on Home if it's refused.
    if (next === 'here' && !hasLocationPermission() && !(await askLocationPermission())) return
    storeNotifyAt(next)
  }, [storeNotifyAt])

  return {
    notifyEnabled, notifyTypes, permission, summaryAt, rainLevel, quiet, notifyAt,
    toggleNotifyEnabled, toggleTypes, setSummaryAt, setRainLevel, setQuiet, setNotifyAt,
  }
}
