import { useState, useCallback, useRef, useEffect } from 'react'
import { nowcastHourlyCode, precipTier, livePrecipRate, precipIsSnow, reconcileDryCodes } from '../utils/weatherCodes'
import { gridHourly, gridHourlyAccum, gridHourlySpans } from '../utils/nwsGrid'
import { sampleRadar, radarVerdict } from './useRadarPrecip'
import { IS_ANDROID_APP } from '../utils/version'
import { deadline, fetchWithin } from '../utils/fetchTimeout'
import { assertOpenMeteoQuota, noteOpenMeteo429, clearOpenMeteoBlock } from '../utils/openMeteoQuota'
import { cachedNwsPoint, rememberNwsPoint, rememberNwsStations, forgetNwsPoint } from '../utils/nwsPoints'
import { fetchWorldAlerts, hasWorldAlerts } from '../utils/worldAlerts'

function geoPlatform() {
  if (IS_ANDROID_APP) return 'android-app'
  const ua = navigator.userAgent
  if (/iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)) return 'ios'
  if (/Android/i.test(ua)) return 'android'
  return 'desktop'
}

function geoDeniedMessage() {
  switch (geoPlatform()) {
    case 'android-app':
      return "geo:Location access was denied. Allow it in your phone's Settings → Apps → Alek Weather → Permissions → Location."
    case 'ios':
      return 'geo:Location access was denied. Allow it in Settings → Privacy & Security → Location Services → Safari Websites, or in Safari tap the page settings button in the address bar → Website Settings → Location.'
    case 'android':
      return 'geo:Location access was denied. Tap the icon at the left of the address bar → Permissions → Location to allow it.'
    default:
      return 'geo:Location access was denied. Enable it for this site in your browser settings.'
  }
}

function geoUnavailableMessage() {
  switch (geoPlatform()) {
    case 'ios':
      return 'geo:Your location is unavailable. Check that Location Services is on in Settings → Privacy & Security.'
    case 'android-app':
    case 'android':
      return "geo:Your location is unavailable. Check that Location is turned on in your phone's quick settings."
    default:
      return 'geo:Your location is unavailable. On Windows, check Settings → Privacy & security → Location is on.'
  }
}

const GEO_URL = 'https://geocoding-api.open-meteo.com/v1/search'
const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast'
const AQI_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality'
const NOAA_ALERTS_URL = 'https://api.weather.gov/alerts/active'
const NWS_POINTS_URL = 'https://api.weather.gov/points'
const NWS_HEADERS = { 'User-Agent': 'AlekWeatherApp/1.0 (angelov6+alekweather@terpmail.umd.edu)' }

const OPEN_METEO_TIMEOUT_MS = 15000
const AQI_TIMEOUT_MS = 10000
const NWS_REQUEST_TIMEOUT_MS = 6000
const NWS_BUDGET_MS = 10000
const NWS_GRACE_MS = 2500
const RADAR_WAIT_MS = 3500
// Shorter waits while the launch screen is up: getting into the app beats holding it for
// NWS and radar, which merge in when they land (nwsLate, radarLate).
const NWS_GRACE_QUICK_MS = 1000
const RADAR_WAIT_QUICK_MS = 1500
export const RADAR_REFRESH_MS = 5 * 60 * 1000
const GEOCODE_TIMEOUT_MS = 8000

const NWS_ICON_TO_WMO = {
  skc: 0, wind_skc: 0, hot: 0, cold: 0,
  few: 1, wind_few: 1,
  sct: 2, wind_sct: 2,
  bkn: 3, wind_bkn: 3, ovc: 3, wind_ovc: 3,
  fog: 45, ice_fog: 48,
  haze: 3, dust: 3, smoke: 3,
  drizzle: 51,
  rain: 61,
  rain_showers: 80,
  rain_showers_hi: 80,  // _hi is high cloud cover, not heavier showers
  tsra_sct: 95, tsra: 95,
  tsra_hi: 95,
  snow: 71,
  snow_showers: 85, snow_showers_hi: 85,
  fzra: 67, sleet: 77, blizzard: 75,
  tornado: 99, hurricane: 99,
}

const NWS_ICON_PRIORITY = [
  'tornado', 'hurricane', 'tsra', 'tsra_sct', 'tsra_hi',
  'blizzard',
  'rain', 'rain_showers', 'rain_showers_hi',
  'snow', 'snow_showers', 'snow_showers_hi', 'fzra', 'sleet',
  'drizzle', 'ice_fog', 'fog', 'haze', 'dust', 'smoke',
  'ovc', 'wind_ovc', 'bkn', 'wind_bkn', 'sct', 'wind_sct',
  'few', 'wind_few', 'skc', 'wind_skc', 'hot', 'cold',
]

export function parseNWSIcon(iconUrl) {
  if (!iconUrl) return null
  try {
    // e.g. "/icons/land/day/tsra,80" or "/icons/land/day/ovc/tsra,60"
    const parts = new URL(iconUrl).pathname.split('/').filter(Boolean)
    const conditions = parts.slice(3).map(p => p.split(',')[0])
    for (const code of NWS_ICON_PRIORITY) {
      if (conditions.includes(code)) return code
    }
    return conditions[0] ?? null
  } catch {
    return null
  }
}

// Returns the icon code that ranks higher (more severe) in NWS_ICON_PRIORITY.
export function pickMoreSevere(a, b) {
  if (!b) return a
  const ia = NWS_ICON_PRIORITY.indexOf(a), ib = NWS_ICON_PRIORITY.indexOf(b)
  if (ia === -1) return b
  if (ib === -1) return a
  return ia <= ib ? a : b
}

// NWS wind direction (cardinal) → degrees
const CARDINAL_TO_DEG = {
  N: 0, NNE: 22, NE: 45, ENE: 68,
  E: 90, ESE: 112, SE: 135, SSE: 157,
  S: 180, SSW: 203, SW: 225, WSW: 248,
  W: 270, WNW: 293, NW: 315, NNW: 338,
}

// "10 to 15 mph" → 15  (take the higher bound)
export function parseWindMph(str) {
  if (!str) return null
  const nums = str.match(/\d+/g)
  return nums ? Math.max(...nums.map(Number)) : null
}

