// Settings > Sources: whose forecast the app shows. Automatic is the National Weather Service
// in the US and Open-Meteo's pick of models elsewhere. The rest are single weather models,
// all free and keyless through Open-Meteo.
import { deadline } from './fetchTimeout'
import { assertOpenMeteoQuota } from './openMeteoQuota'
import { localHourKey } from './nwsGrid'
import { matchRainCodes, meltedCode, reconcileDryCodes, startOfHourCodes } from './weatherCodes'

export const FORECAST_SOURCE_KEY = 'alek-weather-forecast-source'
export const AUTO_SOURCE = 'auto'

// `model` is Open-Meteo's name for it. Only ones that give a chance of rain: without it the
// app can't tell a likely shower from an unlikely one. `made`: what the model calls itself.
export const FORECAST_SOURCES = [
  { id: AUTO_SOURCE, name: 'Automatic' },
  { id: 'ecmwf', name: 'European model', model: 'ecmwf_ifs', made: 'ECMWF IFS' }, // ECMWF, 15 days
  { id: 'noaa',  name: 'US model',       model: 'gfs_seamless', made: 'HRRR and GFS' }, // NOAA HRRR and GFS, 15 days
  { id: 'dwd',   name: 'German model',   model: 'icon_seamless', made: 'DWD ICON' }, // DWD ICON, 7 days
  { id: 'gem',   name: 'Canadian model', model: 'gem_seamless', made: 'GEM' }, // Environment Canada GEM, 10 days
  { id: 'ukmo',  name: 'UK model',       model: 'ukmo_seamless', made: 'Met Office UM' }, // Met Office, 7 days
]
const MODELS = FORECAST_SOURCES.filter((s) => s.model)

export const validSource = (id) => (FORECAST_SOURCES.some((s) => s.id === id) ? id : AUTO_SOURCE)
export const sourceInfo = (id) => FORECAST_SOURCES.find((s) => s.id === id) ?? FORECAST_SOURCES[0]

export function savedSource() {
  try { return validSource(localStorage.getItem(FORECAST_SOURCE_KEY)) } catch { return AUTO_SOURCE }
}

/** The source a reading was made with. Readings from before there was a choice are Automatic. */
export const readingSource = (weather) => weather?.current?.forecast_source ?? AUTO_SOURCE

/**
 * Lays one model's forecast over Open-Meteo's usual one, both as they come from the service.
 * What the model doesn't have (UV, the days past its range) stays as it was. Hours and days are
 * taken whole, by whether they have a temperature: a chance of rain without the sky it goes
 * with would only contradict the other forecast's.
 */
export function layModel(data, model) {
  for (const [part, has] of [['hourly', 'temperature_2m'], ['daily', 'temperature_2m_max'], ['minutely_15', 'precipitation']]) {
    const to = data[part]
    const from = model?.[part]
    if (!to?.time || !from?.time) continue
    const at = new Map(from.time.map((t, i) => [t, i]))
    const rows = to.time.map((t) => at.get(t)).map((i) => (i != null && from[has]?.[i] != null ? i : null))
    for (const field of Object.keys(to)) {
      if (field === 'time' || !Array.isArray(from[field])) continue
      to[field] = to[field].map((was, i) => (rows[i] == null ? was : from[field][rows[i]] ?? was))
    }
  }
  if (data.current && model?.current?.temperature_2m != null) {
    for (const [field, value] of Object.entries(model.current)) {
      if (field !== 'time' && field !== 'interval' && value != null) data.current[field] = value
    }
  }
  return data
}

const COMPARE_URL = 'https://api.open-meteo.com/v1/forecast'
const COMPARE_TIMEOUT_MS = 12000
const COMPARE_TTL_MS = 15 * 60 * 1000
const BEST = 'best_match'
const HOUR_FIELDS = ['temperature_2m', 'weather_code', 'precipitation_probability', 'precipitation']
const compared = new Map() // place → { at, read }

/** What a source's own `hourly` says for the hour it is now, before any station or radar: { code, temp }, or null. */
export function sourceNow(hourly, timezone, at = new Date()) {
  const i = hourly?.time?.indexOf(localHourKey(at, timezone)) ?? -1
  const temp = hourly?.temperature_2m?.[i]
  const code = hourly?.weather_code?.[i]
  if (temp == null || code == null) return null
  return { temp, code: meltedCode(code, { temperature_2m: temp, relative_humidity_2m: hourly.relative_humidity_2m?.[i] }) }
}

/** Every model's hours in one request, named as the forecast shows them: { [source id]: { hourly, timezone } }. */
export async function compareSources(loc) {
  const key = `${loc.latitude.toFixed(2)},${loc.longitude.toFixed(2)}`
  const hit = compared.get(key)
  if (hit && Date.now() - hit.at < COMPARE_TTL_MS) return hit.read
  assertOpenMeteoQuota()
  const models = [BEST, ...MODELS.map((s) => s.model)]
  const res = await fetch(
    `${COMPARE_URL}?latitude=${loc.latitude}&longitude=${loc.longitude}&hourly=${HOUR_FIELDS.join(',')}`
    + `&temperature_unit=fahrenheit&precipitation_unit=inch&timezone=auto&forecast_days=2&models=${models.join(',')}`,
    { signal: deadline(COMPARE_TIMEOUT_MS) })
  if (!res.ok) throw new Error(`Open-Meteo comparison returned ${res.status}`)
  const { hourly, timezone } = await res.json()
  const read = (model) => {
    const own = { time: hourly.time, ...Object.fromEntries(HOUR_FIELDS.map((f) => [f, hourly[`${f}_${model}`]?.slice()])) }
    return { hourly: matchRainCodes(reconcileDryCodes(startOfHourCodes({ hourly: own }))).hourly, timezone }
  }
  const all = Object.fromEntries([[AUTO_SOURCE, read(BEST)], ...MODELS.map((s) => [s.id, read(s.model)])])
  compared.set(key, { at: Date.now(), read: all })
  return all
}
