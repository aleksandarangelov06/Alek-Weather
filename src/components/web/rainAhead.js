// The rain and snow on its way, for the line under Home's headline: how much, and when it's
// heaviest.
import { hourWet } from '../../utils/briefing'
import { RAIN_GAUGE_MIN, SNOW_GAUGE_MIN } from '../../utils/stormCenter'
import { liveRainRate } from '../../utils/rainRate'
import { formatPrecip, snowText } from '../../utils/units'
import { buildHours } from './hoursData'
import { currentHourIndex, hourLabel, localNow, weekdayLabel } from './webData'

const HOURS = 24
const MAX_HOURS = 48
const GAP = 6        // dry hours that end a storm running past the first day
const TRACE = 0.005  // inches in an hour

const isSnow = (h) => h.snow > 0

// The next day's hours, and on to the end of whatever is still falling then. Null when no
// rain or snow is likely in the first day.
function hoursAhead(weather, radarClear) {
  const start = currentHourIndex(weather.hourly, weather.timezone)
  const all = buildHours(weather, radarClear)
    .map((h) => ({ ...h, likely: !!hourWet(weather.hourly, start + h.k)?.sure }))
  if (!all.slice(0, HOURS).some((h) => h.likely)) return null
  let end = Math.min(HOURS, all.length)
  let last = all.slice(0, end).findLast((h) => h.likely).k
  for (let k = last + 1; k < Math.min(MAX_HOURS, all.length) && k - last <= GAP; k++) if (all[k].likely) last = k
  end = Math.max(end, Math.min(all.length, last + 2))
  return all.slice(0, end)
}

// When rain turns to snow (or back) and stays that way; null when it never does, or keeps switching.
function turnOf(likely) {
  const wet = likely.filter((h) => h.amount >= TRACE)
  const at = wet.findIndex((h) => isSnow(h) !== isSnow(wet[0]))
  return at > 0 && wet.slice(at).every((h) => isSnow(h) === isSnow(wet[at])) ? wet[at] : null
}

/**
 * "0.80 in of rain to come, heaviest around 3 PM." Empty when there's none worth measuring.
 * @param said what the page has said already: a time in it isn't given again
 */
export function rainAhead(weather, units, radarClear, said = '') {
  const ahead = hoursAhead(weather, radarClear)
  if (!ahead) return ''
  // This hour counts for what's really falling, as the reading says, not what was forecast.
  const rate = liveRainRate({ current: weather.current, minutely: weather.minutely_15, radarClear, liveCode: ahead[0].code })
  const hours = rate && !isSnow(ahead[0]) ? [{ ...ahead[0], amount: rate.inHr }, ...ahead.slice(1)] : ahead
  const likely = hours.filter((h) => h.likely)
  const peak = likely.reduce((a, h) => (h.amount > a.amount ? h : a))
  if (peak.amount < TRACE) return ''

  const { timezone } = weather
  const day = (h) => h.time.slice(0, 10)
  const at = (h) => (h.k === 0 ? 'now'
    : `around ${hourLabel(h.time)}${h.k < HOURS ? '' : ` ${weekdayLabel(day(h), timezone)}`}`)
  const turn = turnOf(likely)
  const turns = turn && turn.k > peak.k ? `, turning to ${isSnow(turn) ? 'snow' : 'rain'} ${at(turn)}` : ''
  // A steady rain has no heaviest hour to speak of.
  const mean = likely.reduce((s, h) => s + h.amount, 0) / likely.length
  const known = peak.k > 0 && new RegExp(`\\b${hourLabel(peak.time)}\\b`).test(said)
  const heaviest = known || peak.amount < mean * 1.25 ? '' : `, heaviest ${at(peak)}`
  // Still to come: of the hour under way, only the part that's left.
  const left = (h) => (h.k === 0 ? 1 - +localNow(timezone).slice(14, 16) / 60 : 1)
  const rain = ahead.reduce((s, h) => s + (isSnow(h) ? 0 : h.amount * left(h)), 0)
  const snow = ahead.reduce((s, h) => s + h.snow * left(h), 0)
  const amounts = [
    rain >= RAIN_GAUGE_MIN && `${formatPrecip(rain, units)} of rain`,
    snow >= SNOW_GAUGE_MIN && `${snowText(snow, units)} of snow`,
  ].filter(Boolean).join(' and ')
  return amounts ? `${amounts} to come${heaviest}${turns}.` : ''
}