// Convert a NWS startTime ISO string to a local "YYYY-MM-DDTHH:00" key.
export function nwsLocalKey(isoString, timezone) {
  return new Date(isoString)
    .toLocaleString('sv', { timeZone: timezone })
    .replace(' ', 'T')
    .slice(0, 13) + ':00'
}

function currentHourKey(timezone) {
  const local = new Date().toLocaleString('sv', { timeZone: timezone })
  return `${local.slice(0, 10)}T${local.slice(11, 13)}:00`
}

// Far out, the NWS forecasts in 6-hour blocks. It also merges equal neighboring hours, so
// one long span may only be a calm night: the blocks start past the last hourly stretch.
const BLOCK_SPAN_HOURS = 6
const HOURLY_SPAN_HOURS = 2
// Fewer fine hours in a row than this are a sliver between blocks, not hourly forecasting.
const HOURLY_RUN_HOURS = 3

const FIELD_ELEMENTS = {
  temperature_2m:            ['temperature'],
  apparent_temperature:      ['apparentTemperature', 'heatIndex', 'windChill'],
  relative_humidity_2m:      ['relativeHumidity'],
  wind_speed_10m:            ['windSpeed'],
  wind_direction_10m:        ['windDirection'],
  wind_gusts_10m:            ['windGust'],
  visibility:                ['visibility'],
  precipitation_probability: ['probabilityOfPrecipitation'],
  weather_code:              ['weather', 'skyCover'],
}

// The finest span covering each hour across a field's backing elements.
function fieldSpans(grid, elements, timezone) {
  const out = new Map()
  for (const element of elements) {
    for (const [key, span] of gridHourlySpans(grid[element], timezone)) {
      const best = out.get(key)
      if (best == null || span < best) out.set(key, span)
    }
  }
  return out
}

function lastHourlyKey(spans) {
  let last = null
  let run = 0
  for (const [key, span] of spans) {
    run = span <= HOURLY_SPAN_HOURS ? run + 1 : 0
    if (run >= HOURLY_RUN_HOURS) last = key
  }
  return last
}

// Per field, the local hour where NWS block forecasting begins, or null if it never does.
export function nwsFieldHorizons(grid, timezone) {
  const now = currentHourKey(timezone)
  const out = {}
  for (const [field, elements] of Object.entries(FIELD_ELEMENTS)) {
    const spans = [...fieldSpans(grid, elements, timezone)].sort(([a], [b]) => (a < b ? -1 : 1))
    const lastHourly = lastHourlyKey(spans)
    const block = spans.find(([key, span]) =>
      key >= now && span >= BLOCK_SPAN_HOURS && (lastHourly == null || key > lastHourly))
    out[field] = block?.[0] ?? null
  }
  return out
}

function nwsCovers(horizons, field, key) {
  if (!horizons) return true
  const horizon = horizons[field]
  return horizon == null || key < horizon
}

function mergeNWSHourly(hourly, periods, timezone, horizons) {
  const lookup = new Map()
  for (const period of periods) {
    const key = nwsLocalKey(period.startTime, timezone)
    const iconCode = parseNWSIcon(period.icon)
    lookup.set(key, {
      wmoCode:  iconCode != null ? (NWS_ICON_TO_WMO[iconCode] ?? 3) : null,
      prob:     period.probabilityOfPrecipitation?.value ?? null,
      temp:     period.temperature ?? null,           // already °F
      windSpd:  parseWindMph(period.windSpeed),       // mph
      windDir:  CARDINAL_TO_DEG[period.windDirection] ?? null,
      humidity: period.relativeHumidity?.value ?? null,
      isDay:    period.isDaytime != null ? (period.isDaytime ? 1 : 0) : null,
    })
  }
  for (let i = 0; i < hourly.time.length; i++) {
    const key = hourly.time[i].slice(0, 13) + ':00'
    const nws = lookup.get(key)
    if (!nws) continue
    const put = (field, value) => {
      if (value != null && hourly[field] && nwsCovers(horizons, field, key)) hourly[field][i] = value
    }
    put('weather_code',              nws.wmoCode)
    put('precipitation_probability', nws.prob)
    put('temperature_2m',            nws.temp)
    put('wind_speed_10m',            nws.windSpd)
    put('wind_direction_10m',        nws.windDir)
    put('relative_humidity_2m',      nws.humidity)
    // No horizon: day and night are astronomy, exact at any range.
    if (nws.isDay != null) hourly.is_day[i] = nws.isDay
  }
}

function nwsGridMaps(grid, timezone) {
  return {
    feels: gridHourly(grid.apparentTemperature, timezone),
    heat:  gridHourly(grid.heatIndex, timezone),
    chill: gridHourly(grid.windChill, timezone),
    gust:  gridHourly(grid.windGust, timezone),
    vis:   gridHourly(grid.visibility, timezone),
    sky:   gridHourly(grid.skyCover, timezone),
    dew:   gridHourly(grid.dewpoint, timezone),
    qpf:   gridHourlyAccum(grid.quantitativePrecipitation, timezone),
  }
}

function mergeNWSGridHourly(hourly, maps, horizons) {
  for (let i = 0; i < hourly.time.length; i++) {
    const key = hourly.time[i].slice(0, 13) + ':00'
    const put = (field, value) => {
      if (value != null && hourly[field] && nwsCovers(horizons, field, key)) hourly[field][i] = value
    }
    put('apparent_temperature', maps.feels.get(key) ?? maps.heat.get(key) ?? maps.chill.get(key))
    put('wind_gusts_10m', maps.gust.get(key))
    put('visibility', maps.vis.get(key))
  }
}

const NWS_DAY_START_HOUR = 6

