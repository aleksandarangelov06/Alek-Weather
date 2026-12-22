// The words on a day's page (DailyForecast.jsx): the temperature's course, what the day is
// like to be out in, and the line of figures behind each reading. Pure, with tests.
import { getHumidityInfo } from './conditions'
import { hourText } from './hourTimeline'
import { getUVLabel, toTemp } from './weatherCodes'
import { formatPrecip, formatWind, snowText } from './units'

/** "Rising to 41° by 1 PM, then falling to 28°", from hours of { time, temp } in °F. */
export function tempTrend(hours, unit) {
  const pts = hours
    .map((h, k) => ({ k, time: h.time, temp: h.temp }))
    .filter((p) => Number.isFinite(p.temp))
  if (pts.length < 2) return null
  const t = (f) => `${toTemp(f, unit)}°`
  const hi = pts.reduce((a, b) => (b.temp > a.temp ? b : a))
  const lo = pts.reduce((a, b) => (b.temp < a.temp ? b : a))
  const steady = `Steady around ${t((hi.temp + lo.temp) / 2)}`
  if (hi.temp - lo.temp < 3) return steady
  const keys = [pts[0], ...[hi, lo].sort((a, b) => a.k - b.k), pts[pts.length - 1]]
  const kept = [keys[0]]
  for (const p of keys.slice(1)) {
    const prev = kept[kept.length - 1]
    if (p.k === prev.k || Math.abs(p.temp - prev.temp) < 3) continue
    // Still going the same way: the later point replaces the earlier one.
    const before = kept[kept.length - 2]
    if (before && (p.temp > prev.temp) === (prev.temp > before.temp)) kept[kept.length - 1] = p
    else kept.push(p)
  }
  // Ups and downs that each stay under 3° aren't worth a time.
  if (kept.length < 2) return steady
  const moves = kept.slice(1).map((p, i) => {
    const verb = p.temp > kept[i].temp ? 'rising' : 'falling'
    const last = i === kept.length - 2
    return `${verb} to ${t(p.temp)}${last && i > 0 ? '' : ` by ${hourText(p.time)}`}`
  })
  if (moves.length > 1) moves[moves.length - 1] = `then ${moves[moves.length - 1]}`
  const text = moves.join(', ')
  return text[0].toUpperCase() + text.slice(1)
}

// Reasons from rateActivities(), as they'd be said in a sentence.
const TOO = { Hot: 'hot', Humid: 'humid', Windy: 'windy', Freezing: 'cold' }
const ROADS = {
  'Icy roads': 'Icy roads likely.', 'Freezing rain': 'Icy roads likely.',
  'Heavy snow': 'Snowy roads likely.', Snow: 'Snowy roads likely.',
  'Heavy rain': 'Heavy rain could slow driving.', Thunderstorms: 'Heavy rain could slow driving.',
  Fog: 'Hard to see far on the roads.', 'Low visibility': 'Hard to see far on the roads.', 'Heavy smog': 'Hard to see far on the roads.',
  'Strong gusts': 'Strong gusts on the roads.',
}
const HARD = 4
const GREAT = 9

/** The one thing worth knowing about being out in it, from rateActivities(), or null. */
export function dayAdvice(ratings) {
  if (!ratings) return null
  const { outside, driving, exercise } = ratings
  if (driving.score <= HARD && ROADS[driving.reason]) return ROADS[driving.reason]
  const hard = outside.score <= HARD ? outside : exercise.score <= HARD ? exercise : null
  if (hard) {
    if (TOO[hard.reason]) return `Too ${TOO[hard.reason]} to ${hard === outside ? 'be outside for long' : 'exercise outside'}.`
    if (hard.reason === 'Cold' || hard.reason === 'Chilly') return 'Dress warmly to go out.'
    if (/UV$/.test(hard.reason)) return 'Strong sun, so cover up outside.'
    if (/air/i.test(hard.reason)) return `${hard.reason}, so limit time outside.`
    return null
  }
  return outside.score >= GREAT ? 'Great weather to be outside.' : null
}

const AIR = {
  Oppressive: 'oppressive at times', Muggy: 'muggy at times', Sticky: 'a little sticky at times',
  Fair: 'slightly humid', Dry: 'dry air', Damp: 'damp but not muggy', Good: 'comfortable',
}

/** The figures behind the reading on show, for the line above the timeline; null for none. */
export function dayNote(id, day, unit, units) {
  switch (id) {
    case 'temp': return tempTrend(day.hours, unit)
    case 'feels': {
      if (day.feelsHigh == null) return null
      const hi = toTemp(day.feelsHigh, unit), lo = toTemp(day.feelsLow, unit)
      return hi === lo ? `Feels like ${hi}° throughout` : `Feels like ${hi}° at the warmest, ${lo}° at the coldest`
    }
    case 'precip': {
      const amount = day.snow >= 0.1 ? `${snowText(day.snow, units)} of snow`
        : day.precip >= 0.01 ? `${formatPrecip(day.precip, units)} in all` : null
      if (!amount && !day.pop) return 'No rain or snow expected'
      return [`${Math.round(day.pop ?? 0)}% chance`, amount].filter(Boolean).join(', ')
    }
    case 'wind': {
      if (day.wind == null) return null
      const top = `Up to ${formatWind(day.wind, units)}`
      return day.gust > day.wind ? `${top}, gusts to ${formatWind(day.gust, units)}` : top
    }
    case 'humidity':
      return day.humidity == null ? null
        : `${day.humidity}% on average, ${AIR[getHumidityInfo(day.humidity, day.dew).label]}`
    case 'uv': {
      if (day.uv == null) return null
      const uv = Math.round(day.uv)
      return uv === 0 ? 'No sun to protect against' : `Peaks at ${uv}, ${getUVLabel(uv).label.toLowerCase()}`
    }
    default: return null
  }
}
