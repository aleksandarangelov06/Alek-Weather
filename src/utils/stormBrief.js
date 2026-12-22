// The Storm Center's one reading of a storm. Every number on the page comes from here,
// measured over one window, so no two can disagree.
import { alertTier, HAZARD_ALERTS, isPointAlert, isStormAlert, sortAlerts, stormCenterAlert, stormCenterState } from './stormCenter'
import { officialAmount } from './officialForecast'
import { rainAt } from './rainRate'
import { FREEZING_CODES, SNOW_CODES, THUNDER_CODES } from './weatherCodes'

const HOUR_MS = 3600000
const LEAD_HOURS = 4       // quiet hours shown before a storm
const BACK_HOURS = 24      // the most of a storm under way to show behind us
const MIN_HOURS = 12
const MAX_HOURS = 72
const NEAR_MS = 6 * HOUR_MS // an alert and a forecast this close are the same storm

export const isWindKind = (kind) => kind === 'wind'

const amount = (v) => (Number.isFinite(v) && v > 0 ? v : 0)

// What one hour brings. Amounts are for the hour before each timestamp; gusts are at it.
function measure(hourly, i, kind) {
  if (isWindKind(kind)) return amount(hourly.wind_gusts_10m?.[i])
  return kind === 'snow' ? amount(hourly.snowfall?.[i]) : rainAt(hourly, i)
}

// Rain that ends as snow, or snow that ends as rain, and stays that way: when, and how much.
const TURNS_TO = { snow: { to: 'rain', least: 0.02, total: 0.05 }, rain: { to: 'snow', least: 0.05, total: 0.2 } }
function turning(hours, kind) {
  if (isWindKind(kind) || kind === 'ice') return null
  const { to, least, total } = TURNS_TO[kind] ?? TURNS_TO.rain
  const k = hours.findIndex((h) => h[to] >= least)
  if (k < 1) return null
  const sum = (list, key) => list.reduce((s, h) => s + h[key], 0)
  const from = kind === 'snow' ? 'snow' : 'rain'
  const after = sum(hours.slice(k), to)
  if (after < total || sum(hours.slice(0, k), from) < sum(hours.slice(k), from) * 2) return null
  return { to, at: hours[k].time, amount: after }
}

function isActive(hourly, i, kind) {
  const code = hourly.weather_code?.[i]
  const m = measure(hourly, i, kind)
  switch (kind) {
    case 'wind': return m >= 40
    case 'snow': return m >= 0.05 || SNOW_CODES.has(code)
    case 'ice': return FREEZING_CODES.has(code)
    case 'thunder': return THUNDER_CODES.has(code)
    default: return m >= 0.05
  }
}

function eventKind(event) {
  if (HAZARD_ALERTS.snow.test(event)) return /ice storm|freezing/i.test(event) ? 'ice' : 'snow'
  if (/thunderstorm|tornado/i.test(event)) return 'thunder'
  if (/flood|rain/i.test(event)) return 'rain'
  return 'wind'
}

const LOOK_KIND = { snow: 'snow', rain: 'rain', storm: 'thunder', extreme: 'thunder' }

function alertSpan(alert, fallbackEnd) {
  const p = alert.properties
  const from = +new Date(p.onset ?? p.effective ?? p.sent)
  const to = +new Date(p.ends ?? p.expires)
  if (!Number.isFinite(from)) return null
  return { from, to: Number.isFinite(to) ? to : Math.max(from, fallbackEnd) }
}

// The shortest run of hours holding most of what falls.
function heaviestRun(values, total, share) {
  let best = null
  let sum = 0
  for (let a = 0, b = 0; b < values.length; b++) {
    sum += values[b]
    while (sum - values[a] >= total * share) sum -= values[a++]
    if (sum >= total * share && (!best || b - a < best[1] - best[0])) best = [a, b]
  }
  return best
}

/**
 * The storm at this place, or null when there isn't one.
 *   phase: 'act' (a warning for right here, right now), 'now', 'ahead', or 'alert' (an
 *   alert is out, but the forecast has no storm in it to time).
 * `start` is the current hour's index, `now` the clock, `toMs` a naive local time to ms.
 */