function nextDate(date) {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

function inNWSForecastDay(slotTime, date) {
  const hour = Number(slotTime.slice(11, 13))
  if (slotTime.startsWith(date)) return hour >= NWS_DAY_START_HOUR
  return hour < NWS_DAY_START_HOUR && slotTime.startsWith(nextDate(date))
}

// WMO code severity for finding the worst condition in a day, by what the code means
// rather than its number. Keep in step with wmoSeverity in NwsForecast.kt.
const WMO_SEVERITY = [
  [8, [95, 96, 99]],         // thunderstorm
  [7, [75, 86]],             // heavy snow, blizzard
  [6, [56, 57, 66, 67]],     // freezing rain or drizzle
  [5, [65, 82]],             // heavy rain
  [4, [71, 73, 77, 85]],     // snow, sleet
  [3, [61, 63, 80, 81]],     // rain, showers
  [2, [51, 53, 55]],         // drizzle
  [1, [45, 48]],             // fog
]
function wmoSeverity(code) {
  return WMO_SEVERITY.find(([, codes]) => codes.includes(code))?.[0] ?? 0
}

function alignDailyWithHourly(daily, hourly, minutely, current, timezone, nwsDailyMerged, codeHorizon) {
  const nowLocal = new Date().toLocaleString('sv', { timeZone: timezone })
  const currentSlot = `${nowLocal.slice(0, 10)}T${nowLocal.slice(11, 13)}:00`

  for (let i = 0; i < daily.time.length; i++) {
    const date = daily.time[i]
    if (codeHorizon != null && date >= codeHorizon.slice(0, 10)) break
    let maxProb = null
    let peakCode = null
    let peakSev = -1
    for (let j = 0; j < hourly.time.length; j++) {
      const slotTime = hourly.time[j]
      if (!inNWSForecastDay(slotTime, date)) continue
      if (slotTime < currentSlot) continue  // skip past hours

      const rawCode = hourly.weather_code?.[j]
      if (rawCode == null) continue

      const code = nowcastHourlyCode(rawCode, minutely, slotTime, current)

      const p = hourly.precipitation_probability?.[j] ?? null
      if (p != null) maxProb = maxProb == null ? p : Math.max(maxProb, p)

      const sev = wmoSeverity(code)
      if (sev > peakSev) { peakSev = sev; peakCode = code }
    }
    if (!nwsDailyMerged && maxProb != null) daily.precipitation_probability_max[i] = maxProb
    if (peakCode != null) daily.weather_code[i] = peakCode
  }
}

function mergeNWSDaily(daily, periods, timezone) {
  // Group day/night periods by calendar date
  const dayMap = new Map()
  for (const period of periods) {
    const date = new Date(period.startTime)
      .toLocaleString('sv', { timeZone: timezone })
      .slice(0, 10)
    if (!dayMap.has(date)) dayMap.set(date, {})
    const entry = dayMap.get(date)
    if (period.isDaytime) entry.day = period
    else entry.night = period
  }

  for (let i = 0; i < daily.time.length; i++) {
    const entry = dayMap.get(daily.time[i])
    if (!entry) continue
    const { day, night } = entry

    // Weather code: pick the more severe icon between day and night
    const dayIcon   = parseNWSIcon(day?.icon)
    const nightIcon = parseNWSIcon(night?.icon)
    const best = pickMoreSevere(dayIcon, nightIcon)
    if (best != null) daily.weather_code[i] = NWS_ICON_TO_WMO[best] ?? 3

    // Hi/lo: daytime period = high, nighttime = low
    if (day?.temperature   != null) daily.temperature_2m_max[i] = day.temperature
    if (night?.temperature != null) daily.temperature_2m_min[i] = night.temperature

    // Max precipitation probability across day + night
    const dp = day?.probabilityOfPrecipitation?.value ?? null
    const np = night?.probabilityOfPrecipitation?.value ?? null
    if (dp != null || np != null)
      daily.precipitation_probability_max[i] = Math.max(dp ?? 0, np ?? 0)
  }
}

function deriveDailyFromNWS(daily, hourly, maps) {
  for (let i = 0; i < daily.time.length; i++) {
    const date = daily.time[i]
    let hours = 0, covered = 0, total = 0, windMax = null
    for (let j = 0; j < hourly.time.length; j++) {
      if (!hourly.time[j].startsWith(date)) continue
      hours++
      const q = maps.qpf.get(hourly.time[j].slice(0, 13) + ':00')
      if (q != null) { total += q; covered++ }
      const w = hourly.wind_speed_10m?.[j]
      if (w != null) windMax = windMax == null ? w : Math.max(windMax, w)
    }
    if (hours > 0 && covered === hours && daily.precipitation_sum)
      daily.precipitation_sum[i] = Math.round(total * 100) / 100
    if (windMax != null && daily.wind_speed_10m_max)
      daily.wind_speed_10m_max[i] = windMax
  }
}

export function dedupeAlerts(features) {
  const superseded = new Set()
  for (const f of features) {
    for (const ref of f.properties?.references ?? []) {
      if (ref.identifier) superseded.add(ref.identifier)
    }
  }
  const sorted = [...features].sort((a, b) =>
    new Date(b.properties?.sent ?? 0) - new Date(a.properties?.sent ?? 0)
  )
  const seen = new Set()
  return sorted.filter(f => {
    const p = f.properties ?? {}
    if (superseded.has(p.id) || superseded.has(f.id)) return false
    const key = `${p.event}|${p.areaDesc}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

const LEVEL_RANK    = { Warning: 3, Watch: 2, Advisory: 1, Statement: 0 }
const SEVERITY_RANK = { Extreme: 4, Severe: 3, Moderate: 2, Minor: 1, Unknown: 0 }

function hazardFamily(event = '') {
  return event.replace(/\s+(Warning|Watch|Advisory|Statement)$/i, '').toLowerCase()
}

function alertUrgency(p = {}) {
  const level = Object.keys(LEVEL_RANK).find(s => p.event?.endsWith(s))
  return [
    level ? LEVEL_RANK[level] : 0,
    SEVERITY_RANK[p.severity] ?? 0,
    new Date(p.sent ?? 0).getTime(),
  ]
}

export function collapseAlerts(features) {
  const byHazard = new Map()
  for (const f of features) {
    const key = hazardFamily(f.properties?.event)
    const current = byHazard.get(key)
    if (!current) { byHazard.set(key, f); continue }
    const a = alertUrgency(f.properties)
    const b = alertUrgency(current.properties)
    for (let i = 0; i < a.length; i++) {
      if (a[i] === b[i]) continue
      if (a[i] > b[i]) byHazard.set(key, f)
      break
    }
  }
  return [...byHazard.values()]
}

const MAX_STATION_KM = 16

export function distanceKm(lat1, lon1, lat2, lon2) {
  const x = (lon2 - lon1) * Math.cos(((lat1 + lat2) / 2) * Math.PI / 180)
  const y = lat2 - lat1
  return Math.sqrt(x * x + y * y) * 111.32
}

const MAX_OBS_AGE_MIN = { thunder: 25, precip: 45, fog: 75 }

function classifyObs(obs, allowThunder) {
  const pw = obs.presentWeather ?? []
  const has = (w) => pw.some(x => x.weather?.includes(w))
  const intensityOf = (w) => pw.find(x => x.weather?.includes(w))?.intensity
  if (allowThunder && has('thunder')) return 95
  if (has('freezing_rain') || has('freezing_drizzle')) return 67
  if (has('snow')) {
    const i = intensityOf('snow')
    return i === 'heavy' ? 75 : i === 'light' ? 71 : 73
  }
  if (has('rain')) {
    const i = intensityOf('rain')
    return i === 'heavy' ? 65 : i === 'light' ? 61 : 63
  }
  if (has('drizzle')) return 53
  if (has('fog')) return 45

  // presentWeather is often empty; fall back to the text summary.
  const txt = (obs.textDescription ?? '').toLowerCase()
  if (allowThunder && txt.includes('thunderstorm')) return 95
  if (txt.includes('freezing')) return 67
  if (txt.includes('snow')) return txt.includes('heavy') ? 75 : txt.includes('light') ? 71 : 73
  if (txt.includes('rain') || txt.includes('shower')) return txt.includes('heavy') ? 65 : txt.includes('light') ? 61 : 63
  if (txt.includes('drizzle')) return 53
  if (txt.includes('fog') || txt.includes('mist')) return 45
  return null
}

export function obsToWmoCode(obs) {
  if (!obs?.timestamp) return null
  const ageMin = (Date.now() - new Date(obs.timestamp).getTime()) / 60000
  if (!(ageMin >= 0)) return null

  const code = classifyObs(obs, ageMin <= MAX_OBS_AGE_MIN.thunder)
  if (code == null) return null

  const limit = code === 45 ? MAX_OBS_AGE_MIN.fog : MAX_OBS_AGE_MIN.precip
  return ageMin <= limit ? code : null
}

export function obsIsDry(obs) {
  if (!obs?.timestamp) return false
  const ageMin = (Date.now() - new Date(obs.timestamp).getTime()) / 60000
  if (!(ageMin >= 0) || ageMin > MAX_OBS_AGE_MIN.fog) return false
  if (!obs.textDescription && !(obs.presentWeather?.length)) return false // reported nothing at all
  return classifyObs(obs, true) == null
}

function stampCurrentFromNWS(data, maps) {
  if (!data.current) return
  const hourKey = currentHourKey(data.timezone)
  const idx = data.hourly?.time?.indexOf(hourKey) ?? -1
  if (idx === -1) return
  const hourly = data.hourly
  data.current.forecast_hour_code = hourly.weather_code?.[idx] ?? null
  data.current.forecast_hour_pop  = hourly.precipitation_probability?.[idx] ?? null

  const put = (field, value) => { if (value != null) data.current[field] = value }
  put('temperature_2m',       hourly.temperature_2m?.[idx])
  put('apparent_temperature', hourly.apparent_temperature?.[idx])
  put('relative_humidity_2m', hourly.relative_humidity_2m?.[idx])
  put('wind_speed_10m',       hourly.wind_speed_10m?.[idx])
  put('wind_direction_10m',   hourly.wind_direction_10m?.[idx])
  put('wind_gusts_10m',       hourly.wind_gusts_10m?.[idx])
  put('visibility',           hourly.visibility?.[idx])
  put('is_day',               hourly.is_day?.[idx])
  if (maps) {
    put('dew_point_2m', maps.dew.get(hourKey))
    put('cloud_cover',  maps.sky.get(hourKey))
  }
}

const FORECAST_POP_FLOOR = 60

export function preferForecastHour(data) {
  const c = data.current
  if (!c || !c.nws_hourly) return             // non-US: no authoritative overlay
  if (c.weather_code_confirmed) return        // a station already measured this
  const code = c.forecast_hour_code
  if (code == null || precipTier(code) === 0) return
  if (precipTier(c.weather_code ?? -1) > 0) return   // model already says precip
  if ((c.forecast_hour_pop ?? 0) < FORECAST_POP_FLOOR) return
  c.model_weather_code = c.weather_code
  c.weather_code = code
  c.weather_code_confirmed = true
  c.weather_code_source = 'forecast'
}

export function confirmCurrentCode(data, alerts) {
  const now = new Date()
  const warning = alerts.find(a => {
    const p = a.properties ?? {}
    if (p.severity !== 'Severe' && p.severity !== 'Extreme') return false
    if (!/warning/i.test(p.event ?? '')) return false
    const started    = !p.onset   || new Date(p.onset) <= now
    const notExpired = !p.expires || new Date(p.expires) > now
    return started && notExpired
  })
  if (!warning) return

  if (/thunderstorm/i.test(warning.properties?.event ?? '')) {
    data.current.severe_storm = true
  }

  const hourCode = data.current?.forecast_hour_code ?? null
  const currentCode = data.current?.weather_code
  const best = precipTier(hourCode ?? -1) >= precipTier(currentCode ?? -1) ? hourCode : currentCode
  if (best != null && precipTier(best) > 0) {
    data.current.weather_code = best
    data.current.weather_code_confirmed = true
    data.current.weather_code_source = 'warning'
    return
  }

  const rate = livePrecipRate(data.current, data.minutely_15) ?? 0
  if (rate >= 0.004) { // TRACE in weatherCodes.js
    const event = warning.properties?.event ?? ''
    data.current.weather_code = /thunderstorm/i.test(event) ? 95
      : /freezing (rain|drizzle)|ice storm/i.test(event) ? 67
      : /snow|blizzard|winter/i.test(event) ? 75
      : 65
    data.current.weather_code_confirmed = true
    data.current.weather_code_source = 'warning'
  }
}

const PARAMS = [
  'current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,dew_point_2m,uv_index,visibility,snow_depth',
  'hourly=temperature_2m,apparent_temperature,precipitation_probability,weather_code,is_day,uv_index,wind_speed_10m,wind_direction_10m,wind_gusts_10m,relative_humidity_2m,pressure_msl,visibility,snowfall,precipitation,cape,snow_depth,soil_temperature_0cm',
  'daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,uv_index_max,wind_speed_10m_max,sunrise,sunset,snowfall_sum',
  'minutely_15=precipitation',
  'temperature_unit=fahrenheit',
  'wind_speed_unit=mph',
  'precipitation_unit=inch',
  'timezone=auto',
  'forecast_days=10',
  'past_days=1',
].join('&')

const LITE_PARAMS = [
  'current=temperature_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover',
  'hourly=temperature_2m,precipitation_probability,weather_code,is_day',
  'minutely_15=precipitation',
  'temperature_unit=fahrenheit',
  'wind_speed_unit=mph',
  'precipitation_unit=inch',
  'timezone=auto',
  'forecast_days=2',
].join('&')

const AQI_PARAMS = [
  'current=us_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,aerosol_optical_depth',
  'hourly=us_aqi,pm2_5',
  'timezone=auto',
  'forecast_days=5',
].join('&')

async function startNwsChain(loc, key, nwsFetch, lite) {
  const cached = cachedNwsPoint(key)
  let point = cached?.point ?? null
  if (cached === undefined) {
    try {
      const res = await nwsFetch(`${NWS_POINTS_URL}/${key}`)
      if (res.status === 404) {
        rememberNwsPoint(key, null) // outside NWS coverage
      } else if (res.ok) {
        const p = (await res.json()).properties ?? {}
        point = {
          forecastHourly: p.forecastHourly ?? null,
          forecast: p.forecast ?? null,
          forecastGridData: p.forecastGridData ?? null,
          observationStations: p.observationStations ?? null,
        }
        rememberNwsPoint(key, point)
      }
    } catch { /* no NWS this load */ }
  }
  if (!point) return null

  const settle = (p) => p.then(
    (value) => ({ status: 'fulfilled', value }),
    (reason) => ({ status: 'rejected', reason }),
  )
  const skipped = { status: 'rejected', reason: null }
  const forecasts = Promise.all([
    point.forecastHourly ? settle(nwsFetch(point.forecastHourly)) : skipped,
    point.forecast && !lite ? settle(nwsFetch(point.forecast)) : skipped, // daily only
    point.forecastGridData ? settle(nwsFetch(point.forecastGridData)) : skipped,
  ]).then((results) => {
    if (cached && results.some((r) => r.value?.status === 404)) forgetNwsPoint(key)
    return results
  })
  const obs = walkStations(loc, key, point, cached?.stations, nwsFetch)
    .catch(() => ({ obs: null, dry: false }))
  return { forecasts, obs }
}

async function walkStations(loc, key, point, known, nwsFetch) {
  let dry = false
  let ids = Array.isArray(known) ? known : null
  if (!ids) {
    const stationsUrl = point.observationStations
    if (!stationsUrl) return { obs: null, dry }
    const sRes = await nwsFetch(`${stationsUrl}?limit=8`)
    if (!sRes.ok) return { obs: null, dry }
    const stations = (await sRes.json()).features ?? []
    ids = []
    for (const s of stations) {
      const id = s.properties?.stationIdentifier
      if (!id) continue
      const [sLon, sLat] = s.geometry?.coordinates ?? []
      if (sLat == null || sLon == null) continue
      if (distanceKm(loc.latitude, loc.longitude, sLat, sLon) > MAX_STATION_KM) continue
      ids.push(id)
    }
    rememberNwsStations(key, ids)
  }
  const reports = ids.map((id) =>
    nwsFetch(`https://api.weather.gov/stations/${id}/observations/latest`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.properties ?? null)
      .catch(() => null))
  for (const report of reports) {
    const obs = await report
    if (!obs) continue // no answer: try the next station
    if (obsToWmoCode(obs) != null) return { obs, dry }
    if (obsIsDry(obs)) dry = true
  }
  return { obs: null, dry }
}

export async function loadForecast(loc, { lite = false, quick = false } = {}) {
  assertOpenMeteoQuota()
  const radarPromise = sampleRadar(loc.latitude, loc.longitude)
  const radarWaitUntil = Date.now() + (quick ? RADAR_WAIT_QUICK_MS : RADAR_WAIT_MS)
  // One budget for every NWS request in this load; each also has its own limit.
  const nwsBudget = AbortSignal.timeout(NWS_BUDGET_MS)
  const nwsFetch = (url) => fetchWithin(url, NWS_REQUEST_TIMEOUT_MS, { headers: NWS_HEADERS, signal: nwsBudget })
  const point = `${loc.latitude.toFixed(4)},${loc.longitude.toFixed(4)}`
  const nwsChain = startNwsChain(loc, point, nwsFetch, lite)
  const nwsAlerts = nwsFetch(`${NOAA_ALERTS_URL}?point=${point}`)
    .then(async (res) => (res.ok ? (await res.json()).features ?? [] : []))
    .catch(() => [])
  const worldAlerts = hasWorldAlerts(loc)
    ? fetchWorldAlerts(loc, (url) => fetchWithin(url, NWS_REQUEST_TIMEOUT_MS))
    : Promise.resolve([])
  const alertsPromise = Promise.all([nwsAlerts, worldAlerts])
    .then(([us, world]) => collapseAlerts(dedupeAlerts([...us, ...world])))
    .catch(() => [])
  const aqiPending = (lite
    ? Promise.reject(new Error('air quality not requested'))
    : fetchWithin(`${AQI_URL}?latitude=${loc.latitude}&longitude=${loc.longitude}&${AQI_PARAMS}`, AQI_TIMEOUT_MS)
  ).then((value) => ({ status: 'fulfilled', value }), (reason) => ({ status: 'rejected', reason }))

  const weatherRes = await fetchWithin(`${WEATHER_URL}?latitude=${loc.latitude}&longitude=${loc.longitude}&${lite ? LITE_PARAMS : PARAMS}`, OPEN_METEO_TIMEOUT_MS)
  if (weatherRes.status === 429) await noteOpenMeteo429(weatherRes)
  if (!weatherRes.ok) {
    const err = new Error(`Open-Meteo forecast returned ${weatherRes.status}`)
    err.status = weatherRes.status
    throw err
  }
  const data = await weatherRes.json()

  // Slice daily from today so existing components are unaffected.
  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: data.timezone })
  const todayIdx = data.daily?.time.indexOf(todayStr) ?? -1
  const start = todayIdx > 0 ? todayIdx : 0
  data.yesterday = start > 0 ? {
    date: data.daily.time[start - 1],
    max: data.daily.temperature_2m_max?.[start - 1] ?? null,
    min: data.daily.temperature_2m_min?.[start - 1] ?? null,
  } : null
  if (start > 0) {
    data.daily = Object.fromEntries(
      Object.entries(data.daily).map(([k, v]) => [k, Array.isArray(v) ? v.slice(start) : v])
    )
  }

  reconcileDryCodes(data)

  let reading = data
  let alertFeatures = []
  let nwsLate = null
  if (lite) {
    alertFeatures = (await overlayNws(data, nwsChain, alertsPromise)).alertFeatures
  } else {
    const overlaid = structuredClone(data)
    const overlay = overlayNws(overlaid, nwsChain, alertsPromise)
    const GRACE = Symbol('grace')
    let graceTimer = 0
    const first = await Promise.race([
      overlay,
      new Promise(resolve => { graceTimer = setTimeout(() => resolve(GRACE), quick ? NWS_GRACE_QUICK_MS : NWS_GRACE_MS) }),
    ])
    clearTimeout(graceTimer)
    if (first === GRACE) {
      confirmCurrentCode(data, [])
      nwsLate = overlay.then(({ alertFeatures: late, merged }) =>
        (merged || late.length ? { data: overlaid, alertFeatures: late } : null))
    } else {
      reading = overlaid
      alertFeatures = first.alertFeatures
    }
  }

  const LATE = Symbol('late')
  const waitLeft = Math.max(0, radarWaitUntil - Date.now())
  let timer = 0
  const obs = await Promise.race([
    radarPromise,
    new Promise(resolve => { timer = setTimeout(() => resolve(LATE), waitLeft) }),
  ])
  clearTimeout(timer)
  const late = obs === LATE
  applyRadar(reading, late ? { source: 'pending', sampledAt: Date.now() } : obs)

  return { data: reading, alertFeatures, aqiPending, radarLate: late ? radarPromise : null, nwsLate }
}

