import { hourWet } from '../../utils/briefing'
import { FREEZING_CODES, precipTier, SNOW_CODES } from '../../utils/weatherCodes'
import { hourLabel } from './webData'

function nameOf(code) {
  if (code === 77) return 'Sleet'
  if (code === 68) return 'Rain and snow'
  if (FREEZING_CODES.has(code)) return 'Freezing rain'
  return SNOW_CODES.has(code) ? 'Snow' : 'Rain'
}

/**
 * Today's headline on what falls in the `n` hours from `start`: when it stops or changes, or
 * when it comes. `liveCode` is the weather now.
 */
export function wetLine(hourly, start, n, liveCode) {
  const wet = (i) => !!hourWet(hourly, i)?.sure
  // An hour can be likely wet with nothing in its code: hourWet says which.
  const kind = (i) => (precipTier(hourly.weather_code?.[i]) > 0 ? nameOf(hourly.weather_code[i])
    : hourWet(hourly, i)?.kind === 'snow' ? 'Snow' : 'Rain')

  if (precipTier(liveCode) > 0) {
    const what = nameOf(liveCode)
    let end = -1
    for (let k = 1; k < n; k++) if (!wet(start + k) || kind(start + k) !== what) { end = start + k; break }
    // It can stop, or turn from one to the other.
    const then = end >= 0 && wet(end) ? `, then ${kind(end).toLowerCase()}` : ''
    return end >= 0 ? `${what} until around ${hourLabel(hourly.time[end])}${then}.` : `${what} on and off for the next 12 hours.`
  }

  let first = -1, maybe = -1
  for (let k = 1; k < n && first < 0; k++) {
    const w = hourWet(hourly, start + k)
    if (w?.sure) first = start + k
    else if (w && maybe < 0) maybe = start + k
  }
  return first >= 0 ? `${kind(first)} likely from around ${hourLabel(hourly.time[first])}.`
    : maybe >= 0 ? `A chance of ${kind(maybe).toLowerCase()} from around ${hourLabel(hourly.time[maybe])}.`
    : 'Dry for the next 12 hours.'
}