export function stormBrief({ weather, alerts, liveCode, start, now, toMs }) {
  const { hourly } = weather
  const times = hourly.time ?? []
  const state = stormCenterState({ weather, alerts, liveCode, start })
  if (!state) return null
  const ranked = sortAlerts(alerts)
  const urgent = stormCenterAlert(ranked)
  const last = times.length - 1
  // Milliseconds back to the place's own clock, the way the hours are written.
  const offset = Date.parse(`${times[start]}:00Z`) - toMs(times[start])
  const naive = (ms) => new Date(ms + offset).toISOString().slice(0, 16)
  const indexAt = (ms) => {
    const i = times.findIndex((t) => toMs(t) >= ms)
    return i < 0 ? last : i
  }

  // The forecast's storm and the alert's are one when they touch.
  let outlook = state.outlook
  const oFrom = outlook ? toMs(outlook.beganTime ?? outlook.startTime) : NaN
  const oTo = outlook ? toMs(outlook.endTime ?? outlook.lastTime) : NaN
  const spanOf = (a) => alertSpan(a, outlook ? oTo : now + MIN_HOURS * HOUR_MS)
  const touches = (s) => !!s && s.from <= oTo + NEAR_MS && s.to >= oFrom - NEAR_MS
  const stormAlerts = ranked.filter((a) => isStormAlert(a) && alertTier(a.properties) <= 1)
  let alert = urgent ?? stormAlerts.find((a) => !outlook || touches(spanOf(a))) ?? null
  if (outlook && !alert) {
    // An alert due before the forecast's storm comes first; the other can wait its turn.
    const sooner = stormAlerts.find((a) => (spanOf(a)?.from ?? Infinity) < oFrom)
    if (sooner) { alert = sooner; outlook = null }
  } else if (outlook && alert && !touches(spanOf(alert))) outlook = null

  const kind = outlook?.kind ?? (alert ? eventKind(alert.properties.event) : LOOK_KIND[state.kind] ?? 'rain')
  // An advisory for the same weather isn't a storm alert, but it is the official word on it.
  const related = ranked.filter((a) => a === alert || isStormAlert(a) || HAZARD_ALERTS[kind === 'ice' ? 'snow' : kind].test(a.properties?.event ?? ''))
  const span = alert ? spanOf(alert) : null
  const act = !!urgent && (isPointAlert(urgent.properties) || urgent.properties.severity === 'Extreme') && span.from <= now

  // The one window: from the earlier start to the later end.
  const froms = [outlook && oFrom, span?.from].filter(Number.isFinite)
  const tos = [outlook && oTo, span?.to].filter(Number.isFinite)
  const a = Math.max(0, start - BACK_HOURS, froms.length ? indexAt(Math.min(...froms)) : start)
  let b = Math.min(last, Math.max(a + 1, tos.length ? indexAt(Math.max(...tos)) : start + MIN_HOURS))
  // Rain that has turned to snow, or the other way about, is still the same storm.
  if (outlook && !isWindKind(kind)) {
    while (b < last && b - a < MAX_HOURS && (rainAt(hourly, b + 1) >= 0.02 || amount(hourly.snowfall?.[b + 1]) >= 0.05)) b++
  }

  let onset = -1
  let lastActive = -1
  for (let i = a; i <= b; i++) {
    if (!isActive(hourly, i, kind)) continue
    if (onset < 0) onset = i
    lastActive = i
  }
  if (onset < 0 && outlook) {
    onset = indexAt(oFrom)
    lastActive = indexAt(oTo)
  }
  const timed = onset >= 0
  const phase = act ? 'act' : !timed ? 'alert' : onset > start ? 'ahead' : 'now'

  let from = phase === 'ahead' ? Math.max(start, Math.min(a, onset) - LEAD_HOURS, onset - 8)
    : phase === 'now' ? Math.min(onset, start)
    : Math.max(start, Math.min(a, last - 1))
  let to = Math.min(last, from + MAX_HOURS, Math.max(b, from + MIN_HOURS))
  if (to - from < MIN_HOURS) from = Math.max(0, to - MIN_HOURS)

  const hours = []
  for (let i = from; i <= to; i++) {
    hours.push({
      i,
      time: times[i],
      at: toMs(times[i]),
      value: measure(hourly, i, kind),
      rain: rainAt(hourly, i),
      snow: amount(hourly.snowfall?.[i]),
      gust: hourly.wind_gusts_10m?.[i] ?? null,
      thunder: THUNDER_CODES.has(hourly.weather_code?.[i]),
      freezing: FREEZING_CODES.has(hourly.weather_code?.[i]),
    })
  }
  const values = hours.map((h) => h.value)
  const windy = isWindKind(kind)
  const peakAt = values.reduce((best, v, k) => (v > values[best] ? k : best), 0)
  const peak = hours[peakAt]

  let total = null
  let fallen = null
  let worst = null
  let ease = null
  const before = (k) => times[Math.max(0, hours[k].i - 1)]
  if (windy) {
    const strong = peak.value * 0.88
    let p = peakAt
    let q = peakAt
    while (p > 0 && values[p - 1] >= strong) p--
    while (q < values.length - 1 && values[q + 1] >= strong) q++
    worst = { from: hours[p].time, to: times[Math.min(last, hours[q].i + 1)] }
    if (timed) ease = times[Math.min(last, lastActive + 1)]
  } else {
    total = 0
    fallen = 0
    for (const h of hours) {
      total += h.value
      fallen += h.value * Math.min(1, Math.max(0, (now - (h.at - HOUR_MS)) / HOUR_MS))
    }
    if (total >= 0.01) {
      const run = heaviestRun(values, total, 0.75)
      if (run) {
        // A trace at either end isn't the worst of it.
        let [p, q] = run
        while (p < q && values[p] < peak.value * 0.1) p++
        while (q > p && values[q] < peak.value * 0.1) q--
        worst = { from: before(p), to: hours[q].time }
      }
      let sum = 0
      ease = hours.find((h) => (sum += h.value) >= total * 0.9)?.time ?? null
    }
  }
  const gusts = hours.map((h) => h.gust).filter(Number.isFinite)

  return {
    phase,
    kind,
    label: state.label,
    severity: state.score,
    event: alert?.properties.event ?? '',
    // The alert to show for this storm: its own, or the advisory that goes with it.
    alert: alert ?? related[0] ?? null,
    alertFrom: span ? naive(span.from) : null,
    alertTo: span ? naive(span.to) : null,
    onset: timed ? times[onset] : null,
    // The last hour with any of it, or null when it outlasts the forecast looked at.
    end: timed && !(outlook && !outlook.endTime) ? times[Math.min(last, lastActive + (windy ? 1 : 0))] : null,
    worst,
    ease,
    turn: turning(hours, kind),
    hours,
    open: to >= last || to - from >= MAX_HOURS, // no more forecast to say where it ends
    start: hours[0].at,
    finish: hours[hours.length - 1].at,
    nowAt: hours.findIndex((h) => h.i === start),
    peakAt,
    peak,
    total,
    fallen,
    gustMax: gusts.length ? Math.max(...gusts) : null,
    official: officialAmount(related, windy ? 'gust' : kind === 'ice' ? 'ice' : kind === 'snow' ? 'snow' : 'rain'),
  }
}