async function overlayNws(data, nwsChain, alertsPromise) {
  const [nws, alertFeatures] = await Promise.all([nwsChain, alertsPromise])
  let merged = false
  if (nws) {
    merged = true
    try {
      const [nwsHourlyRes, nwsForecastRes, nwsGridRes] = await nws.forecasts
      let gridMaps = null, horizons = null
      if (nwsGridRes.status === 'fulfilled' && nwsGridRes.value.ok) {
        const d = await nwsGridRes.value.json()
        if (d.properties) {
          gridMaps = nwsGridMaps(d.properties, data.timezone)
          horizons = nwsFieldHorizons(d.properties, data.timezone)
        }
      }

      let nwsHourlyMerged = false
      if (nwsHourlyRes.status === 'fulfilled' && nwsHourlyRes.value.ok) {
        const d = await nwsHourlyRes.value.json()
        mergeNWSHourly(data.hourly, d.properties?.periods ?? [], data.timezone, horizons)
        nwsHourlyMerged = true
        if (data.current && nwsCovers(horizons, 'weather_code', currentHourKey(data.timezone))) {
          data.current.nws_hourly = true
        }
      }
      if (gridMaps) mergeNWSGridHourly(data.hourly, gridMaps, horizons)

      if (nwsHourlyMerged || gridMaps) stampCurrentFromNWS(data, gridMaps)

      let nwsDailyMerged = false
      if (data.daily && nwsForecastRes.status === 'fulfilled' && nwsForecastRes.value.ok) {
        const d = await nwsForecastRes.value.json()
        mergeNWSDaily(data.daily, d.properties?.periods ?? [], data.timezone)
        nwsDailyMerged = true
      }
      if (data.daily && nwsHourlyMerged) {
        alignDailyWithHourly(data.daily, data.hourly, data.minutely_15, data.current,
                             data.timezone, nwsDailyMerged, horizons?.weather_code)
      }
      if (data.daily && gridMaps) deriveDailyFromNWS(data.daily, data.hourly, gridMaps)

      // Credited in the source note under the phone forecast (SourceNote).
      if (data.current && (nwsHourlyMerged || nwsDailyMerged || gridMaps)) data.current.nws_forecast = true

      const { obs, dry } = await nws.obs
      const obsCode = obsToWmoCode(obs)
      if (obsCode != null) {
        data.current.weather_code = obsCode
        data.current.weather_code_confirmed = true
        data.current.weather_code_source = 'station'
        data.current.station_id = obs.stationId ?? obs.station?.split('/').pop() ?? null
        data.current.station_name = obs.stationName ?? null
      }

      if (!dry) preferForecastHour(data)
    } catch { /* non-fatal */ }
  }
  reconcileDryCodes(data)
  confirmCurrentCode(data, alertFeatures)
  return { alertFeatures, merged }
}

