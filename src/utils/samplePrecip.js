import { clock, holdUnits } from './stormBrief'

// Made-up rain, snow and storms, so their cards have something to show while the layout is edited on
// a dry day. `nowIso` is the place's own clock, "2026-12-23T14:20".
const shift = (iso, minutes) => new Date(Date.parse(`${iso}:00Z`) + minutes * 60000).toISOString().slice(0, 16)

/** A shower over the next two hours, as rainSoon() takes it. */
export function sampleShower(nowIso) {
  const quarter = shift(nowIso, -(+nowIso.slice(14, 16) % 15))
  const precipitation = [0, 0.01, 0.02, 0.045, 0.06, 0.04, 0.015, 0]
  return {
    minutely: { time: precipitation.map((_, i) => shift(quarter, (i + 1) * 15)), precipitation },
    current: { time: quarter, temperature_2m: 50 },
    liveCode: 3,
  }
}

/** Rain since two hours ago that ends as snow in five, as the forecast's hours. */
export function sampleSpell(nowIso) {
  const hour = `${nowIso.slice(0, 13)}:00`
  const at = Array.from({ length: 24 }, (_, i) => i - 8)
  const snowfall = at.map((h) => (h >= 3 && h <= 5 ? 0.3 : 0))
  return {
    time: at.map((h) => shift(hour, h * 60)),
    snowfall,
    // Melted snow counts here too, seven inches to one.
    precipitation: at.map((h, i) => (h >= -1 && h <= 5 ? 0.06 : 0) + snowfall[i] / 7),
    temperature_2m: at.map(() => 36),
  }
}

/** A thunderstorm an hour in and at its worst, as the storm card shows it. */
export function sampleStorm(nowIso) {
  const hour = `${nowIso.slice(0, 13)}:00`
  const to = shift(hour, 5 * 60)
  return {
    kind: 'thunder',
    nowIso,
    say: 'At its worst now',
    more: holdUnits(`Over by ${clock(to)}`),
    span: { from: shift(hour, -60), to, open: false, levels: [0.4, 1, 0.8, 0.5, 0.3, 0.16].map((height) => ({ height })) },
  }
}
