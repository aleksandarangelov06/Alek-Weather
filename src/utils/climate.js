// What's normal for a place and date, from past weather: Open-Meteo's archive of ERA5
// reanalysis (a ~25 km grid, hourly back to 1940).
//
// The archive bills a request by how many days it spans (over two weeks counts as several
// requests), so nothing here asks for a long run of days at once:
//  - Today: one 13-day request per year for the last 30 years, centred on today's date.
//    That covers the normals for today and the 3 days either side, so it's good for a week.
//  - Months: one 13-day request around the middle of each month for the last 10 years,
//    kept for a year. Close to the month's true average for a fraction of the cost.
// Normals for a date use the 3 days either side of it in every year, which smooths out
// the quirks of any one day.

import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { fetchWithin } from './fetchTimeout'
import { assertOpenMeteoQuota, noteOpenMeteo429, openMeteoBlockedUntil, QuotaError } from './openMeteoQuota'
import { toTemp } from './weatherCodes'

const ARCHIVE_URL = 'https://archive-api.open-meteo.com/v1/archive'
const STORE_PREFIX = 'alek-weather-climate-v1:'
const TODAY_YEARS = 30
const MONTH_YEARS = 10
const HALF_WINDOW = 6    // days either side of the date each request covers
const SMOOTH = 3         // days either side of a date its normals draw on
const PARALLEL = 4
const REQUEST_MS = 15000
const TODAY_MAX_AGE_MS = 14 * 24 * 3600 * 1000
const MONTHS_MAX_AGE_MS = 365 * 24 * 3600 * 1000
const WET_INCHES = 0.01  // the least that counts as a wet day

const DAY_MS = 24 * 3600 * 1000
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

// ---------------------------------------------------------------- dates

const pad = (n) => String(n).padStart(2, '0')
const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10)
const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
// Midnight UTC of a calendar day, `days` later; 29 February falls back to the 28th
// in years without one.
const dayMs = (y, m, d, days = 0) => Date.UTC(y, m - 1, m === 2 && d === 29 && !isLeap(y) ? 28 : d) + days * DAY_MS

/** The place's date today as { y, m, d }. */
export function placeToday(timezone) {
  const s = new Date().toLocaleDateString('en-CA', timezone ? { timeZone: timezone } : undefined)
  return { y: +s.slice(0, 4), m: +s.slice(5, 7), d: +s.slice(8, 10) }
}

const monthDay = (m, d) => `${pad(m)}-${pad(d)}`

/** "December 7". */
export function dateName(m, d) {
  return `${MONTH_NAMES[m - 1]} ${d}`
}

export const monthName = (i) => MONTH_NAMES[i]

// ---------------------------------------------------------------- numbers

function percentile(sorted, p) {
  if (!sorted.length) return null
  const i = (sorted.length - 1) * p
  const lo = Math.floor(i), hi = Math.ceil(i)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo)
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
const finite = (v) => v != null && Number.isFinite(v)

// ---------------------------------------------------------------- fetching

function archiveUrl({ latitude, longitude, timezone }, startMs, endMs, hourly) {
  const q = new URLSearchParams({
    // The same rounding as climateKey, so places that share normals ask for the same spot.
    latitude: latitude.toFixed(1),
    longitude: longitude.toFixed(1),
    start_date: isoDay(startMs),
    end_date: isoDay(endMs),
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum',
    temperature_unit: 'fahrenheit',
    precipitation_unit: 'inch',
    timezone: timezone || 'auto',
  })
  if (hourly) q.set('hourly', 'temperature_2m')
  return `${ARCHIVE_URL}?${q}`
}

// Open-Meteo allows 600 requests a minute per connection, shared by everything on it:
// this app's forecasts, other tabs, other devices on the same Wi-Fi. Every reply says how
// many are left this minute; below RESERVE, the averages wait for the next minute so the
// rest still get through.
const RESERVE = 150
const MINUTE_TRIES = 3
let pauseUntil = 0

function noteBudget(res) {
  const left = Number(res.headers.get('x-ratelimit-remaining'))
  const reset = Number(res.headers.get('x-ratelimit-reset'))
  if (!Number.isFinite(left) || left >= RESERVE) return
  // The reset time is the server's clock: trust it only to within a minute of ours.
  const wait = Number.isFinite(reset) ? reset * 1000 - Date.now() : 60000
  pauseUntil = Math.max(pauseUntil, Date.now() + Math.min(Math.max(wait, 1000), 61000) + 1000)
}

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms)
  signal.addEventListener('abort', () => { clearTimeout(t); reject(signal.reason) }, { once: true })
})

