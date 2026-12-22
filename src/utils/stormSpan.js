// The storm as one stretch of time, and what falls and blows in it. It's the brief's own
// window (stormBrief.js), so its times are the ones the headline and the graph give.
import { spanWords, waitWords, whenWords } from './stormBrief'

const GAP = 3 // quiet hours that still leave it one spell

// What an hour brings, in the order the bar shows them where two come at once. `runs` is for
// what goes on past the time it's stamped; amounts are for the hour before theirs.
const BRINGS = [
  { kind: 'ice', is: (h) => h.freezing, runs: 1 },
  { kind: 'snow', is: (h) => h.snow >= 0.05, runs: 0 },
  { kind: 'thunder', is: (h) => h.thunder, runs: 1 },
  { kind: 'rain', is: (h) => !h.freezing && h.rain >= 0.02, runs: 0 },
  { kind: 'wind', is: (h) => h.gust >= 40, runs: 1 },
]
export const SPAN_NAMES = { ice: 'Freezing rain', snow: 'Snow', thunder: 'Thunder', rain: 'Rain', wind: 'Strong winds' }

// [first hour, hour it's over by] for each spell.
function spells(hours, { is, runs }) {
  const out = []
  hours.forEach((h, k) => {
    if (!is(h)) return
    const last = out[out.length - 1]
    if (last && k - last[1] <= GAP) last[1] = k
    else out.push([k, k])
  })
  return out
    .filter(([p]) => p < hours.length - 1)
    .map(([p, q]) => [p, Math.min(hours.length - 1, Math.max(p + 1, q + runs))])
}

/**
 * { from, to, open, parts, lanes }, or null with nothing to time. `open` is when it outlasts
 * the forecast. `parts` are the bar's pieces, by the hour: { kind, hours }, kind null in a lull.
 * `lanes` are the same by kind: { kind, spells: [{ from, to }] }.
 */
export function stormSpan(b) {
  if (!b.onset) return b.alertFrom && b.alertTo ? { from: b.alertFrom, to: b.alertTo, open: false, parts: [], lanes: [] } : null
  const hours = b.hours.slice(Math.max(0, b.hours.findIndex((h) => h.time === b.onset)))
  if (hours.length < 2) return null
  const found = BRINGS.map((what) => ({ kind: what.kind, spells: spells(hours, what) }))
    .filter((l) => l.spells.length)
    .sort((x, y) => x.spells[0][0] - y.spells[0][0])
  const end = found.length ? Math.max(...found.flatMap((l) => l.spells.map((s) => s[1]))) : hours.length - 1

  const parts = []
  for (let k = 0; k < end; k++) {
    const on = (kind) => found.find((l) => l.kind === kind)?.spells.some(([p, q]) => p <= k && k < q)
    const kind = BRINGS.find((what) => on(what.kind))?.kind ?? null
    // One kind's last stamp and the next one's first are an hour apart with no lull between.
    if (kind && parts.length > 1 && !parts.at(-1).kind && parts.at(-1).hours === 1) {
      parts.pop()
      parts.at(-1).hours++
    }
    const last = parts[parts.length - 1]
    if (last?.kind === kind) last.hours++
    else parts.push({ kind, hours: 1 })
  }
  const lanes = found.map(({ kind, spells: list }) => ({ kind, spells: list.map(([p, q]) => ({ from: hours[p].time, to: hours[q].time })) }))
  return { from: hours[0].time, to: hours[end].time, open: b.open && end === hours.length - 1, parts, lanes }
}

const minutes = (from, to) => (Date.parse(`${to}:00Z`) - Date.parse(`${from}:00Z`)) / 60000

/** Where it stands: { said: "Starts in 1 day 14 hr", past: 0 to 1, how much of it is over }. */
export function spanStatus({ from, to, open }, nowIso) {
  const past = Math.min(1, Math.max(0, minutes(from, nowIso) / minutes(from, to)))
  const said = nowIso < from ? `Starts in ${waitWords(minutes(nowIso, from))}`
    : open ? 'Under way'
    : nowIso < to ? `Ends in ${waitWords(minutes(nowIso, to))}`
    : 'Winding down'
  return { said, past }
}

/** A lane's hours in words, one line to each spell. */
export function laneWords({ spells: list }, { to, open }, nowIso) {
  const line = (s) => {
    const onward = open && s.to === to
    if (s.from <= nowIso && nowIso < s.to) return onward ? 'Now' : `Until ${whenWords(s.to, nowIso, 'short')}`
    return onward ? `From ${whenWords(s.from, nowIso, 'short')}` : spanWords(s, nowIso, 'short')
  }
  const left = list.filter((s) => s.to > nowIso)
  if (!left.length) return ['Over']
  return left.length > 2 ? [line(left[0]), `${line(left[1])}, and later`] : left.map(line)
}
