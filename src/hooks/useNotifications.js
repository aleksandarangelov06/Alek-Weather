import { useState, useCallback, useEffect } from 'react'
import { getPermission, requestPermission, DEFAULT_SUMMARY_AT } from '../utils/notifications'

const NOTIFY_KEY = 'alek-weather-notify'
const NOTIFY_TYPES_KEY = 'alek-weather-notify-types'
const SUMMARY_AT_KEY = 'alek-weather-notify-summary-at'
export const DEFAULT_TYPES = ['rain', 'soon', 'alerts', 'tomorrow']
// 'soon' (rain starting soon) came after the other types. Once, turn it on for anyone
// whose choices were saved before it existed; after that, turning it off sticks.
const SOON_ADDED_KEY = 'alek-weather-notify-soon-added'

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

  const toggleType = useCallback((type) => {
    setNotifyTypes(prev => {
      const next = prev.includes(type) ? prev.filter(t => t !== type) : [...prev, type]
      localStorage.setItem(NOTIFY_TYPES_KEY, JSON.stringify(next))
      return next
    })
  }, [])

  const setSummaryAt = useCallback((minutes) => {
    setSummaryAtState(minutes)
    localStorage.setItem(SUMMARY_AT_KEY, String(minutes))
  }, [])

  return { notifyEnabled, notifyTypes, permission, summaryAt, toggleNotifyEnabled, toggleType, setSummaryAt }
}
