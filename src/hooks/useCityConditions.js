import { useEffect, useState } from 'react'
import { placeKey, freshConditions, loadConditions } from './placeConditions'

export const conditionKey = placeKey

function readCache(cities) {
  const out = {}
  for (const city of cities) {
    const hit = freshConditions(city)
    if (hit) out[conditionKey(city)] = hit
  }
  return out
}

export function useCityConditions(cities) {
  const [fetched, setFetched] = useState({ key: '', data: {} })
  const citiesKey = cities.map(conditionKey).join('|')

  useEffect(() => {
    const cached = readCache(cities)
    const missing = cities.filter(c => !(conditionKey(c) in cached))
    if (!missing.length) return

    let live = true
    const next = {}
    for (const city of missing) {
      loadConditions(city).then((cond) => {
        if (!live || cond?.temp == null) return
        next[conditionKey(city)] = cond
        setFetched({ key: citiesKey, data: { ...next } })
      }, () => { /* that card goes without */ })
    }
    return () => { live = false }
  }, [citiesKey]) // eslint-disable-line react-hooks/exhaustive-deps

  return { ...readCache(cities), ...(fetched.key === citiesKey ? fetched.data : {}) }
}
