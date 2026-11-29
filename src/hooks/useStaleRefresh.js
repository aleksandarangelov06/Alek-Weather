import { useCallback, useEffect, useRef } from 'react'

export const STALE_MS = 10 * 60 * 1000
const STALE_CHECK_MS = 60 * 1000

export function useStaleRefresh({ initialCity, location, weather, lastUpdated, fetchWeather }) {
  const refreshingRef = useRef(false)

  const refreshIfStale = useCallback((city, updatedMs) => {
    if (!city || refreshingRef.current) return
    if (Date.now() - (updatedMs ?? 0) < STALE_MS) return
    refreshingRef.current = true
    Promise.resolve(fetchWeather(city, { silent: true }))
      .finally(() => { refreshingRef.current = false })
  }, [fetchWeather])

  useEffect(() => {
    if (!initialCity) return
    if (!weather) { fetchWeather(initialCity); return }
    refreshIfStale(initialCity, lastUpdated?.getTime())
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!location || !weather) return
    const check = () => {
      if (document.hidden) return
      refreshIfStale(location, lastUpdated?.getTime())
    }
    const timer = setInterval(check, STALE_CHECK_MS)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('focus', check)
    }
  }, [location, weather, lastUpdated, refreshIfStale])

  return refreshIfStale
}
