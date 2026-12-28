// How thick the ice gets on trees, wires and steps through a storm (IceBuildup.jsx).
import { ICE_STICKS } from './outageRisk'

/** Inches from which ice does its damage, by the NWS's rule of thumb. */
export const ICE_MARKS = [
  { at: 0.25, label: 'Branches break' },
  { at: 0.5, label: 'Long power outages' },
]
const LEAST = 0.01

/**
 * { total, points: [{ time, ice }], from, to, now } for a brief (stormBrief.js), or null with next
 * to none. The ice is the NWS's own forecast where there is one, else the share of the freezing
 * rain that stays on. An alert's amount, when it gives one, sets the total. `now` is what's on already.
 */
export function iceBuildup({ brief: b, hourly, nowIso }) {
  const adds = b.hours.map((h) => hourly.ice_accumulation?.[h.i] ?? (h.freezing ? h.rain * ICE_STICKS : 0))
  const sum = adds.reduce((s, v) => s + v, 0)
  const o = b.kind === 'ice' ? b.official?.value : null
  const said = o ? ((o.lo ?? o.hi) + (o.hi ?? o.lo)) / 2 : null
  const total = said ?? sum
  if (!(sum > 0) || total < LEAST) return null
  const first = adds.findIndex((v) => v > 0)
  const last = adds.findLastIndex((v) => v > 0)
  let ice = 0
  const points = [{ time: b.hours[first].from, ice: 0 }]
  for (let k = first; k <= last; k++) points.push({ time: b.hours[k].time, ice: ice += (adds[k] / sum) * total })
  const done = points.findLast((p) => p.time <= nowIso)
  const next = points.find((p) => p.time > nowIso)
  const minutes = (iso) => Date.parse(`${iso}:00Z`) / 60000
  const now = !done ? 0 : !next ? total
    : done.ice + (next.ice - done.ice) * ((minutes(nowIso) - minutes(done.time)) / (minutes(next.time) - minutes(done.time)))
  return { total, points, from: points[0].time, to: points.at(-1).time, now }
}

/** What that much ice does, in a sentence. */
export function iceMeans(total) {
  if (total >= 0.5) return 'Enough to bring down trees and lines, with power out for days.'
  if (total >= 0.25) return 'Enough to break branches and bring down power lines.'
  if (total >= 0.1) return 'Trees and wires get a coat, and untreated roads turn to ice.'
  return 'A thin glaze: enough to make steps, bridges and roads slick.'
}