// One request, waiting out the per-minute limit. A daily or hourly limit (or a minute's
// limit that won't clear) stands the averages down. The forecast has its own allowance.
async function fetchPaced(url, signal, onPause) {
  for (let tries = 0; ; tries++) {
    const wait = pauseUntil - Date.now()
    if (wait > 0) { onPause(true); await sleep(wait, signal); onPause(false) }
    assertOpenMeteoQuota('archive')
    const res = await fetchWithin(url, REQUEST_MS, { signal })
    if (res.status !== 429) { noteBudget(res); return res }
    const reason = await res.clone().json().then((b) => b?.reason ?? '', () => '')
    const after = Number(res.headers.get('retry-after'))
    const minutely = /minut/i.test(reason) || (!/hour|day|daily/i.test(reason) && !(after > 120))
    if (!minutely || tries >= MINUTE_TRIES - 1) await noteOpenMeteo429(res, 'archive')  // throws
    pauseUntil = Math.max(pauseUntil, Date.now() + (after > 0 ? after * 1000 : 61000) + 1000)
  }
}

// Runs the jobs a few at a time, reporting how many are done and whether it's pausing for
// the request limit. A limit that won't clear stops the lot; other failures just leave
// that year out.
async function runAll(jobs, onProgress) {
  const ctrl = new AbortController()
  const results = new Array(jobs.length).fill(null)
  let next = 0, done = 0, paused = 0
  let quota = null
  const report = () => onProgress?.({ done, total: jobs.length, paused: paused > 0 })
  const onPause = (on) => { paused += on ? 1 : -1; report() }
  const worker = async () => {
    while (next < jobs.length && !quota) {
      const i = next++
      try {
        const res = await fetchPaced(jobs[i], ctrl.signal, onPause)
        if (res.ok) results[i] = await res.json()
      } catch (e) {
        if (e instanceof QuotaError) { quota = e; ctrl.abort() }
      }
      done++
      report()
    }
  }
  report()
  await Promise.all(Array.from({ length: Math.min(PARALLEL, jobs.length) }, worker))
  if (quota) throw quota
  return results
}

// ---------------------------------------------------------------- snow

// Two stretches of midwinter in each of the last eight, 26 of the hundred or so days it snows on.
const SNOW_YEARS = 8
const SNOW_SEASON = 100 / 26
const SNOW_PREFIX = 'alek-weather-snow-norm-v1:'
const snowKey = ({ latitude, longitude }) => `${SNOW_PREFIX}${latitude.toFixed(1)},${longitude.toFixed(1)}`

/** The stored answer of loadSnowNorm, or null. */
export function storedSnowNorm(place) {
  try {
    const r = JSON.parse(localStorage.getItem(snowKey(place)) ?? 'null')
    return Number.isFinite(r?.inches) && Date.now() - r.at < MONTHS_MAX_AGE_MS ? r.inches : null
  } catch { return null }
}

const snowLoads = new Map()

/** Roughly how much snow a usual winter brings a place, in inches. Kept for a year. */
export function loadSnowNorm(place) {
  const stored = storedSnowNorm(place)
  if (stored != null) return Promise.resolve(stored)
  const key = snowKey(place)
  if (snowLoads.has(key)) return snowLoads.get(key)
  const middles = place.latitude >= 0 ? [[1, 14], [2, 10]] : [[7, 14], [8, 10]]
  const last = new Date().getUTCFullYear() - 1
  const jobs = Array.from({ length: SNOW_YEARS }, (_, k) => middles.map(([m, d]) => {
    const q = new URLSearchParams({
      latitude: place.latitude.toFixed(1), longitude: place.longitude.toFixed(1),
      start_date: isoDay(dayMs(last - k, m, d, -HALF_WINDOW)), end_date: isoDay(dayMs(last - k, m, d, HALF_WINDOW)),
      daily: 'snowfall_sum', precipitation_unit: 'inch', timezone: 'auto',
    })
    return `${ARCHIVE_URL}?${q}`
  })).flat()
  const load = runAll(jobs).then((replies) => {
    const got = replies.filter((r) => r?.daily?.snowfall_sum)
    if (got.length < jobs.length * 0.6) throw new Error('snow norm: too few winters')
    const fell = got.flatMap((r) => r.daily.snowfall_sum).filter(finite).reduce((a, b) => a + b, 0)
    const inches = Math.round((fell / (got.length / middles.length)) * SNOW_SEASON * 10) / 10
    try { localStorage.setItem(key, JSON.stringify({ inches, at: Date.now() })) } catch { /* storage off or full */ }
    return inches
  })
  snowLoads.set(key, load)
  // One that failed can be tried again on another visit to the page.
  load.catch(() => snowLoads.delete(key))
  return load
}

