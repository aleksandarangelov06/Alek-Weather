// How likely schools are to close for a storm: a guess from the weather when the buses run, held
// against how much snow is usual here. No service lists real closures, so it never says one is closed.
import { FREEZING_CODES } from './weatherCodes'
import { formatWind, snowText } from './units'

export const CLOSURE_WORDS = ['Unlikely', 'Possible', 'Likely', 'Very likely']
const LEVELS = [0.25, 0.5, 0.8]
const LEAST = 0.12

const OVER_AT = 10 // by this hour of the day, it's settled
const ASK_FROM = 12 // and from this one, tomorrow is the question
const DAY_MS = 86400000

// Inches of snow in a usual winter, and how many overnight tend to close schools there.
const CLOSES_AT = [[0, 1], [5, 1.5], [15, 3], [30, 4.5], [60, 7], [120, 11]]
const TYPICAL_WINTER = 25
// By how that much compares with what's coming.
const SNOW = [[0.3, 0], [0.6, 0.25], [1, 0.55], [1.5, 0.8], [2.5, 0.97]]
const ICE = [[0, 0], [0.02, 0.35], [0.06, 0.6], [0.12, 0.8], [0.3, 0.97]]
const WIND = [[45, 0], [55, 0.3], [65, 0.6], [80, 0.95]]
const COLD = [[0, 0], [10, 0.5], [25, 0.95]] // °F of wind chill under what the place is used to

const ALERTS = [
  [/hurricane warning|typhoon warning/i, 0.95],
  [/blizzard warning|ice storm warning/i, 0.8],
  [/tropical storm warning/i, 0.7],
  [/winter storm warning/i, 0.45],
]

function along(scale, v) {
  if (!(v > scale[0][0])) return scale[0][1]
  for (let k = 1; k < scale.length; k++) {
    const [x1, y1] = scale[k]
    const [x0, y0] = scale[k - 1]
    if (v <= x1) return y0 + ((v - x0) / (x1 - x0)) * (y1 - y0)
  }
  return scale.at(-1)[1]
}

const dateOf = (iso) => iso.slice(0, 10)
const plusDay = (date, n) => new Date(Date.parse(`${date}T00:00Z`) + n * DAY_MS).toISOString().slice(0, 10)

/** Weekends, summer and the holidays nearly every school has. A school's own breaks it can't know. */
export function isSchoolDay(date, { us = true, latitude = 40 } = {}) {
  const day = new Date(`${date}T00:00Z`).getUTCDay()
  if (day === 0 || day === 6) return false
  const [, m, d] = date.split('-').map(Number)
  const md = m * 100 + d
  if (md >= 1224 || md === 101) return false
  if (latitude >= 0 && md > 620 && md < 810) return false
  if (!us) return true
  const nth = Math.ceil(d / 7)
  return !((m === 1 && day === 1 && nth === 3) || (m === 2 && day === 1 && nth === 3)
    || (m === 5 && day === 1 && d > 24) || (m === 9 && day === 1 && nth === 1)
    || (m === 11 && ((day === 4 && nth === 4) || (day === 5 && d >= 23 && d <= 29))))
}

/** The school day in question: today until mid-morning, tomorrow from noon. Null with none. */
export function schoolDay(nowIso, where, always = false) {
  const hour = +nowIso.slice(11, 13)
  const date = hour < OVER_AT ? dateOf(nowIso) : hour >= ASK_FROM ? plusDay(dateOf(nowIso), 1) : null
  return date && (always || isSchoolDay(date, where)) ? date : null
}

/**
 * { date, level: 1 to 3, causes } or null when closing isn't at least possible. `winter` is the
 * snow in a usual winter here, in inches, if known. `b` is the brief (stormBrief.js).
 */
export function closureRisk({ brief: b, hourly, date, winter }) {
  if (!date) return null
  const usual = winter ?? TYPICAL_WINTER
  const at = (h, day = date) => `${day}T${String(h).padStart(2, '0')}:00`
  const eve = plusDay(date, -1)
  // Amounts are stamped at the end of their hour.
  const sum = (key, from, to, when = () => true) => hourly.time.reduce((s, t, i) => (
    t > from && t <= to && when(i) && hourly[key]?.[i] > 0 ? s + hourly[key][i] : s), 0)
  const morning = hourly.time.map((t, i) => (t >= at(5) && t <= at(9) ? i : -1)).filter((i) => i >= 0)
  const those = (key) => morning.map((i) => hourly[key]?.[i]).filter(Number.isFinite)

  const overnight = sum('snowfall', at(18, eve), at(9))
  // What fell the day before has mostly been plowed; what comes in school hours can still close them.
  const snow = overnight + sum('snowfall', at(6, eve), at(18, eve)) * 0.4 + sum('snowfall', at(9), at(15)) * 0.4
  const ice = sum('precipitation', at(0), at(10), (i) => FREEZING_CODES.has(hourly.weather_code?.[i - 1]))
  const gust = Math.max(0, ...those('wind_gusts_10m'))
  const chill = Math.min(99, ...those('apparent_temperature'))
  const used = -5 - Math.min(usual, 80) * 0.3 // a snowy place is used to colder mornings

  const inEffect = b.alertFrom && b.alertTo && b.alertFrom < at(10) && b.alertTo > at(5)
  const causes = [
    { id: 'snow', share: along(SNOW, snow / along(CLOSES_AT, usual)), value: overnight },
    { id: 'ice', share: along(ICE, ice) },
    { id: 'wind', share: along(WIND, gust), value: gust },
    { id: 'cold', share: along(COLD, used - chill) },
  ].filter((c) => c.share >= LEAST).sort((x, y) => y.share - x.share)
  const warned = inEffect ? ALERTS.find(([re]) => re.test(b.event))?.[1] ?? 0 : 0
  const score = Math.max(warned, 1 - causes.reduce((left, c) => left * (1 - c.share), 1))
  const level = LEVELS.filter((from) => score >= from).length
  if (!level) return null
  return { date, level, causes: causes.length ? causes.slice(0, 2) : [{ id: 'alert', value: b.event }] }
}

const CAUSE = {
  snow: (c, units) => (c.value >= 0.5 ? `${snowText(c.value, units)} of snow by 9 AM` : 'snow during the day'),
  ice: () => 'ice on the roads in the morning',
  wind: (c, units) => `gusts to ${formatWind(c.value, units)} in the morning`,
  cold: () => 'dangerous cold at the bus stop',
  alert: (c) => c.value,
}

/** "10.2 cm of snow by 9 AM and ice on the roads in the morning" */
export const closureWhy = (risk, units) => risk.causes.map((c) => CAUSE[c.id](c, units)).join(' and ').replace(/^[a-z]/, (c) => c.toUpperCase())
