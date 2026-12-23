// What a storm brings to the towns around, from the same places the forecast here comes from:
// the National Weather Service's amounts where it has them, over a free model's.
import { assertOpenMeteoQuota, noteOpenMeteo429 } from './openMeteoQuota'
import { fetchWithin } from './fetchTimeout'
import { rainAt } from './rainRate'
import { layNwsAmounts } from './nwsAmounts'

const TIMEOUT_MS = 12000
const FRESH_MS = 30 * 60 * 1000
const FIELD = { snow: 'snowfall', wind: 'wind_gusts_10m' }
const RAIN_FROM = 'precipitation,snowfall,temperature_2m' // see rainAt
const KEEP = 12
const NWS_TIMEOUT_MS = 8000
const grids = new Map() // each town's grid address, or null outside the NWS's area
const cache = new Map()

const amount = (v) => (Number.isFinite(v) && v > 0 ? v : 0)

/** The way things head between two times, in degrees clockwise from north, or null. */
export function heading(hourly, field, start, end) {
  let x = 0
  let y = 0
  for (let i = 0; i < (hourly?.time?.length ?? 0); i++) {
    const from = hourly[field]?.[i]
    if (hourly.time[i] * 1000 < start || hourly.time[i] * 1000 > end || !Number.isFinite(from)) continue
    x -= Math.sin((from * Math.PI) / 180)
    y -= Math.cos((from * Math.PI) / 180)
  }
  return Math.hypot(x, y) < 0.5 ? null : ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360
}

export function townValue(hourly, field, start, end) {
  const inside = (hourly?.time ?? []).map((t, i) => (t * 1000 >= start && t * 1000 <= end ? amount(hourly[field]?.[i]) : 0))
  return field === FIELD.wind ? Math.max(0, ...inside) : inside.reduce((s, v) => s + v, 0)
}

/** Amounts for a made-up storm: around `home`'s, and always the same for the same towns. */
export const sampleTownTotals = async (towns, home) =>
  towns.map((_, i) => ({ value: home * (0.45 + ((i * 7) % 10) * 0.08), toward: 55 }))

async function nwsJson(url) {
  const res = await fetchWithin(url, NWS_TIMEOUT_MS)
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`NWS ${res.status}`)
  return (await res.json()).properties ?? null
}

// The NWS grid for a town, or null when there's none to be had: then the model's stands.
async function townGrid(at) {
  try {
    if (!grids.has(at)) grids.set(at, (await nwsJson(`https://api.weather.gov/points/${at}`))?.forecastGridData ?? null)
    const url = grids.get(at)
    return url && await nwsJson(url)
  } catch {
    return null
  }
}

/**
 * Each town's total (inches) or strongest gust (mph) between two times, and which way the
 * storm (or the wind) is heading there: [{ value, toward }], in the towns' order. `nws` to use
 * the National Weather Service's rain and snow, as the forecast for here does.
 */
export async function fetchTownTotals(towns, { kind, start, end, nws = false }) {
  if (!towns.length) return []
  const field = FIELD[kind] ?? 'rain'
  // Rain and snow ride the wind about 10,000 feet up, not the wind on the ground.
  const steer = kind === 'wind' ? 'wind_direction_10m' : 'wind_direction_700hPa'
  const at = towns.map((t) => `${t.latitude.toFixed(2)},${t.longitude.toFixed(2)}`)
  const official = nws && kind !== 'wind'
  const key = [field, official, Math.round(start / 3600000), Math.round(end / 3600000), ...at].join('|')
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.values
  assertOpenMeteoQuota()
  const q = new URLSearchParams({
    latitude: towns.map((t) => t.latitude.toFixed(2)).join(','),
    longitude: towns.map((t) => t.longitude.toFixed(2)).join(','),
    hourly: `${field === 'rain' ? RAIN_FROM : field},${steer}`,
    precipitation_unit: 'inch',
    temperature_unit: 'fahrenheit',
    wind_speed_unit: 'mph',
    timeformat: 'unixtime',
    past_days: '1',
    forecast_days: '7',
  })
  const pending = official ? Promise.all(at.map(townGrid)) : []
  const res = await fetchWithin(`https://api.open-meteo.com/v1/forecast?${q}`, TIMEOUT_MS)
  if (res.status === 429) await noteOpenMeteo429(res)
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`)
  const body = await res.json()
  const places = Array.isArray(body) ? body : [body]
  const gridOf = await pending
  places.forEach(({ hourly }, i) => { if (hourly && gridOf[i]) layNwsAmounts(hourly, gridOf[i], (ms) => ms / 1000) })
  if (field === 'rain') for (const { hourly } of places) if (hourly) hourly.rain = hourly.time.map((_, i) => rainAt(hourly, i))
  const values = places.map((r) => ({
    value: townValue(r.hourly, field, start, end),
    toward: heading(r.hourly, steer, start, end),
  }))
  cache.set(key, { at: Date.now(), values })
  if (cache.size > KEEP) cache.delete(cache.keys().next().value)
  return values
}