const dayNumber = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000

export function dayWord(iso, style = 'long') {
  return new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { weekday: style, timeZone: 'UTC' })
}

export function clock(iso) {
  const h = +iso.slice(11, 13)
  const min = iso.slice(14, 16)
  return `${h % 12 || 12}${min && min !== '00' ? `:${min}` : ''} ${h < 12 ? 'AM' : 'PM'}`
}

// "10 PM tonight", "6 AM Wednesday". Always one clock time and one day.
export function whenWords(iso, nowIso, style) {
  const h = +iso.slice(11, 13)
  const today = dayNumber(iso) === dayNumber(nowIso)
  return `${clock(iso)} ${today ? (h >= 18 ? 'tonight' : 'today') : dayWord(iso, style)}`
}

// "2 PM to 7 PM Thursday", "10 PM tonight to 3 AM Wednesday".
export function spanWords({ from, to }, nowIso, style) {
  return `${from.slice(0, 10) === to.slice(0, 10) ? clock(from) : whenWords(from, nowIso, style)} to ${whenWords(to, nowIso, style)}`
}

const heavy = (b) => b.severity >= 60 || (b.kind === 'snow' && (b.official?.value.hi ?? b.total ?? 0) >= 4)

// [name, is it plural]
function stormName(b) {
  switch (b.kind) {
    case 'snow': return [heavy(b) ? 'Heavy snow' : 'Snow', false]
    case 'ice': return ['Freezing rain', false]
    case 'thunder': return [b.severity >= 80 ? 'Severe storms' : 'Thunderstorms', true]
    case 'wind': return [b.severity >= 80 ? 'Damaging winds' : 'Strong winds', true]
    default: return [heavy(b) ? 'Heavy rain' : 'Rain', false]
  }
}