export function applyRadar(data, obs) {
  const cur = data.current
  // Undo an earlier clear-sky swap first, so a new sample or a new Sensitivity
  // judges the forecast's own code rather than the radar's last word.
  if (cur?.radar_base) {
    Object.assign(cur, cur.radar_base)
    delete cur.radar_base
  }
  // Precipitation that only a forecast vouches for: what the radar sees overhead
  // may overrule it even when it can't make a full call (radarVerdict).
  const source = cur?.weather_code_source
  const forecastPrecip = !!cur && precipTier(cur.weather_code ?? -1) > 0 && source !== 'station' && source !== 'warning'
  const v = radarVerdict(obs, { snowy: precipIsSnow(cur), forecastPrecip })
  data.radar = obs ?? data.radar ?? null
  data.radarClear = v.clear
  if (cur) {
    cur.radar_dbz = v.dbz
    cur.radar_trend = v.trend
    cur.radar_reason = v.reason
  }

  if (v.clear === true && cur?.weather_code_source === 'forecast') {
    cur.radar_base = {
      weather_code: cur.weather_code,
      weather_code_confirmed: cur.weather_code_confirmed,
      weather_code_source: cur.weather_code_source,
    }
    cur.weather_code = cur.model_weather_code
    cur.weather_code_confirmed = false
    cur.weather_code_source = null
  }
  return data
}