// ---------------------------------------------------------------- today's normals

function todayStats(replies, years, today) {
  // Each year's readings, by date and by "date T hour".
  const perYear = replies.map((r, k) => {
    if (!r?.daily?.time) return null
    const day = {}
    r.daily.time.forEach((t, i) => {
      day[t] = { hi: r.daily.temperature_2m_max?.[i], lo: r.daily.temperature_2m_min?.[i], p: r.daily.precipitation_sum?.[i] }
    })
    const hour = {}
    r.hourly?.time?.forEach((t, i) => { hour[t.slice(0, 13)] = r.hourly.temperature_2m?.[i] })
    return { year: years[k], day, hour }
  }).filter(Boolean)
  if (perYear.length < Math.ceil(years.length * 0.6)) return null

  const days = {}
  for (let o = -SMOOTH; o <= SMOOTH; o++) {
    const target = new Date(dayMs(today.y, today.m, today.d, o))
    const tm = target.getUTCMonth() + 1, td = target.getUTCDate()
    const hourVals = Array.from({ length: 24 }, () => [])
    const his = [], los = [], precs = []
    let recHi = null, recLo = null
    for (const { year, day, hour } of perYear) {
      for (let k = -SMOOTH; k <= SMOOTH; k++) {
        const date = isoDay(dayMs(year, tm, td, k))
        const dv = day[date]
        if (dv) {
          if (finite(dv.hi)) his.push(dv.hi)
          if (finite(dv.lo)) los.push(dv.lo)
          if (finite(dv.p)) precs.push(dv.p)
          if (k === 0) {
            if (finite(dv.hi) && (!recHi || dv.hi > recHi.value)) recHi = { value: dv.hi, year }
            if (finite(dv.lo) && (!recLo || dv.lo < recLo.value)) recLo = { value: dv.lo, year }
          }
        }
        for (let h = 0; h < 24; h++) {
          const v = hour[`${date}T${pad(h)}`]
          if (finite(v)) hourVals[h].push(v)
        }
      }
    }
    if (his.length < 20 || hourVals.some((xs) => xs.length < 20)) continue
    const band = hourVals.map((xs) => {
      const s = xs.sort((a, b) => a - b)
      return [percentile(s, 0.1), percentile(s, 0.5), percentile(s, 0.9)].map((v) => Math.round(v * 10) / 10)
    })
    const hiSorted = his.sort((a, b) => a - b)
    const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10)
    days[monthDay(tm, td)] = {
      band,                                  // per hour: [10th, 50th, 90th percentile] °F
      avgHigh: r1(mean(his)),
      avgLow: r1(mean(los)),
      highLow: r1(percentile(hiSorted, 0.1)), // the usual spread of daily highs
      highHigh: r1(percentile(hiSorted, 0.9)),
      recordHigh: recHi,
      recordLow: recLo,
      avgPrecip: precs.length ? Math.round(mean(precs) * 1000) / 1000 : null,  // inches a day
      wetShare: precs.length ? precs.filter((p) => p >= WET_INCHES).length / precs.length : null,
    }
  }
  if (!Object.keys(days).length) return null
  const got = perYear.map((p) => p.year)
  return { fetched: Date.now(), from: Math.min(...got), to: Math.max(...got), days }
}

async function fetchToday(place, onProgress) {
  const today = placeToday(place.timezone)
  const years = Array.from({ length: TODAY_YEARS }, (_, i) => today.y - TODAY_YEARS + i)
  const jobs = years.map((y) => archiveUrl(place, dayMs(y, today.m, today.d, -HALF_WINDOW), dayMs(y, today.m, today.d, HALF_WINDOW), true))
  return todayStats(await runAll(jobs, onProgress), years, today)
}

