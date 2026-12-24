// How each source has done lately: what it forecast a day ahead, against what the nearest
// weather station then measured, hour by hour for 90 days: in 30, the
// best one is mostly luck. US only, since that's where the
// station reports are.
import { MAX_STATION_CLIMB_M, NWS_HEADERS } from '../hooks/useWeather'
import { fetchWithin } from './fetchTimeout'
import { AUTO_SOURCE, FORECAST_SOURCES } from './forecastSource'
import { cachedNwsPoint } from './nwsPoints'
import { assertOpenMeteoQuota } from './openMeteoQuota'
import { outvoted, WET_IN } from './rainCheck'

const PAST_URL = 'https://previous-runs-api.open-meteo.com/v1/forecast'
// Iowa State's archive of airport reports: a station's month in tens of KB, where the NWS sends megabytes.
const REPORTS_URL = 'https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py'
const TEMP = 'temperature_2m_previous_day1'
const RAIN = 'precipitation_previous_day1'
const REPORTS_TIMEOUT_MS = 15000
const PAST_TIMEOUT_MS = 30000 // this much of every model can take over ten seconds
const NAME_TIMEOUT_MS = 6000
const HOUR_MS = 3600000
export const SCORE_DAYS = 90
const MAX_STATIONS = 5
const OFF_HOUR_MS = 15 * 60000 // a report this near the hour stands for it
const MIN_HOURS = 720 // fewer than this is too little to go by
const MIN_WET_HOURS = 20
const MIN_CATCH = 0.5 // of the rain forecast, what a working gauge measures at least
const LIGHT_IN = 0.1 // light rain is under this in an hour
// Old NWS forecasts aren't kept anywhere the app can read. This is the blend its forecasters start from.
const NWS_STAND_IN = 'ncep_nbm_conus'
export const NEAR_F = 3 // a temperature this close was right
const LEAD = 0.1 // closer than this is a tie

const STORE_KEY = 'alek-weather-source-scores-v6'
const KEEP_MS = 3 * 24 * HOUR_MS // a few days hardly move it
const MAX_PLACES = 5

const MODELS = FORECAST_SOURCES.map(({ id, model }) => ({ id, model: model ?? NWS_STAND_IN }))

// The archive drops the K from the ids of the lower 48.
const archiveId = (id) => (/^K[A-Z0-9]{3}$/.test(id) ? id.slice(1) : id)

/**
 * The archive's CSV as { [its station id]: { latitude, longitude, elevation, temps, rain } },
 * `temps` (°F) and `rain` (inches in the hour before) by the hour in ms, from the report nearest it.
 */
export function readReports(csv) {
  const [head, ...lines] = csv.trim().split('\n')
  const at = Object.fromEntries(head.split(',').map((name, i) => [name.trim(), i]))
  if (at.valid == null || at.tmpf == null || at.p01i == null) return {}
  const out = {}
  for (const line of lines) {
    const cells = line.split(',').map((v) => v.trim())
    const num = (name) => (cells[at[name]] ? Number(cells[at[name]]) : NaN)
    const time = Date.parse(`${cells[at.valid]?.replace(' ', 'T')}Z`)
    const hour = Math.round(time / HOUR_MS) * HOUR_MS
    const off = Math.abs(time - hour)
    if (!(off <= OFF_HOUR_MS)) continue
    const station = out[cells[at.station]] ??= {
      latitude: num('lat'), longitude: num('lon'), elevation: num('elevation'), temps: new Map(), rain: new Map(), offs: new Map(),
    }
    if (station.offs.get(hour) <= off) continue
    station.offs.set(hour, off)
    for (const [map, value] of [[station.temps, num('tmpf')], [station.rain, num('p01i')]]) {
      if (Number.isFinite(value)) map.set(hour, value)
      else map.delete(hour)
    }
  }
  return out
}

// The share of hours it was right about.
function tempsRight(times, said, temps) {
  const misses = times.flatMap((t, i) => (said?.[i] != null && temps.has(t) ? [Math.abs(said[i] - temps.get(t))] : []))
  return misses.length < MIN_HOURS ? null : misses.filter((m) => m <= NEAR_F).length / misses.length
}

// Rain an hour early or late still counts as forecast: to the hour, one shower slightly off
// would be both a miss and a false alarm.
function rainRecord(times, said, rain) {
  const forecast = new Map(times.flatMap((t, i) => (said?.[i] != null ? [[t, said[i]]] : [])))
  const wetNear = (map, t) => [t - HOUR_MS, t, t + HOUR_MS].some((h) => map.get(h) >= WET_IN)
  let hours = 0, wet = 0, caught = 0, falseAlarms = 0
  for (const [t, inches] of forecast) {
    if (!rain.has(t)) continue
    hours++
    if (rain.get(t) >= WET_IN) {
      wet++
      if (wetNear(forecast, t)) caught++
    } else if (inches >= WET_IN && !wetNear(rain, t)) falseAlarms++
  }
  if (hours < MIN_HOURS || wet < MIN_WET_HOURS) return null
  // Of the hours it rained or was said to, the share it had right.
  return { wet, caught, falseAlarms, skill: caught / (wet + falseAlarms) }
}

/**
 * Whether the station's rain gauge can be believed. Small airports' can read next to nothing
 * for months, which would make every forecast of rain a false alarm: a working one catches at
 * least half of what the middle model had falling there.
 */
export function gaugeWorks(hourly, station) {
  const times = hourly.time.map((t) => Date.parse(`${t}:00Z`))
  const totals = MODELS.flatMap(({ model }) => {
    const said = hourly[`${RAIN}_${model}`]
    let forecast = 0, measured = 0, hours = 0
    times.forEach((t, i) => {
      if (said?.[i] == null || !station.rain.has(t)) return
      hours++
      forecast += said[i]
      measured += station.rain.get(t)
    })
    return hours < MIN_HOURS ? [] : [measured - forecast * MIN_CATCH]
  }).sort((a, b) => a - b)
  return !totals.length || totals[totals.length >> 1] >= 0
}

