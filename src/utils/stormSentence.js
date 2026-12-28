// The phone's Storm Center opens with what's coming, large, and when, under it.
import { hailSize } from './alertLine'
import { briefCountdown, briefHead, clock, holdUnits, isWindKind, leadWords, spanWords, stormName, whenWords } from './stormBrief'
import { stormSpan } from './stormSpan'
import { formatPrecip, formatWind, snowText } from './units'
import { tornadoSeen } from './warningScene'

const GUSTY = 25 // mph, from where gusts are worth a word
const SEEN = { ground: 'on the ground', radar: 'seen on radar' }
const NAMED_HOURS = 12 // a time this soon needs no day of its own

const plain = (v) => (Number.isInteger(+v.toFixed(1)) ? String(Math.round(v)) : v.toFixed(1))

// "3 to 7 in", "Up to 4 in", "Over 8 in", in the reader's units.
export function rangeText({ lo, hi }, kind, units) {
  const metric = units?.precip === 'mm'
  const snow = kind === 'snow'
  const unit = !metric ? 'in' : snow ? 'cm' : 'mm'
  const per = !metric ? 1 : snow ? 2.54 : 25.4
  const n = (v) => (metric ? String(Math.round(v * per)) : kind === 'ice' ? String(v) : plain(v))
  // No-break spaces, so a number never loses its unit to the next line.
  if (lo == null) return `Up to ${n(hi)}\u00a0${unit}`
  if (hi == null) return `Over ${n(lo)}\u00a0${unit}`
  return n(lo) === n(hi) ? `About ${n(lo)}\u00a0${unit}` : `${n(lo)} to ${n(hi)}\u00a0${unit}`
}

// A tenth of a centimeter is more than a forecast knows once there are a few of them.
function roundAmount(v, kind, units) {
  if (units?.precip === 'mm') {
    if (kind === 'snow' && v * 2.54 >= 2) return `${Math.round(v * 2.54)} cm`
    if (kind !== 'snow' && v * 25.4 >= 10) return `${Math.round(v * 25.4)} mm`
  }
  return kind === 'snow' ? snowText(v, units) : formatPrecip(v, units)
}

const hoursBetween = (from, to) => (Date.parse(`${to}:00Z`) - Date.parse(`${from}:00Z`)) / 3600000
// The day only when the time alone could be mistaken for another one.
export const soonWords = (iso, nowIso) => (hoursBetween(nowIso, iso) < NAMED_HOURS ? clock(iso) : whenWords(iso, nowIso, 'short'))
const capital = (text) => text.replace(/^[a-z]/, (c) => c.toUpperCase())

/** How much is coming, for after "Snow starts around 2 AM": "5 to 8 cm", "about 1.8 cm", "gusts
    to 45 mph". The official amount if there is one. Empty when there's nothing to give. */
export function amountWords(b, units) {
  const o = b.official?.value
  if (isWindKind(b.kind)) {
    const gust = (Number.isFinite(o) ? o : null) ?? b.gustMax ?? 0
    return gust >= GUSTY ? holdUnits(`gusts to ${formatWind(gust, units)}`) : ''
  }
  // Never "more": nothing has started yet where this is said.
  if (o) return rangeText(o, b.kind, units).replace(/^[A-Z]/, (c) => c.toLowerCase())
  const least = b.kind === 'snow' ? 0.1 : 0.02
  return (b.kind === 'snow' || b.kind === 'rain') && b.total >= least ? holdUnits(`about ${roundAmount(b.total, b.kind, units)}`) : ''
}

/**
 * { say, when, more }: "6 cm of snow", "11 PM Thu to 5 AM Fri", and anything else that matters,
 * like "Gusts to 40 mph". Labels, not sentences. `more` can be empty. When it's heaviest is
 * the bar's to show. `b` is the brief (stormBrief.js).
 */
export function stormSentence(b, nowIso, units) {
  const windy = isWindKind(b.kind)
  const more = []
  const done = (say, when) => ({ say: holdUnits(say), when: holdUnits(when), more: holdUnits(more.join(', ')) })

  if (b.phase === 'act') {
    const count = briefCountdown(b, nowIso)
    const left = count && `${leadWords(hoursBetween(nowIso, count[0]) * 60)} left`
    return done(briefHead(b, nowIso)[0], [b.event, SEEN[tornadoSeen(b.alert)], b.hail && `hail up to ${hailSize(b.hail, units)}`, left].filter(Boolean).join(', '))
  }

  const name = stormName(b)[0]
  const falls = b.kind === 'snow' || b.kind === 'rain'
  const least = b.kind === 'snow' ? 0.1 : 0.02
  const hasModel = !windy && b.total >= least
  const o = b.official?.value
  const now = b.phase === 'now'
  // Under way, what's left is the model's to say; the official total is under the graph.
  const official = o && !(now && hasModel && b.kind !== 'ice')

  let what = name
  if (windy) {
    const gust = b.official?.value ?? b.gustMax ?? 0
    if (Number.isFinite(gust) && gust >= GUSTY) what = `Gusts to ${formatWind(gust, units)}`
  } else if (official) {
    what = `${rangeText(o, b.kind, units)} ${o.additional ? 'more' : 'of'} ${b.kind === 'ice' ? 'ice' : b.kind === 'snow' ? 'snow' : 'rain'}`
  } else if (falls && hasModel && !now) {
    what = `${roundAmount(b.total, b.kind, units)} of ${b.kind}`
  }

  if (b.phase === 'alert') {
    // The alert itself is the news; its amount, if it gives one, goes under it.
    if (o != null) more.push(`${what}, official forecast`)
    const [event, when] = briefHead(b, nowIso)
    return done(event, capital(when))
  }
  if (hasModel && !official && !now && b.kind === 'thunder') more.push(`${roundAmount(b.total, b.kind, units)} of rain`)
  if (hasModel && !official && b.kind === 'ice') more.push(`${formatPrecip(b.total, units)} of rain that freezes on contact`)
  if (official) more.push(`Official forecast${o.local ? `, locally ${rangeText({ lo: null, hi: o.local }, b.kind, units).toLowerCase()}` : ''}`)
  if (!windy && b.gustMax >= GUSTY) more.push(`${more.length ? 'gusts' : 'Gusts'} to ${formatWind(b.gustMax, units)}`)

  if (b.hail) more.push(`${more.length ? 'hail' : 'Hail'} up to ${hailSize(b.hail, units)}`)

  if (!now) {
    if (!b.end) return done(what, `From ${whenWords(b.onset, nowIso, 'short')}`)
    if (b.end <= b.onset) return done(what, `Around ${whenWords(b.onset, nowIso, 'short')}`)
    return done(what, spanWords({ from: b.onset, to: b.end }, nowIso, 'short'))
  }

  // When the last of it falls, as on the bar below: what's left is counted to there, not to when it eases.
  const span = stormSpan(b)
  const end = span ? (span.open ? null : span.to) : b.end
  const until = !end ? 'No clear end yet' : end > nowIso ? `Until ${soonWords(end, nowIso)}` : 'Winding down'
  if (falls && hasModel) {
    const left = Math.max(0, b.total - b.fallen)
    if (left < least) return done(`${capital(b.kind)} nearly over`, `${roundAmount(b.total, b.kind, units)} in all`)
    return done(`${roundAmount(left, b.kind, units)} more ${b.kind}`, until)
  }
  return done(what, until)
}
