// How the forecast for this storm has moved since it was last looked at. Each reading of the storm
// is noted on the phone, and the oldest from the last day is what the present one is held against.
import { isWindKind } from './stormBrief'
import { rangeText } from './stormSentence'
import { formatPrecip, formatWind, snowText } from './units'

const KEY = 'alek-weather-storm-notes'
const HOUR_MS = 3600000
const KEEP_MS = 24 * HOUR_MS
const EVERY_MS = 30 * 60000
const OLD_ENOUGH_MS = 3 * HOUR_MS
const MAX_PLACES = 6
const SAME_HOURS = 18 // a start that moved further than this is another storm

const ms = (iso) => Date.parse(`${iso}:00Z`)
const hoursApart = (a, b) => Math.round((ms(b) - ms(a)) / HOUR_MS)

/** What to remember of a brief (stormBrief.js); null for one with no hours to go by. */
export function stormNote(b, { now, nowIso, source }) {
  if (!b?.onset) return null
  const o = b.official?.value
  const range = o && !isWindKind(b.kind) && !o.additional ? { lo: o.lo, hi: o.hi } : null
  return {
    at: now, iso: nowIso, source: source ?? null, kind: b.kind, from: b.onset, to: b.end, total: b.total, range,
    gust: isWindKind(b.kind) ? (Number.isFinite(o) ? o : b.gustMax) : null,
  }
}

const same = (a, b) => a.kind === b.kind && a.source === b.source && Math.abs(hoursApart(a.from, b.from)) <= SAME_HOURS

/** The note to hold `is` against: the oldest of the same storm from the last day, if it's hours old. */
export const noteBefore = (notes, is) => notes.find((n) => same(n, is) && is.at - n.at >= OLD_ENOUGH_MS && is.at - n.at <= KEEP_MS) ?? null

const mid = ({ lo, hi }) => ((lo ?? hi) + (hi ?? lo)) / 2

function amount(was, is, units) {
  const said = (from, to, text) => `${to > from ? 'up' : 'down'} from ${text}`
  if (isWindKind(is.kind)) {
    return was.gust > 0 && is.gust > 0 && Math.abs(is.gust - was.gust) >= 8 ? said(was.gust, is.gust, `gusts of ${formatWind(was.gust, units)}`) : null
  }
  if (is.kind !== 'snow' && is.kind !== 'rain') return null
  const snow = is.kind === 'snow'
  const least = snow ? 1 : 0.25
  // An official amount against an official one, and a model's against a model's.
  if (!!was.range !== !!is.range) return null
  const [a, z] = is.range ? [mid(was.range), mid(is.range)] : [was.total ?? 0, is.total ?? 0]
  if (Math.abs(z - a) < Math.max(least, Math.max(a, z) * 0.25)) return null
  const text = is.range ? rangeText(was.range, is.kind, units).replace(/^[A-Z]/, (c) => c.toLowerCase()) : snow ? snowText(a, units) : formatPrecip(a, units)
  return said(a, z, text)
}

const moved = (verb, hours) => `${verb} ${Math.abs(hours)} hours ${hours > 0 ? 'later' : 'sooner'}`

/** { since: "Since 8 AM", what: "Up from 4.0 cm, starts 3 hours later" }, or null when little has moved. */
export function stormChange(was, is, units) {
  if (!was) return null
  const start = is.from > is.iso ? hoursApart(was.from, is.from) : 0
  const end = was.to && is.to ? hoursApart(was.to, is.to) : 0
  const parts = [
    amount(was, is, units),
    Math.abs(start) >= 2 ? moved('starts', start) : Math.abs(end) >= 3 ? moved('ends', end) : null,
  ].filter(Boolean)
  if (!parts.length) return null
  const h = +was.iso.slice(11, 13)
  const since = was.iso.slice(0, 10) === is.iso.slice(0, 10) ? `Since ${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}` : 'Since yesterday'
  return { since, what: parts.join(', ').replace(/^[a-z]/, (c) => c.toUpperCase()) }
}

function readAll() {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return all && typeof all === 'object' && !Array.isArray(all) ? all : {}
  } catch { return {} }
}

export function readNotes(place) {
  const notes = readAll()[place]
  return Array.isArray(notes) ? notes.filter((n) => n?.iso && n.from) : []
}

export function saveNote(place, note) {
  const all = readAll()
  const notes = readNotes(place).filter((n) => note.at - n.at <= KEEP_MS)
  if (notes.some((n) => same(n, note) && note.at - n.at < EVERY_MS)) return
  delete all[place] // back in at the end, as the latest
  all[place] = [...notes, note]
  for (const key of Object.keys(all).slice(0, -MAX_PLACES)) delete all[key]
  try { localStorage.setItem(KEY, JSON.stringify(all)) } catch { /* storage off or full */ }
}
