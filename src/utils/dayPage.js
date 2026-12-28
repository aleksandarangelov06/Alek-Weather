// The words for the daily list and a day's page (DailyForecast.jsx): when rain falls,
// and the line of figures behind each reading. Pure, with tests.
import { hourWet } from './briefing'
import { hourText } from './hourTimeline'
import { getUVLabel, getWeatherInfo, rainPart, SNOW_CODES } from './weatherCodes'
import { formatPrecip, formatWind, snowText } from './units'

// The parts of a day its rain can be named by. "Early" is before dawn: "Overnight" could be
// taken for the night after.
const FALL_PARTS = [['Early', 0, 6], ['Morning', 6, 12], ['Afternoon', 12, 18], ['Evening', 18, 22], ['Night', 22, 24]]
const WAKING = [6, 22]

/**
 * When a day's rain or snow falls, in a word or two for the daily list: "Until 8 PM" while
 * it's coming down, "From 3 PM" later today, "Evening" or "All day" on another day. Null
 * when the hours have none. Goes by the same wet hours as the briefing.
 * @param nowHour the hour it is there, for today; null for another day
 * @param falling whether it's coming down now by the live weather; null when that's unknown
 */
export const wetWhen = (hourly, date, nowHour = null, falling = null) => wetSpan(hourly, date, nowHour, falling)?.when ?? null

/**
 * The same as { when, to, turn }. `to` is the index of the hour it's over by, when `when` gives
 * one, so an amount can count the same hours. `turn` is 'snow' or 'rain' when that's what it
 * changes to: `to` is then when it does, not when everything stops.
 */
export function wetSpan(hourly, date, nowHour = null, falling = null) {
  const said = (when, to = null, turn = null) => ({ when, to, turn })
  const times = hourly?.time ?? []
  const hourOf = (i) => Number(times[i].slice(11, 13))
  const day = []
  times.forEach((t, i) => { if (t.startsWith(date)) day.push(i) })
  const ahead = nowHour == null ? day : day.filter(i => hourOf(i) >= nowHour)
  if (!ahead.length) return falling ? said('Now') : null
  const now = nowHour == null ? null : ahead[0]

  // The likely hours, or the possible ones on a day with nothing likelier. What's really
  // happening outside overrules the forecast for this hour.
  const wet = ahead.filter(i => hourWet(hourly, i) && !(i === now && falling === false))
  const sure = wet.some(i => hourWet(hourly, i).sure)
  const counts = (i) => (sure ? !!hourWet(hourly, i)?.sure : !!hourWet(hourly, i))
  const hits = wet.filter(counts)
  if (falling && hits[0] !== now) hits.unshift(now)

  if (!hits.length) return now != null && day.some(i => i <= now && hourWet(hourly, i)) ? said('Earlier') : null
  const first = hits[0]
  let last = hits[hits.length - 1]
  const span = last - first + 1
  const scattered = span >= 4 && hits.length < span * 0.6

  // Rain that turns to snow, or the other way about, and stays that way: when it does.
  const turnFrom = (from) => {
    const kinds = []
    for (let i = from; i <= last; i++) {
      const w = counts(i) && hourWet(hourly, i)
      if (w) kinds.push({ i, snow: w.kind === 'snow' })
    }
    const at = kinds.findIndex((k) => k.snow !== kinds[0].snow)
    if (at < 1 || !kinds.slice(at).every((k) => k.snow !== kinds[0].snow)) return null
    return { i: kinds[at].i, turn: kinds[at].snow ? 'snow' : 'rain' }
  }

  if (now != null) {
    if (first !== now) return said(`From ${hourText(times[first])}`)
    // Falling with nothing in the forecast to say how long for.
    if (hits.length === 1 && !hourWet(hourly, now)) return said('Now')
    if (scattered) return said('On and off')
    // Rain that reaches midnight can go on past it.
    if (last === day[day.length - 1]) while (last + 1 < times.length && counts(last + 1)) last++
    const change = turnFrom(now)
    if (change) return said(`Until ${hourText(times[change.i])}, then ${change.turn}`, change.i, change.turn)
    const end = last + 1
    if (end >= times.length || (!times[end].startsWith(date) && end - day[day.length - 1] - 1 > WAKING[0])) {
      return said(nowHour >= 18 ? 'All night' : 'All day')
    }
    return said(`Until ${hourText(times[end])}`, end)
  }

  const change = scattered ? null : turnFrom(first)
  if (change) {
    const at = hourText(times[change.i])
    const when = hourOf(first) < WAKING[0] ? `Until ${at}, then ${change.turn}` : `From ${hourText(times[first])}, ${change.turn} from ${at}`
    return said(when, change.i, change.turn)
  }

  const within = (from, to) => hits.filter(i => hourOf(i) >= from && hourOf(i) < to).length
  if (within(...WAKING) >= (WAKING[1] - WAKING[0]) * 0.8) return said('All day')
  const part = FALL_PARTS.find(([, from, to]) => within(from, to) >= hits.length * 0.7)
  if (part) return said(part[0])
  const early = hourOf(first) < WAKING[0], late = hourOf(last) >= WAKING[1]
  if (scattered || (early && late)) return said('On and off')
  return said(early ? `Until ${hourText(times[last + 1])}` : `From ${hourText(times[first])}`)
}