// applyRadar on a copy, for a reading already in React state.
export function withRadar(data, obs) {
  if (!data) return data
  return applyRadar({ ...data, current: data.current ? { ...data.current } : data.current }, obs)
}

const READING_PREFIX = 'alek-weather-reading:'
const READINGS_INDEX_KEY = 'alek-weather-readings-index' // [{ key, updated }], newest first
const SHARED_READINGS_KEY = 'alek-weather-readings'
const LEGACY_READING_KEY = 'alek-weather-last-reading'
const MAX_READINGS = 5
const LAST_READING_MAX_AGE_MS = 24 * 60 * 60 * 1000

const readingKey = (loc) => `${loc.latitude.toFixed(2)},${loc.longitude.toFixed(2)}`

function readIndex() {
  try {
    const index = JSON.parse(localStorage.getItem(READINGS_INDEX_KEY) ?? 'null')
    if (Array.isArray(index)) return index.filter((e) => typeof e?.key === 'string')
  } catch { /* corrupt index reads as empty */ }
  return []
}

// Moves readings out of the older shared stores into a key each, once.
function migrateReadings() {
  let old
  try {
    old = JSON.parse(localStorage.getItem(SHARED_READINGS_KEY) ?? 'null')
    if (!old || typeof old !== 'object') {
      const legacy = JSON.parse(localStorage.getItem(LEGACY_READING_KEY) ?? 'null')
      old = legacy?.weather && legacy.location ? { [readingKey(legacy.location)]: legacy } : null
    }
  } catch { old = null }
  if (!old) return
  try { localStorage.removeItem(SHARED_READINGS_KEY) } catch { /* storage off */ }
  try { localStorage.removeItem(LEGACY_READING_KEY) } catch { /* storage off */ }
  Object.values(old)
    .filter((r) => r?.weather && r.location)
    .sort((a, b) => (a.updated ?? 0) - (b.updated ?? 0)) // oldest first, so the newest ends up first
    .forEach(storeReading)
}

