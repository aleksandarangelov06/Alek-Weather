// When it's fine to go out in a storm and when it isn't, from the hourly forecast.
// It knows the weather, not the roads: nothing here can say a road has been plowed.
import { rainAt } from './rainRate'
import { spanWords, whenWords } from './stormBrief'
import { FREEZING_CODES, THUNDER_CODES } from './weatherCodes'

export const TRAVEL_WORDS = ['Fine', 'Take care', 'Difficult', 'Avoid']
/** The level as a sentence starts with it. */
export const travelWord = (level) => (level === 3 ? 'Avoid travel' : TRAVEL_WORDS[level])

const MILE = 1609.34
const FRESH_HOURS = 12 // how long new snow counts against the roads
const SOAK_HOURS = 6
const MIN_HOURS = 2

const amount = (v) => (Number.isFinite(v) && v > 0 ? v : 0)

// The first step reached: [[at least, level], ...], highest first.
const step = (v, steps) => steps.find(([min]) => v >= min)?.[1] ?? 0

// The hour from times[i] to the next one. Amounts are stamped at the end of their hour, codes at the start.
function rateHour(hourly, i) {
  const at = (key, k) => hourly[key]?.[k]
  const sum = (key, hours) => {
    let s = 0
    for (let k = Math.max(0, i + 2 - hours); k <= i + 1; k++) s += amount(at(key, k))
    return s
  }
  const snow = amount(at('snowfall', i + 1))
  const rain = rainAt(hourly, i + 1)
  const gust = Math.max(amount(at('wind_gusts_10m', i)), amount(at('wind_gusts_10m', i + 1)))
  const seen = [at('visibility', i), at('visibility', i + 1)].filter(Number.isFinite)
  const visibility = seen.length ? Math.min(...seen) : Infinity
  const fresh = sum('snowfall', FRESH_HOURS)
  const code = at('weather_code', i)
  const temp = at('temperature_2m', i)

  let iced = false
  for (let k = Math.max(0, i - SOAK_HOURS); k < i; k++) if (FREEZING_CODES.has(at('weather_code', k))) iced = true
  const freezing = FREEZING_CODES.has(code)

  const by = {
    ice: freezing ? (rain >= 0.02 ? 3 : 2) : iced && temp <= 32 ? 2 : 0,
    thunder: THUNDER_CODES.has(code) ? (code === 95 ? 2 : 3) : 0,
    snow: snow >= 0.3 && visibility < MILE ? 3 : step(snow, [[0.7, 3], [0.3, 2], [0.15, 1]]),
    visibility: visibility < MILE / 4 ? 3 : visibility < MILE ? 2 : visibility < 3 * MILE ? 1 : 0,
    blowing: fresh >= 1 && gust >= 35 ? 2 : 0,
    flood: step(sum('precipitation', SOAK_HOURS) - sum('snowfall', SOAK_HOURS) / 10, [[2, 2]]),
    rain: freezing ? 0 : step(rain, [[0.5, 2], [0.2, 1]]),
    gust: step(gust, [[58, 3], [45, 2], [35, 1]]),
    fresh: step(fresh, [[4, 2], [0.5, 1]]),
  }
  return Math.max(...Object.values(by))
}

/**
 * The hours from index `start` to `end`, as a few stretches: { level, from, to, hours }.
 * Null when nothing in them would get in the way.
 */
export function stormTravel({ hourly, start, end }) {
  const times = hourly.time
  const last = Math.min(end, times.length - 1)
  const rows = []
  for (let i = start; i < last; i++) {
    const level = rateHour(hourly, i)
    const row = rows[rows.length - 1]
    if (row?.level === level) row.to = i + 1
    else rows.push({ level, from: i, to: i + 1 })
  }
  if (!rows.some((r) => r.level > 0)) return null

  // A short lull joins the lesser of the two either side of it. Never the other way
  // round: a bad hour is not averaged into a good stretch.
  for (;;) {
    const lulls = rows
      .map((r, k) => ({ k, hours: r.to - r.from, up: [k - 1, k + 1].filter((n) => rows[n]?.level > r.level) }))
      // An hour on the way up or down between two others is no lull.
      .filter((r) => r.up.length > 1 && r.hours < MIN_HOURS)
      .sort((a, b) => a.hours - b.hours)
    if (!lulls.length) break
    const { k, up } = lulls[0]
    const into = up.sort((a, b) => rows[a].level - rows[b].level)[0]
    rows[into].from = Math.min(rows[into].from, rows[k].from)
    rows[into].to = Math.max(rows[into].to, rows[k].to)
    rows.splice(k, 1)
    for (let n = rows.length - 1; n > 0; n--) {
      if (rows[n].level === rows[n - 1].level) {
        rows[n - 1].to = rows[n].to
        rows.splice(n, 1)
      }
    }
  }

  return rows.map(({ level, from, to }) => ({ level, from: times[from], to: times[to], hours: to - from }))
}

/** The worst of it in a sentence: "Avoid travel from 12 AM to 4 PM Thursday." */
export function travelLead(rows, nowIso) {
  const level = Math.max(...rows.map((r) => r.level))
  if (rows.length === 1) return `${travelWord(level)} all the way through.`
  const when = rows.flatMap((r, k) => (r.level !== level ? []
    : k === 0 && r.from <= nowIso ? `until ${whenWords(r.to, nowIso)}`
    : k === rows.length - 1 ? `from ${whenWords(r.from, nowIso)} on`
    : `from ${spanWords(r, nowIso)}`))
  return `${travelWord(level)} ${when.slice(0, 2).join(', and again ')}${when.length > 2 ? ', and later' : ''}.`
}
