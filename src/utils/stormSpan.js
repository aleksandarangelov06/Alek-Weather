// The storm as one stretch of time, and what falls and blows in it. It's the brief's own
// window (stormBrief.js), so its times are the ones the headline and the graph give.
import { isWindKind, waitWords } from './stormBrief'
import { MELTS } from './rainRate'
import { WET_RAIN, WET_SNOW } from './stormCenter'
import { intensity } from './stormScene'

const FAINT = 0.16 // the least height that still shows
const GAP = 3 // quiet hours that still leave it one spell

// What an hour brings, top to bottom in the bar where two come at once. `runs` is for
// what goes on past the time it's stamped; what falls is for the hour before its own, so it
// starts one sooner. `trails` is less of it, enough to carry on a spell but not to begin one, so
// it ends when the Rainfall card says.
const BRINGS = [
  { kind: 'ice', is: (h) => h.freezing, runs: 0 },
  { kind: 'snow', is: (h) => h.snow >= 0.05 || h.snowing, trails: (h) => h.snow >= WET_SNOW, runs: 0 },
  { kind: 'thunder', is: (h) => h.thunder, runs: 0 },
  { kind: 'rain', is: (h) => !h.freezing && h.rain >= 0.02, trails: (h) => !h.freezing && h.rain >= WET_RAIN, runs: 0 },
  { kind: 'wind', is: (h) => h.gust >= 40, runs: 1 },
]
export const SPAN_NAMES = { ice: 'Freezing rain', snow: 'Snow', thunder: 'Thunder', rain: 'Rain', wind: 'Strong winds' }

// [first hour, hour it's over by] for each spell.
function spells(hours, { is, trails, runs }) {
  const out = []
  hours.forEach((h, k) => {
    const full = is(h)
    if (!full && !trails?.(h)) return
    const last = out[out.length - 1]
    if (last && k - last[1] <= GAP) last[1] = k
    else if (full) out.push([k, k])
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

const EASE_FROM = 12 // hours: a shorter storm is drawn as it is
const REACH = 4

/**
 * The heights as they're drawn. The Weather Service gives amounts in six-hour blocks, which
 * leave shelves with sudden steps between them that the rain itself won't have. Each hour takes
 * in the ones around it, and the hardest, at `peak`, is still the top. It rises from nothing and
 * falls back to it, unless the forecast runs out first (`open`).
 */
export function eased(heights, peak, open = false) {
  if (heights.length < EASE_FROM) return heights
  const near = (d) => 1 - Math.abs(d) / (REACH + 1)
  const soft = heights.map((_, i) => {
    let sum = 0, of = 0
    for (let k = i - REACH; k <= i + REACH; k++) {
      if (open && k >= heights.length) break
      sum += (heights[k] ?? 0) * near(k - i)
      of += near(k - i)
    }
    return sum / of
  })
  const short = heights[peak] - soft[peak]
  return soft.map((v, i) => {
    if (!heights[i]) return 0 // a lull stays one
    const lift = Math.max(0, near(i - peak)) * short
    return Math.max(FAINT, Math.min(v + lift, heights[peak] - 0.012 * Math.min(REACH, Math.abs(i - peak))))
  })
}

// How hard it comes down in each hour of the bar, 0 to 1 of the storm's own worst, and `drawn`,
// the same smoothed for the chart. `peakTime` is the hardest hour's stamp.
function levels(runs, hours, worst, peakTime, open) {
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
  const heights = all.map(({ kinds, hard }) => (kinds.length ? Math.max(FAINT, Math.min(1, hard / top)) : 0))
  const tallest = Math.max(...heights)
  const named = hours.findIndex((h) => h.time === peakTime) - (all[0]?.kinds[0] === 'wind' ? 0 : 1)
  const drawn = eased(heights, heights[named] >= tallest - 0.02 ? named : heights.indexOf(tallest), open)
  return all.map(({ kinds, parts }, k) => ({ kinds, parts, height: heights[k], drawn: drawn[k] }))
}

/**
 * { from, to, open, mixes, levels, phases }, or null with nothing to time. `open` is when it outlasts
 * the forecast. `mixes` are what falls when, end to end: { kinds, from, to }, no kinds in a lull.
 * `levels` are its hours: { kinds, parts, height, drawn }, `parts` how much of it each kind is, none when only an alert times it.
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
  const open = b.open && end === hours.length - 1
  return {
    from, to, open,
    mixes: runs.map(({ kinds, p, q }) => ({ kinds, from: hours[p].time, to: hours[q].time })),
    levels: levels(runs, hours, b.worst, b.peak?.time, open),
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

/** `said` for a brief: under a warning there are two clocks, so it says which one this is. */
export const saidFor = (b, said) => (b.phase === 'act' ? said.replace(/^Ends/, b.onset ? 'Storm ends' : 'Warning ends') : said)

/** The phase it's in, or null before, after, or with only the one. */
export const phaseAt = (span, nowIso) => span.phases.find((p) => p.name && p.from <= nowIso && nowIso < p.to) ?? null
