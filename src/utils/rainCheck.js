// Automatic's second opinion on light rain. The NWS puts it in many hours that stay dry, so
// where fewer than two of the other models have any, the hour shows cloud. Its chance and
// amount stay as they are.
import { fetchWithin } from './fetchTimeout'
import { FORECAST_SOURCES } from './forecastSource'
import { localHourKey } from './nwsGrid'
import { openMeteoBlockedUntil } from './openMeteoQuota'
import { nowcastEnd } from './weatherCodes'

const URL = 'https://api.open-meteo.com/v1/forecast'
const TIMEOUT_MS = 3000 // the whole NWS forecast waits on it
const KEEP_MS = 30 * 60000
const DAYS = 3 // the NWS goes hour by hour for about two
const MODELS = FORECAST_SOURCES.flatMap((s) => s.model ?? [])
const AGREE = 2
// Drizzle, light rain, light showers. Never heavier, frozen or thundery.
const LIGHT_RAIN = new Set([51, 61, 80])
const CLOUDY = 3
// From here the briefing says rain whatever the sky (hourWet in briefing.js).
const LIKELY_POP = 50
export const WET_IN = 0.01

/** Whether too few models have rain in an hour, given each one's inches. A missing one might have. */
export const outvoted = (amounts) => amounts.filter((v) => v == null || v >= WET_IN).length < AGREE

const asked = new Map() // place → { at, hourly }

export function clearRainCheck() { asked.clear() }

async function modelRain(loc) {
  const key = `${loc.latitude.toFixed(2)},${loc.longitude.toFixed(2)}`
  const hit = asked.get(key)
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.hourly
  if (openMeteoBlockedUntil()) return null
  const res = await fetchWithin(
    `${URL}?latitude=${loc.latitude}&longitude=${loc.longitude}&hourly=precipitation&precipitation_unit=inch`
    + `&timezone=auto&forecast_days=${DAYS}&models=${MODELS.join(',')}`, TIMEOUT_MS)
  if (!res.ok) return null
  const { hourly } = await res.json()
  if (!hourly?.time) return null
  asked.set(key, { at: Date.now(), hourly })
  return hourly
}

// Whether an alert is in force at some point in the hour starting at `time`, the place's own clock.
function underAlert(alerts, time, timezone) {
  const hour = (iso) => localHourKey(new Date(iso), timezone)
  return alerts.some(({ properties: p = {} }) => {
    const from = p.onset ?? p.effective
    const to = p.ends ?? p.expires
    return (!from || hour(from) <= time) && (!to || hour(to) >= time)
  })
}

/**
 * Turns outvoted light rain in `data.hourly` to cloud, in place. `covers` says which hours are
 * the NWS's. The next couple are left to the radar and stations. Without an answer from the
 * models everything stays.
 */
export async function checkLightRain(data, loc, alerts, covers) {
  const { hourly, current, timezone } = data
  const { time, weather_code: codes, precipitation_probability: pops } = hourly ?? {}
  if (!time || !codes || !pops || !current?.time) return
  const soon = nowcastEnd(current.time)
  const doubtful = time.flatMap((t, i) => (
    t > soon && LIGHT_RAIN.has(codes[i]) && pops[i] != null && pops[i] < LIKELY_POP && covers(t) && !underAlert(alerts, t, timezone) ? [i] : []))
  if (!doubtful.length) return
  const models = await modelRain(loc).catch(() => null)
  if (!models) return
  const at = new Map(models.time.map((t, i) => [t, i]))
  for (const i of doubtful) {
    const end = at.get(time[i + 1]) // an hour's amount is stamped at its end
    if (end != null && outvoted(MODELS.map((m) => models[`precipitation_${m}`]?.[end]))) codes[i] = CLOUDY
  }
}
