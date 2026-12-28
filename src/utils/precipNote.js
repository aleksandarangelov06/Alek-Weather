import { FREEZING_CODES, precipTier, SNOW_CODES, THUNDER_CODES } from './weatherCodes'

const LIKELY = 50
const CHANCE = 20

// What an hour brings, by its own weather, else by its temperature.
function kindOf(code, temp) {
  if (precipTier(code) > 0) {
    if (code === 77) return 'sleet'
    if (code === 97) return 'hail'
    if (code === 68) return 'rain and snow'
    if (SNOW_CODES.has(code)) return 'snow'
    if (FREEZING_CODES.has(code)) return 'freezing rain'
    return THUNDER_CODES.has(code) ? 'storms' : 'rain'
  }
  return temp != null && temp <= 32 ? 'snow' : 'rain'
}

const capital = (s) => s[0].toUpperCase() + s.slice(1)

/**
 * The precipitation page's line for the next 24 hours: what is falling now, else when it is
 * likely. `start` is this hour's place in `hourly`, `liveCode` the weather shown now, and
 * `hour` turns a time into words.
 */
export function precipNote({ hourly, start, liveCode, hour }) {
  if (precipTier(liveCode) > 0) {
    const kind = kindOf(liveCode)
    return `${capital(kind)} ${kind === 'storms' ? 'are here' : 'is falling'} now.`
  }
  const pops = (hourly?.precipitation_probability ?? []).slice(start, start + 24)
  const kindAt = (i) => kindOf(hourly.weather_code?.[start + i], hourly.temperature_2m?.[start + i])
  const at = pops.findIndex((v) => v != null && v >= LIKELY)
  if (at === 0) return `${capital(kindAt(0))} likely this hour.`
  if (at > 0) return `${capital(kindAt(at))} likely from around ${hour(hourly.time[start + at])}.`
  const peak = Math.max(0, ...pops.filter((v) => v != null))
  if (peak >= CHANCE) return `A chance of ${kindAt(pops.indexOf(peak))}, up to ${peak}%.`
  return 'No rain or snow expected in the next 24 hours.'
}