// Shorter names, so each fits a narrow column on one line.
const DAY_NAME = {
  0: 'Sunny', 1: 'Mostly Sunny', 53: 'Drizzle', 56: 'Freezing Drizzle', 63: 'Rain', 66: 'Freezing Rain',
  73: 'Snow', 81: 'Showers', 85: 'Snow Showers', 86: 'Heavy Snow', 96: 'Heavy Storms', 99: 'Severe Storms',
}

/** The day's main weather in a word or two, "Thunderstorm", to go with its icon. */
export function dayEvent(code) {
  return DAY_NAME[code] ?? getWeatherInfo(code).label
}

// Heavy rain and snow, by what they're called when only some of the hours are.
const HEAVY = { 65: 'Rain', 82: 'Showers', 75: 'Snow', 76: 'Snow', 86: 'Snow Showers' }

/**
 * dayEvent for the line on a day's page, which sets the name beside how long it falls: "Snow,
 * heavy at times" unless most of those hours are heavy. Counts the hours wetSpan does.
 * @param nowHour the hour it is there, for today; null for another day
 * @param to the index of the hour it's over by or changes, if known (wetSpan)
 */
export function spellEvent(hourly, date, code, nowHour = null, to = null) {
  if (!HEAVY[code]) return dayEvent(code)
  const wet = (hourly?.time ?? []).flatMap((t, i) => {
    const inSpan = t.startsWith(date) ? (nowHour == null || Number(t.slice(11, 13)) >= nowHour) && (to == null || i < to) : t > date && to != null && i < to
    const w = inSpan && hourWet(hourly, i)
    return w && (w.kind === 'snow') === SNOW_CODES.has(code) ? [{ sure: w.sure, heavy: hourly.weather_code[i] in HEAVY }] : []
  })
  const likely = wet.some((w) => w.sure) ? wet.filter((w) => w.sure) : wet
  if (!likely.length || likely.filter((w) => w.heavy).length > likely.length / 2) return dayEvent(code)
  return `${HEAVY[code]}, heavy at times`
}

/** How much falls, "24 mm" or "3.0 cm" of snow; null when it's next to nothing. */
export function wetAmount({ precip, snow }, units) {
  if (snow >= 0.1) return snowText(snow, units)
  return precip >= 0.01 ? formatPrecip(precip, units) : null
}

/** wetAmount of one kind, to go beside its name: a rainy day's little snow isn't its amount. */
export const kindAmount = ({ precip, snow }, snowy, units) =>
  wetAmount(snowy ? { precip, snow } : { precip: rainPart(precip, snow), snow: 0 }, units)

/** The line at the top of a day's page: "Light Rain, until 8 PM, 12 mm", or "Light Rain, 14 mm
    until 2 AM, then snow", with the amount beside the kind it's for. */
export function wetLine({ event, when, amount, turn = null }) {
  const lower = when && when[0].toLowerCase() + when.slice(1)
  if (turn && event) return `${event}, ${amount ? `${amount} ` : ''}${lower}`
  return [event, event ? lower : when, when && amount].filter(Boolean).join(', ')
}

/** The figures behind the reading on show, for the line above the timeline; null for none. */
export function dayNote(id, day, units) {
  switch (id) {
    case 'precip': {
      const fell = day.official ?? wetAmount(day, units)
      const rain = day.rainy && !day.official && day.snow >= 0.1 ? kindAmount(day, false, units) : null
      const amount = rain ? `${rain} of rain, ${fell} of snow` : fell && `${fell} ${day.official || day.snow >= 0.1 ? 'of snow' : 'in all'}`
      if (!amount && !day.pop) return 'No rain or snow expected'
      return [`${Math.round(day.pop ?? 0)}% chance`, amount].filter(Boolean).join(', ')
    }
    case 'wind': {
      if (day.wind == null) return null
      const top = `Up to ${formatWind(day.wind, units)}`
      return day.gust > day.wind ? `${top}, gusts to ${formatWind(day.gust, units)}` : top
    }
    case 'uv': {
      if (day.uv == null) return null
      const uv = Math.round(day.uv)
      return uv === 0 ? 'No sun to protect against' : `Peaks at ${uv}, ${getUVLabel(uv).label.toLowerCase()}`
    }
    default: return null
  }
}