const ACTIONS = [
  [/tornado/i, 'Take shelter now'],
  [/flash flood/i, 'Get to higher ground and stay off flooded roads'],
  [/snow squall/i, 'Stay off the roads for now'],
  [/dust storm/i, 'Pull off the road and wait it out'],
  [/thunderstorm|extreme wind/i, 'Get inside, away from windows'],
  [/hurricane|typhoon|storm surge|tropical/i, 'Follow local evacuation orders'],
]

/** The headline in two parts, [what, when]: together, the one thing to know as a sentence. */
export function briefHead(b, nowIso) {
  if (b.phase === 'act') return [ACTIONS.find(([re]) => re.test(b.event))?.[1] ?? b.event, '']
  if (b.phase === 'alert') return [b.event, `${b.alertFrom > nowIso ? 'starts at' : 'until'} ${whenWords(b.alertFrom > nowIso ? b.alertFrom : b.alertTo, nowIso)}`]
  const [name, plural] = stormName(b)
  if (b.phase === 'ahead') return [name, `${plural ? 'start' : 'starts'} around ${whenWords(b.onset, nowIso)}`]
  if (b.ease && b.ease > nowIso) return [name, `until about ${whenWords(b.ease, nowIso)}`]
  if (b.end && b.end > nowIso) return [name, `easing, done by about ${whenWords(b.end, nowIso)}`]
  return [name, b.end ? 'winding down' : 'with no clear end yet']
}

/** The time the headline counts down to, naive local, or null: [when, what happens then]. */
export function briefCountdown(b, nowIso) {
  const next = b.phase === 'act' ? [b.alertTo, 'left on this warning']
    : b.phase === 'alert' ? (b.alertFrom > nowIso ? [b.alertFrom, 'until it starts'] : [b.alertTo, 'until it ends'])
    : b.phase === 'ahead' ? [b.onset, 'until it starts']
    : b.ease > nowIso ? [b.ease, 'until it eases'] : [b.end, 'until it’s over']
  return next[0] && next[0] > nowIso ? next : null
}

/** "45 min", "6 hr", "2 days": as exact as a forecast can honestly be. */
export function leadWords(minutes) {
  if (minutes < 55) return `${Math.max(5, Math.round(minutes / 5) * 5)} min`
  if (minutes < 36 * 60) return `${Math.round(minutes / 60)} hr`
  return `${Math.round(minutes / 1440)} days`
}

/** The same to the hour: "40 min", "14 hr", "1 day 14 hr". */
export function waitWords(minutes) {
  const hours = Math.round(minutes / 60)
  if (hours < 24) return leadWords(minutes)
  const days = Math.floor(hours / 24)
  return `${days} ${days === 1 ? 'day' : 'days'}${hours % 24 ? ` ${hours % 24} hr` : ''}`
}

/** Keeps each number and its unit on one line. */
export const holdUnits = (text) => text.replace(/(\d) (AM|PM|in|cm|mm|mph|km\/h|m\/s|kn|min|hr)\b/g, '$1\u00a0$2')