// ---------------------------------------------------------------- monthly averages

async function fetchMonths(place, onProgress) {
  const { y } = placeToday(place.timezone)
  const years = Array.from({ length: MONTH_YEARS }, (_, i) => y - MONTH_YEARS + i)
  const jobs = [], at = []
  for (let m = 1; m <= 12; m++) {
    for (const year of years) {
      jobs.push(archiveUrl(place, dayMs(year, m, 15, -HALF_WINDOW), dayMs(year, m, 15, HALF_WINDOW), false))
      at.push(m - 1)
    }
  }
  const replies = await runAll(jobs, onProgress)
  const acc = Array.from({ length: 12 }, () => ({ his: [], los: [], precs: [] }))
  replies.forEach((r, i) => {
    const a = acc[at[i]]
    r?.daily?.time?.forEach((_, j) => {
      const hi = r.daily.temperature_2m_max?.[j], lo = r.daily.temperature_2m_min?.[j], p = r.daily.precipitation_sum?.[j]
      if (finite(hi)) a.his.push(hi)
      if (finite(lo)) a.los.push(lo)
      if (finite(p)) a.precs.push(p)
    })
  })
  if (acc.some((a) => a.his.length < 30)) return null
  const months = acc.map(({ his, los, precs }, i) => {
    const len = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][i]
    const wet = precs.length ? precs.filter((p) => p >= WET_INCHES).length / precs.length : 0
    return {
      avgHigh: Math.round(mean(his) * 10) / 10,
      avgLow: Math.round(mean(los) * 10) / 10,
      precip: Math.round(mean(precs) * len * 100) / 100,   // a typical month's total, inches
      wetDays: Math.round(wet * len),
    }
  })
  return { fetched: Date.now(), from: years[0], to: years[years.length - 1], months }
}

// ---------------------------------------------------------------- store

// Places closer than about 10 km share their normals: the data's grid is coarser than that.
export const climateKey = (lat, lon) =>
  (finite(lat) && finite(lon) ? `${lat.toFixed(1)},${lon.toFixed(1)}` : null)

const states = new Map()     // key -> { today, months, todayStatus, monthsStatus }
const listeners = new Set()
const pending = new Map()

function stored(key) {
  try { return JSON.parse(localStorage.getItem(STORE_PREFIX + key) ?? 'null') ?? {} } catch { return {} }
}

function stateFor(key) {
  if (!states.has(key)) {
    const s = stored(key)
    const fresh = (part, maxAge) => (part && Date.now() - part.fetched < maxAge ? part : null)
    states.set(key, {
      today: fresh(s.today, TODAY_MAX_AGE_MS),
      months: fresh(s.months, MONTHS_MAX_AGE_MS),
      todayStatus: 'idle',
      monthsStatus: 'idle',
      progress: null,   // while loading: { done, total, paused }
      retryAt: null,    // after a request limit: when to try again (ms)
    })
  }
  return states.get(key)
}

function update(key, patch) {
  const next = { ...stateFor(key), ...patch }
  states.set(key, next)
  if ('today' in patch || 'months' in patch) {
    try {
      localStorage.setItem(STORE_PREFIX + key, JSON.stringify({ today: next.today, months: next.months }))
    } catch { /* storage full or off: kept for this visit only */ }
  }
  listeners.forEach((fn) => fn())
}

// The stored normals cover today if today's date is among their days.
const coversToday = (today, timezone) => {
  const { m, d } = placeToday(timezone)
  return !!today?.days?.[monthDay(m, d)]
}

function load(key, place, part) {
  const s = stateFor(key)
  const status = part === 'today' ? 'todayStatus' : 'monthsStatus'
  const have = part === 'today' ? coversToday(s.today, place.timezone) : !!s.months
  if (have || s[status] === 'loading') return pending.get(`${key}:${part}`) ?? Promise.resolve()
  update(key, { [status]: 'loading', progress: null, retryAt: null })
  const onProgress = (progress) => update(key, { progress })
  const job = (part === 'today' ? fetchToday(place, onProgress) : fetchMonths(place, onProgress))
    .then((data) => update(key, data ? { [part]: data, [status]: 'ready' } : { [status]: 'error' }))
    .catch((e) => update(key, e instanceof QuotaError
      ? { [status]: 'quota', retryAt: openMeteoBlockedUntil('archive') ?? Date.now() + 61000 }
      : { [status]: 'error' }))
    .finally(() => { pending.delete(`${key}:${part}`); update(key, { progress: null }) })
  pending.set(`${key}:${part}`, job)
  return job
}