function storeReading(reading) {
  const key = readingKey(reading.location)
  const json = JSON.stringify(reading)
  let index = [{ key, updated: reading.updated ?? 0 }, ...readIndex().filter((e) => e.key !== key)]
  const drop = (entries) => entries.forEach((e) => {
    try { localStorage.removeItem(READING_PREFIX + e.key) } catch { /* storage off */ }
  })
  drop(index.slice(MAX_READINGS))
  index = index.slice(0, MAX_READINGS)
  for (;;) {
    try {
      localStorage.setItem(READING_PREFIX + key, json)
      break
    } catch {
      // Quota: make room by dropping the oldest other place, if there is one.
      if (index.length <= 1) return
      drop(index.slice(-1))
      index = index.slice(0, -1)
    }
  }
  try { localStorage.setItem(READINGS_INDEX_KEY, JSON.stringify(index)) } catch { /* the reading is in; the index catches up next time */ }
}

function loadLastReading(loc) {
  if (!loc) return null
  try {
    migrateReadings()
    const r = JSON.parse(localStorage.getItem(READING_PREFIX + readingKey(loc)) ?? 'null')
    if (!r?.weather || !r.location) return null
    if (!(Date.now() - r.updated < LAST_READING_MAX_AGE_MS)) return null
    return r
  } catch { return null }
}

