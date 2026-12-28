import { rainAt, liveRainRate } from './rainRate'
import { SNOW_CODES } from './weatherCodes'

// Inches an hour that each snow code stands for, on the Storm Center's bands (stormScene.js).
const LIGHT = [0.04, 0.078]
const STEADY = [0.079, 0.314]
const HEAVY = [0.315, Infinity]
const SNOW_BAND = { 68: LIGHT, 71: LIGHT, 77: LIGHT, 85: LIGHT, 73: STEADY, 75: HEAVY, 76: HEAVY, 86: HEAVY }
// Freezing drizzle names no rate of its own: as hard as plain drizzle.
const AS_DRIZZLE = { 56: 51, 57: 53 }

/**
 * The weather outside right now, for the Storm Center's present: what the radar, a station or
 * the nowcast has falling (`liveCode`, as the rest of the app shows it), not what the forecast
 * has for the whole hour. `start` is the current hour's index, `time` the place's own clock.
 */
export function stormNow({ weather, liveCode, radarClear = null, start, time }) {
  const { current, hourly, minutely_15: minutely } = weather
  const hour = (key) => hourly[key]?.[start]
  // An hour's amount is stamped at its end.
  const due = Math.min(start + 1, hourly.time.length - 1)

  let snow = 0
  if (SNOW_CODES.has(liveCode)) {
    const [least, most] = SNOW_BAND[liveCode]
    snow = Math.min(most, Math.max(least, hourly.snowfall?.[due] ?? 0))
  }
  const rate = liveRainRate({ current, minutely, radarClear, liveCode: AS_DRIZZLE[liveCode] ?? liveCode })
  return {
    time,
    code: liveCode ?? hour('weather_code'),
    rain: liveCode == null ? rainAt(hourly, due) : rate?.inHr ?? 0,
    snow,
    gust: current.wind_gusts_10m ?? hour('wind_gusts_10m'),
    wind: current.wind_speed_10m ?? hour('wind_speed_10m'),
    visibility: current.visibility ?? hour('visibility'),
    isDay: current.is_day ?? hour('is_day'),
  }
}