const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn) }
const EMPTY = { today: null, months: null, todayStatus: 'idle', monthsStatus: 'idle', progress: null, retryAt: null }

/**
 * The normals for a place: `today` (the stats for today's date, or null), `months` and
 * each one's status: idle, loading, ready, error or quota. With `fetch`, loads what's
 * missing (today first, then the months); without, only reads what's stored.
 */
export function useClimate({ latitude, longitude, timezone }, { fetch = false } = {}) {
  const key = climateKey(latitude, longitude)
  const state = useSyncExternalStore(subscribe, () => (key ? stateFor(key) : EMPTY))

  const start = useCallback(() => {
    if (!key) return
    const place = { latitude, longitude, timezone }
    load(key, place, 'today').then(() => load(key, place, 'months'))
  }, [key, latitude, longitude, timezone])

  useEffect(() => { if (fetch) start() }, [fetch, start])

  const retry = useCallback(() => {
    if (!key) return
    const s = stateFor(key)
    if (s.todayStatus === 'error' || s.todayStatus === 'quota') update(key, { todayStatus: 'idle' })
    if (s.monthsStatus === 'error' || s.monthsStatus === 'quota') update(key, { monthsStatus: 'idle' })
    start()
  }, [key, start])

  const { m, d } = placeToday(timezone)
  const day = state.today?.days?.[monthDay(m, d)] ?? null
  return {
    today: day && { ...day, from: state.today.from, to: state.today.to, month: m, day: d },
    // Every date the stored normals cover (today and the days either side), by MM-DD.
    days: state.today?.days ?? null,
    months: state.months,
    todayStatus: day ? 'ready' : state.todayStatus === 'ready' ? 'idle' : state.todayStatus,
    monthsStatus: state.monthsStatus === 'idle' && state.months ? 'ready' : state.monthsStatus,
    progress: state.progress,
    retryAt: state.retryAt,
    month: m,
    dateLabel: dateName(m, d),
    retry,
  }
}

// Long enough for the forecast and radar to go first, and to skip places only passed through.
const GLANCE_WAIT_MS = 3000
const glanceTried = new Set()  // place and date: one try each per visit, whatever comes back

/**
 * A short line for a Details tile from stored normals. With `fetch`, loads today's if they're
 * missing (not the months, which only the opened page needs); a failed load waits for that page.
 */
export function useClimateGlance({ latitude, longitude, timezone, high, unit, fetch = false }) {
  const key = climateKey(latitude, longitude)
  // Only these two, not the progress: that changes with every year that loads, and each
  // change draws all of Details again.
  const stored = useSyncExternalStore(subscribe, () => (key ? stateFor(key) : EMPTY).today)
  const status = useSyncExternalStore(subscribe, () => (key ? stateFor(key) : EMPTY).todayStatus)
  const { m, d } = placeToday(timezone)
  const today = stored?.days?.[monthDay(m, d)] ?? null
  const wanted = fetch && key != null && finite(high) && !today && (status === 'idle' || status === 'ready')
  useEffect(() => {
    if (!wanted) return
    const { m, d } = placeToday(timezone)
    const attempt = `${key}:${monthDay(m, d)}`
    if (glanceTried.has(attempt)) return
    const t = setTimeout(() => {
      glanceTried.add(attempt)
      load(key, { latitude, longitude, timezone }, 'today')
    }, GLANCE_WAIT_MS)
    return () => clearTimeout(t)
  }, [wanted, key, latitude, longitude, timezone])
  if (!today || !finite(high)) return null
  const diff = toTemp(high, unit) - toTemp(today.avgHigh, unit)
  return {
    diff,
    value: diff === 0 ? 'Avg' : `${diff > 0 ? '+' : '−'}${Math.abs(diff)}°`,
    note: diff === 0 ? 'Average high today' : `${diff > 0 ? 'Above' : 'Below'} average high`,
  }
}
