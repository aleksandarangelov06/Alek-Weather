import { loadForecast } from './useWeather'
import { radarEnhancedOn, radarSensitivity } from './useRadarPrecip'
import { liveWeatherCode } from '../utils/weatherCodes'
import { weatherHeadline } from '../utils/headline'
import { AUTO_SOURCE, readingSource, savedSource } from '../utils/forecastSource'

const TTL = 10 * 60 * 1000

const KEEP_MS = 6 * 60 * 60 * 1000
const STORE_KEY = 'alek-weather-place-conditions-v2'

const cache = new Map(loadStored())    // key → { at, cond }

function loadStored() {
  try {
    localStorage.removeItem('alek-weather-place-conditions') // v1, superseded
  } catch { /* storage off */ }
  try {
    const now = Date.now()
    return Object.entries(JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}'))
      .filter(([, v]) => v?.cond && now - v.at < KEEP_MS)
  } catch { return [] }
}

function store(key, cond, at = Date.now()) {
  const prev = cache.get(key)
  if (prev && prev.at > at) return // never replace a newer reading with an older one
  cache.set(key, { at, cond })
  try {
    const now = Date.now()
    const kept = Object.fromEntries([...cache].filter(([, v]) => now - v.at < KEEP_MS))
    localStorage.setItem(STORE_KEY, JSON.stringify(kept))
  } catch { /* quota or storage off */ }
}
const inflight = new Map() // key → Promise, so the splash and a card asking for
                           // the same place at once share one fetch

const MAX_PARALLEL = 2
let running = 0
const waiting = []
function inTurn(task) {
  return new Promise((resolve, reject) => {
    const run = () => {
      running++
      task().then(resolve, reject).finally(() => {
        running--
        waiting.shift()?.()
      })
    }
    if (running < MAX_PARALLEL) run()
    else waiting.push(run)
  })
}

export function placeKey(place) {
  return `${place.latitude.toFixed(2)},${place.longitude.toFixed(2)}`
}

const cacheKey = (place, source = savedSource()) =>
  `${placeKey(place)}|${radarEnhancedOn() ? `radar-${radarSensitivity()}` : 'model'}${source === AUTO_SOURCE ? '' : `|${source}`}`

// The cached reading for `place` if it is still fresh, else null.
export function freshConditions(place) {
  const hit = cache.get(cacheKey(place))
  return hit && Date.now() - hit.at < TTL ? hit.cond : null
}

function conditionsOf(place, data) {
  const cur = data.current
  const code = liveWeatherCode(cur, data.minutely_15, radarEnhancedOn() ? data.radarClear : null)
  return {
    name: place.name,
    temp: cur.temperature_2m,
    feels: cur.apparent_temperature ?? cur.temperature_2m,
    code,
    isDay: cur.is_day !== 0,
    severe: !!cur.severe_storm,
    headline: weatherHeadline(data, code, place.name),
  }
}

export function rememberConditions(place, data, at) {
  if (!place || !data?.current) return
  store(cacheKey(place, readingSource(data)), conditionsOf(place, data), at)
}

export function loadConditions(place, { urgent = false } = {}) {
  const key = cacheKey(place)
  const fresh = freshConditions(place)
  if (fresh) return Promise.resolve(fresh)
  if (inflight.has(key)) return inflight.get(key)

  const load = () => loadForecast(place, { lite: true })
  const p = (urgent ? load() : inTurn(load))
    .then(({ data }) => {
      const cond = conditionsOf(place, data)
      store(key, cond)
      return cond
    })
    .catch((e) => {
      // Fall back to the last reading we had, if it isn't too old.
      const hit = cache.get(key)
      if (hit && Date.now() - hit.at < KEEP_MS) return hit.cond
      throw e
    })
    .finally(() => inflight.delete(key))
  inflight.set(key, p)
  return p
}