export function useWeather(initialCity = null) {
  const [cached] = useState(() => loadLastReading(initialCity))
  const [location, setLocation] = useState(cached ? initialCity : null)
  const [weather, setWeather] = useState(cached?.weather ?? null)
  const [airQuality, setAirQuality] = useState(cached?.airQuality ?? null)
  const [alerts, setAlerts] = useState(cached?.alerts ?? [])
  const [lastUpdated, setLastUpdated] = useState(cached ? new Date(cached.updated) : null)
  const [searchResults, setSearchResults] = useState([])
  const searchAbortRef = useRef(null)
  const [loading, setLoading] = useState(!!initialCity && !cached)
  const loadingRef = useRef(loading)
  useEffect(() => { loadingRef.current = loading }, [loading])

  const storedRef = useRef(cached ? { weather: cached.weather, airQuality: cached.airQuality ?? null } : null)
  useEffect(() => {
    if (!weather || !location || !lastUpdated) return
    const last = storedRef.current
    if (last && last.weather === weather && last.airQuality === airQuality) return
    storedRef.current = { weather, airQuality }
    storeReading({ location, weather, alerts, airQuality, updated: lastUpdated.getTime() })
  }, [weather, airQuality]) // eslint-disable-line react-hooks/exhaustive-deps
  const [error, setError] = useState(null)
  const geoActiveRef = useRef(false)
  const fetchIdRef = useRef(0)

  const radarAt = weather?.radar?.sampledAt ?? 0
  useEffect(() => {
    if (!weather || !location) return
    let cancelled = false
    let timer = 0
    const due = () => Date.now() - radarAt >= RADAR_REFRESH_MS
    const run = async () => {
      if (cancelled || document.visibilityState !== 'visible' || loadingRef.current) return
      const id = fetchIdRef.current
      const obs = await sampleRadar(location.latitude, location.longitude)
      if (cancelled || id !== fetchIdRef.current) return
      if (obs) setWeather(w => (w ? withRadar(w, obs) : w))
      else timer = setTimeout(run, RADAR_REFRESH_MS)
    }
    timer = setTimeout(run, Math.max(0, radarAt + RADAR_REFRESH_MS - Date.now()))
    const onVisible = () => { if (document.visibilityState === 'visible' && due()) run() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [radarAt, location, !weather]) // eslint-disable-line react-hooks/exhaustive-deps
  // The place whose forecast last failed, for the error card's Try again.
  const failedLocRef = useRef(null)

  const reset = useCallback(() => {
    fetchIdRef.current++
    geoActiveRef.current = false
    setLocation(null)
    setWeather(null)
    setAirQuality(null)
    setAlerts([])
    setLastUpdated(null)
    setSearchResults([])
    setLoading(false)
    setError(null)
  }, [])

  const restoreReading = useCallback((loc) => {
    const r = loadLastReading(loc)
    if (!r) return null
    fetchIdRef.current++ // whatever was in flight is for a reading we've left
    geoActiveRef.current = false
    storedRef.current = { weather: r.weather, airQuality: r.airQuality ?? null }
    setLocation(loc)
    setWeather(r.weather)
    setAirQuality(r.airQuality ?? null)
    setAlerts(r.alerts ?? [])
    setLastUpdated(new Date(r.updated))
    setLoading(false)
    setError(null)
    return r.updated
  }, [])

  const fetchWeather = useCallback(async (loc, { silent = false } = {}) => {
    if (silent && (loadingRef.current || geoActiveRef.current)) return
    if (!silent) loadingRef.current = true
    geoActiveRef.current = false
    const fetchId = ++fetchIdRef.current
    if (!silent) {
      setLoading(true)
      setError(null)
      setAirQuality(null)
      setAlerts([])
    }
    try {
      const quick = typeof document !== 'undefined' && !!document.getElementById('boot')
      const { data, alertFeatures, aqiPending, radarLate, nwsLate } = await loadForecast(loc, { quick })

      if (fetchIdRef.current !== fetchId) return
      setWeather(data)
      radarLate?.then((obs) => {
        if (obs && fetchIdRef.current === fetchId) setWeather(w => (w ? withRadar(w, obs) : w))
      })
      nwsLate?.then((late) => {
        if (!late || fetchIdRef.current !== fetchId) return
        setWeather(w => (w ? applyRadar(late.data, w.radar) : w))
        setAlerts(late.alertFeatures)
      })
      setLocation(loc)
      setLastUpdated(new Date())
      setAlerts(alertFeatures)
      setError(null)  // a silent refresh skips the clear up top; success clears it here
      // The reading is up; air quality fills its tile when it lands.
      if (!silent) {
        loadingRef.current = false
        setLoading(false)
      }

      // Not awaited: the caller hears the reading is up without waiting on air quality.
      aqiPending.then(async (aqiResult) => {
        if (aqiResult.status !== 'fulfilled' || !aqiResult.value.ok) return
        try {
          const aqiData = await aqiResult.value.json()
          if (fetchIdRef.current === fetchId && aqiData.current?.us_aqi != null)
            setAirQuality({ ...aqiData.current, hourly: aqiData.hourly ?? null })
        } catch { /* a garbled air quality reply just leaves the tile empty */ }
      })
      return true

    } catch (e) {
      console.error('Weather fetch failed:', e)
      if (fetchIdRef.current !== fetchId) return undefined
      if (!silent) {
        failedLocRef.current = loc
        setError(e?.status === 429
          ? 'quota:The forecast service has hit its request limit for now. Please try again later.'
          : 'Failed to fetch weather data. Please try again.')
      }
      // Resolves true once the reading is up, false if it failed, and undefined if a newer
      // load took over or a silent one was skipped.
      return false
    } finally {
      if (!silent && fetchIdRef.current === fetchId) setLoading(false)
    }
  }, [])

  const searchCity = useCallback(async (query) => {
    const trimmed = query.trim()
    if (!trimmed) { setSearchResults([]); return }
    searchAbortRef.current?.abort()
    searchAbortRef.current = new AbortController()
    try {
      const res = await fetch(
        `${GEO_URL}?name=${encodeURIComponent(trimmed)}&count=6&language=en&format=json`,
        { signal: deadline(GEOCODE_TIMEOUT_MS, searchAbortRef.current.signal) }
      )
      if (!res.ok) throw new Error(`Geocoding returned ${res.status}`)
      const data = await res.json()
      setSearchResults(data.results ?? [])
    } catch (e) {
      if (e.name !== 'AbortError') setSearchResults([])
    }
  }, [])

  const selectCity = useCallback((city) => {
    setSearchResults([])
    fetchWeather({
      latitude: city.latitude,
      longitude: city.longitude,
      name: city.name,
      country: city.country_code,
      admin1: city.admin1 ?? '',
    })
  }, [fetchWeather])

  const locateMe = useCallback(async () => {
    if (!navigator.geolocation) { setError('Geolocation is not supported by your browser.'); return }

    if (navigator.permissions) {
      try {
        const perm = await navigator.permissions.query({ name: 'geolocation' })
        if (perm.state === 'denied') {
          setError(geoDeniedMessage())
          return
        }
      } catch {
        // Permissions API unavailable — fall through to getCurrentPosition
      }
    }

    setLoading(true)
    setError(null)
    geoActiveRef.current = true

    const watchdog = setTimeout(() => {
      if (!geoActiveRef.current) return
      geoActiveRef.current = false
      setError('geo:Timed out getting your location. Make sure location access is allowed and try again.')
      setLoading(false)
    }, 15000)

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        clearTimeout(watchdog)
        if (!geoActiveRef.current) return
        geoActiveRef.current = false
        const { latitude, longitude } = pos.coords
        let name = 'My Location', admin1 = '', country = '', country_code = ''
        try {
          const r = await fetchWithin(
            `https://api-bdc.io/data/reverse-geocode-client?latitude=${latitude.toFixed(2)}&longitude=${longitude.toFixed(2)}&localityLanguage=en`,
            GEOCODE_TIMEOUT_MS,
          )
          if (r.ok) {
            const d = await r.json()
            const admin = d.localityInfo?.administrative ?? []
            const adminName = admin.length ? admin[admin.length - 1]?.name : ''
            name = d.city || d.locality || adminName || d.principalSubdivision || 'My Location'
            admin1 = d.principalSubdivision || ''
            country = d.countryCode || ''
            country_code = d.countryCode || ''
          }
        } catch { /* fall through to defaults */ }
        fetchWeather({ latitude, longitude, name, country, country_code, admin1 })
      },
      (err) => {
        clearTimeout(watchdog)
        if (!geoActiveRef.current) return
        geoActiveRef.current = false
        const msg = err.code === 1
          ? geoDeniedMessage()
          : err.code === 2
            ? geoUnavailableMessage()
            : 'geo:Unable to determine your location. Please try again.'
        setError(msg)
        setLoading(false)
      },
      { timeout: 20000, maximumAge: 60000 }
    )
  }, [fetchWeather])

  const clearError = useCallback(() => setError(null), [])

  const retry = useCallback(() => {
    if (!failedLocRef.current) return
    clearOpenMeteoBlock()
    fetchWeather(failedLocRef.current)
  }, [fetchWeather])

  // Judge the radar sample already in hand again, after Sensitivity changes.
  const reapplyRadar = useCallback(() => {
    setWeather(w => (w?.radar ? withRadar(w, w.radar) : w))
  }, [])

  return {
    location, weather, airQuality, alerts, lastUpdated, searchResults, loading, error,
    searchCity, selectCity, locateMe, setSearchResults, fetchWeather, restoreReading, reset, clearError, retry,
    reapplyRadar,
  }
}
