import { useState, useCallback } from 'react'
import { sameCity } from '../utils/location'

const KEY = 'alek-weather-saved'
const HOME_KEY = 'alek-weather-home'
const PREV_HOME_KEY = 'alek-weather-prev-home'

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) ?? [] }
  catch { return [] }
}

function loadSlot(key) {
  try { return JSON.parse(localStorage.getItem(key)) ?? null }
  catch { return null }
}

export function useSavedCities() {
  const [cities, setCities] = useState(load)
  const [home, setHomeState] = useState(() => loadSlot(HOME_KEY))

  const save = useCallback((city) => {
    setCities(prev => {
      if (prev.some(c => sameCity(c, city))) return prev
      const next = [...prev, city]
      localStorage.setItem(KEY, JSON.stringify(next))
      return next
    })
  }, [])

  const remove = useCallback((city) => {
    setCities(prev => {
      const next = prev.filter(c => !sameCity(c, city))
      localStorage.setItem(KEY, JSON.stringify(next))
      return next
    })
  }, [])

  const isSaved = useCallback((city) => {
    return cities.some(c => sameCity(c, city))
  }, [cities])

  const setHome = useCallback((city) => {
    const currentHome = loadSlot(HOME_KEY)
    if (city) {
      if (currentHome && !sameCity(currentHome, city)) {
        localStorage.setItem(PREV_HOME_KEY, JSON.stringify(currentHome))
      } else {
        localStorage.removeItem(PREV_HOME_KEY)
      }
      localStorage.setItem(HOME_KEY, JSON.stringify(city))
      setHomeState(city)
    } else {
      localStorage.removeItem(PREV_HOME_KEY)
      localStorage.removeItem(HOME_KEY)
      setHomeState(null)
    }
  }, [])

  const unsetHome = useCallback(() => {
    const prev = loadSlot(PREV_HOME_KEY)
    localStorage.removeItem(PREV_HOME_KEY)
    if (prev) {
      localStorage.setItem(HOME_KEY, JSON.stringify(prev))
      setHomeState(prev)
    } else {
      localStorage.removeItem(HOME_KEY)
      setHomeState(null)
    }
  }, [])

  const isHome = useCallback((city) => home != null && sameCity(home, city), [home])

  return { cities, save, remove, isSaved, home, setHome, unsetHome, isHome }
}
