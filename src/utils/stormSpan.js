// The storm as one stretch of time, and what falls and blows in it. It's the brief's own
// window (stormBrief.js), so its times are the ones the headline and the graph give.
import { isWindKind, waitWords } from './stormBrief'
import { MELTS } from './rainRate'
import { intensity } from './stormScene'

const FAINT = 0.16 // the least height that still shows
const GAP = 3 // quiet hours that still leave it one spell

// What an hour brings, top to bottom in the bar where two come at once. `runs` is for
// what goes on past the time it's stamped; what falls is for the hour before its own, so it
// starts one sooner.
const BRINGS = [
  { kind: 'ice', is: (h) => h.freezing, runs: 0 },
  { kind: 'snow', is: (h) => h.snow >= 0.05 || h.snowing, runs: 0 },
  { kind: 'thunder', is: (h) => h.thunder, runs: 0 },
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
    .map(([p, q]) => [runs ? p : Math.max(0, p - 1), q])
    .filter(([p]) => p < hours.length - 1)
    .map(([p, q]) => [p, Math.min(hours.length - 1, Math.max(p + 1, q + runs))])
}

const plusHour = (iso, n) => new Date(Date.parse(`${iso}:00Z`) + n * 3600000).toISOString().slice(0, 16)
const clamp = (iso, from, to) => (iso < from ? from : iso > to ? to : iso)

// Building, at its worst, easing: { name, from, to } each, whichever of them it has.
function phases(from, to, worst, kind) {
  let a = worst && clamp(worst.from, from, to)
  let z = worst && clamp(worst.to, from, to)
  // A peak of a single moment still gets an hour of the bar.
  if (a && a === z) {
    if (z < to) z = clamp(plusHour(z, 1), from, to)
    else a = clamp(plusHour(a, -1), from, to)
  }
  if (!a || (a === from && z === to)) return [{ name: null, from, to }]
  return [
    { name: 'Building', from, to: a },
    { name: isWindKind(kind) ? 'Strongest' : 'Heaviest', from: a, to: z, worst: true },
    { name: 'Easing', from: z, to },
  ].filter((p) => p.from < p.to)
}

// How much of an hour each kind in it is, by the water in it. Thunder has none to weigh, so it
// takes half beside what does.
function shares(kinds, { rain, snow, freezing }) {
  const water = { ice: freezing ? rain : 0, rain: freezing ? 0 : rain, snow: snow / MELTS }
  const falling = kinds.filter((k) => k in water)
  const sum = falling.reduce((s, k) => s + water[k], 0)
  const room = falling.length && falling.length < kinds.length ? 0.5 : 1
  return Object.fromEntries(kinds.map((k) => [k, !falling.includes(k) ? (falling.length ? 0.5 : 1)
    : room * (sum > 0 ? water[k] / sum : 1 / falling.length)]))
}

// How hard it comes down in each hour of the bar, 0 to 1 of the storm's own worst.
function levels(runs, hours, worst) {
  const all = runs.flatMap(({ kinds, p, q }) => Array.from({ length: q - p }, (_, n) => {
    if (!kinds.length) return { kinds, hard: 0, parts: {} }
    const k = p + n
    const fell = ({ rain, snow }) => Math.max(intensity('rain', rain), intensity('snow', snow))
    return {
      kinds,
      parts: shares(kinds, hours[k + 1]),
      worst: !!worst && worst.from <= hours[k].time && hours[k].time < worst.to,
      hard: kinds[0] === 'wind' ? intensity('wind', hours[k].gust) : fell(hours[k + 1]),
    }
  }))
  // Rain and snow have scales of their own, so what follows can't outdo the storm's worst.
  const top = Math.max(...all.filter((h) => h.worst || !all.some((o) => o.worst)).map((h) => h.hard)) || 1
  return all.map(({ kinds, parts, hard }) => ({ kinds, parts, height: kinds.length ? Math.max(FAINT, Math.min(1, hard / top)) : 0 }))
}

/**
 * { from, to, open, mixes, levels, phases }, or null with nothing to time. `open` is when it outlasts
 * the forecast. `mixes` are what falls when, end to end: { kinds, from, to }, no kinds in a lull.
 * `levels` are its hours: { kinds, parts, height }, `parts` how much of it each kind is, none when only an alert times it.
 */
export function stormSpan(b) {
  if (!b.onset) {
    if (!b.alertFrom || !b.alertTo) return null
    return { from: b.alertFrom, to: b.alertTo, open: false, mixes: [], levels: [], phases: phases(b.alertFrom, b.alertTo) }
  }
  const hours = b.hours.slice(Math.max(0, b.hours.findIndex((h) => h.time === b.onset)))
  if (hours.length < 2) return null
  const found = BRINGS.map((what) => ({ kind: what.kind, spells: spells(hours, what) })).filter((l) => l.spells.length)
  const end = found.length ? Math.max(...found.flatMap((l) => l.spells.map((s) => s[1]))) : hours.length - 1
  // Wind takes the bar only when nothing falls; with rain or snow it's in the text as gusts.
  const falling = found.filter((l) => l.kind !== 'wind')
  const shown = falling.length ? falling : found

  const runs = []
  for (let k = 0; k < end; k++) {
    const kinds = shown.filter((l) => l.spells.some(([p, q]) => p <= k && k < q)).map((l) => l.kind)
    // One kind's last stamp and the next one's first are an hour apart with no lull between.
    if (kinds.length && runs.length > 1 && !runs.at(-1).kinds.length && runs.at(-1).q - runs.at(-1).p === 1) {
      runs.pop()
      runs.at(-1).q++
    }
    const last = runs.at(-1)
    if (last && last.kinds.join() === kinds.join()) last.q++
    else runs.push({ kinds, p: k, q: k + 1 })
  }
  const from = hours[0].time
  const to = hours[end].time
  return {
    from, to, open: b.open && end === hours.length - 1,
    mixes: runs.map(({ kinds, p, q }) => ({ kinds, from: hours[p].time, to: hours[q].time })),
    levels: levels(runs, hours, b.worst),
    phases: phases(from, to, b.worst, b.kind),
  }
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

/** The phase it's in, or null before, after, or with only the one. */
export const phaseAt = (span, nowIso) => span.phases.find((p) => p.name && p.from <= nowIso && nowIso < p.to) ?? null