// Automatic's rain with the app's own check on it (rainCheck.js), as near as past forecasts allow:
// they have no chances of rain or alerts to spare an hour by.
function checkedRain(hourly) {
  const others = MODELS.filter((m) => m.id !== AUTO_SOURCE)
  return hourly[`${RAIN}_${NWS_STAND_IN}`]?.map((v, i) => (
    v != null && v < LIGHT_IN && outvoted(others.map((m) => hourly[`${RAIN}_${m.model}`]?.[i])) ? 0 : v))
}

/** { [source id]: { temp, rain } }: the share of hours within NEAR_F, and its record on rain. Either can be null. */
export function scoreSources(hourly, station) {
  const times = hourly.time.map((t) => Date.parse(`${t}:00Z`))
  return Object.fromEntries(MODELS.map(({ id, model }) => [id, {
    temp: tempsRight(times, hourly[`${TEMP}_${model}`], station.temps),
    rain: rainRecord(times, id === AUTO_SOURCE ? checkedRain(hourly) : hourly[`${RAIN}_${model}`], station.rain),
  }]))
}

/**
 * The best source at each: { temp, rain }, ids. `clear` has the same, but only where it beats
 * Automatic by more than a tie.
 */
export function leaders(scores) {
  const best = (value) => Object.keys(scores ?? {}).filter((id) => value(scores[id]) != null)
    .reduce((a, b) => (a == null || value(scores[b]) > value(scores[a]) ? b : a), null)
  const pick = (value) => {
    const id = best(value)
    const auto = scores?.[AUTO_SOURCE] && value(scores[AUTO_SOURCE])
    return { id, clear: id != null && auto != null && value(scores[id]) - auto >= LEAD ? id : null }
  }
  const temp = pick((s) => s.temp)
  const rain = pick((s) => s.rain?.skill)
  return { temp: temp.id, rain: rain.id, clear: { temp: temp.clear, rain: rain.clear } }
}

// All of them in one request: the archive turns away several in a row.
async function nearestStation(ids, elevation) {
  const now = Date.now()
  const stamp = (ms) => `${new Date(ms).toISOString().slice(0, 16)}Z`
  const q = new URLSearchParams([
    ...ids.map((id) => ['station', archiveId(id)]),
    ['data', 'tmpf'], ['data', 'p01i'],
    ['sts', stamp(now - SCORE_DAYS * 24 * HOUR_MS)], ['ets', stamp(now)], ['tz', 'Etc/UTC'],
    ['format', 'onlycomma'], ['latlon', 'yes'], ['elev', 'yes'], ['missing', 'empty'], ['trace', '0.0001'], ['report_type', '3'],
  ])
  const res = await fetchWithin(`${REPORTS_URL}?${q}`, REPORTS_TIMEOUT_MS)
  if (!res.ok) throw new Error(`Station reports returned ${res.status}`)
  const read = readReports(await res.text())
  for (const id of ids) {
    const got = read[archiveId(id)]
    if (!got || got.temps.size < MIN_HOURS || !Number.isFinite(got.latitude) || !Number.isFinite(got.longitude)) continue
    // One much higher or lower has weather of its own.
    if (Number.isFinite(got.elevation) && Number.isFinite(elevation) && Math.abs(got.elevation - elevation) > MAX_STATION_CLIMB_M) continue
    return { id, ...got }
  }
  return null
}

async function stationName(id) {
  try {
    const res = await fetchWithin(`https://api.weather.gov/stations/${id}`, NAME_TIMEOUT_MS, { headers: NWS_HEADERS })
    return (res.ok && (await res.json()).properties?.name) || id
  } catch { return id }
}

function readStore() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') ?? {} } catch { return {} }
}

/** { scores, station, badGauge } for a place, or null with no station near enough to judge by. */
export async function loadSourceScores(loc, elevation) {
  const key = `${loc.latitude.toFixed(4)},${loc.longitude.toFixed(4)}`
  const kept = readStore()[key]
  if (kept && Date.now() - kept.at < KEEP_MS) return kept.result
  const ids = (cachedNwsPoint(key)?.stations ?? []).slice(0, MAX_STATIONS)
  if (!ids.length) return null
  assertOpenMeteoQuota()
  const station = await nearestStation(ids, elevation)
  if (!station) return null
  // For the station's own spot, so none is marked down for the distance.
  const [res, name] = await Promise.all([
    fetchWithin(
      `${PAST_URL}?latitude=${station.latitude}&longitude=${station.longitude}&hourly=${TEMP},${RAIN}`
      + `&temperature_unit=fahrenheit&precipitation_unit=inch&past_days=${SCORE_DAYS}&forecast_days=1&timezone=GMT`
      + `&models=${MODELS.map((m) => m.model).join(',')}`, PAST_TIMEOUT_MS),
    stationName(station.id),
  ])
  if (!res.ok) throw new Error(`Open-Meteo past forecasts returned ${res.status}`)
  const { hourly } = await res.json()
  const badGauge = !gaugeWorks(hourly, station)
  const scores = scoreSources(hourly, badGauge ? { ...station, rain: new Map() } : station)
  if (!Object.values(scores).some((s) => s.temp != null)) return null
  const result = { scores, station: name, badGauge }
  const all = Object.entries({ ...readStore(), [key]: { at: Date.now(), result } })
    .sort(([, a], [, b]) => b.at - a.at).slice(0, MAX_PLACES)
  try { localStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(all))) } catch { /* storage off */ }
  return result
}
