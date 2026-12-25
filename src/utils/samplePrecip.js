import { clock, holdUnits } from './stormBrief'

// Made-up rain and storms, so their cards have something to show while the layout is edited on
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

/** A thunderstorm an hour in and at its worst, as the storm card shows it. */
export function sampleStorm(nowIso) {
  const hour = `${nowIso.slice(0, 13)}:00`
  const to = shift(hour, 5 * 60)
  return {
    kind: 'thunder',
    nowIso,
    say: 'Thunderstorms at their worst now',
    more: holdUnits(`Over by ${clock(to)}`),
    span: { from: shift(hour, -60), to, open: false, levels: [0.4, 1, 0.8, 0.5, 0.3, 0.16].map((height) => ({ kinds: ['thunder'], height, drawn: height })) },
  }
}
