// How far you can see, from the airports around a place. Fog is patchy and a sensor sees only
// a few feet of air, so in damp air no one station is taken at its word unless it's close by.
// Settled on 15 months of reports from eight airports around Baltimore, guessing each one's
// visibility from the others.
import { fetchWithin } from './fetchTimeout'

// Iowa State's archive of airport reports.
export const REPORTS_URL = 'https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py'
// It drops the K from the ids of the lower 48.
export const archiveId = (id) => (/^K[A-Z0-9]{3}$/.test(id) ? id.slice(1) : id)

export const SIGHT_KM = 60 // how far out a station still helps
export const DAMP_HUMIDITY = 90 // drier than this it isn't fog
export const FOG_SIGHT_M = 3219 // two miles
const OWN_WORD_KM = 8 // a sound station this close speaks for the place alone
const LEAST_KM = 5
const LEAST_SEEN_M = 160
const METERS_PER_MILE = 1609.344

// Cloud this low over saturated air is fog or nearly so. At 200 ft or lower a sound sensor
// mostly reads a mile, two at most; at 300 ft, about two.
const SATURATED_HUMIDITY = 97
const VERY_LOW_M = 62
const LOW_CLOUD = [{ baseM: VERY_LOW_M, seenM: 1609 }, { baseM: 93, seenM: FOG_SIGHT_M }]

const lowCloud = (s) => (s.humidity >= SATURATED_HUMIDITY ? LOW_CLOUD.find((l) => s.baseM <= l.baseM) : null)

/**
 * `stations`: [{ km, seenM, humidity, baseM, bad }], nearest first. `baseM` is the lowest cloud
 * that covers most of the sky (Infinity for none), `bad` a sensor known to see too far.
 * Returns { meters, estimated }, or null with nothing to go by.
 */
export function sightFrom(stations) {
  const read = stations.filter((s) => s.seenM != null)
    .map((s) => ({ ...s, capM: Math.min(s.seenM, lowCloud(s)?.seenM ?? Infinity) }))
  if (!read.length) return null
  const [first] = read
  if (first.km <= OWN_WORD_KM && !first.bad) return { meters: first.capM, estimated: first.capM < first.seenM }
  // Of a bad sensor's station only very low cloud counts.
  const sound = read.filter((s) => !s.bad || lowCloud(s)?.baseM === VERY_LOW_M)
  const used = sound.length ? sound : read
  let sum = 0, weights = 0
  for (const s of used) {
    const w = 1 / Math.max(s.km, LEAST_KM)
    sum += w * Math.log(Math.max(s.capM, LEAST_SEEN_M))
    weights += w
  }
  return { meters: Math.exp(sum / weights), estimated: used.length > 1 || used[0].capM < used[0].seenM || used[0] !== first }
}

/** An estimate no finer than it can be: to half a mile from one mile up. */
export function roughSight(meters) {
  const miles = meters / METERS_PER_MILE
  return miles < 1 ? meters : (Math.round(miles * 2) / 2) * METERS_PER_MILE
}

const STORE_KEY = 'alek-weather-sight-sensors'
const KEEP_MS = 90 * 24 * 3600000
const HISTORY_DAYS = 365
const HISTORY_TIMEOUT_MS = 20000
const FAR_MILES = 5
const MIN_REPORTS = 15
const MAX_FAR_SHARE = 0.25 // sound sensors stay under 0.17; Harford County's reads 0.42
const asked = new Set() // once a visit, however it went

function readStore() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') ?? {} } catch { return {} }
}

export const sensorIsBad = (id) => readStore()[id]?.bad === true

/** Whether a year of reports shows a sensor that keeps seeing miles under very low cloud. */
export function seesTooFar(csv) {
  const [head, ...lines] = csv.trim().split('\n')
  const names = head.split(',').map((n) => n.trim())
  const col = (name) => names.indexOf(name)
  const [relh, vsby] = [col('relh'), col('vsby')]
  if (relh < 0 || vsby < 0) return false
  const layers = [1, 2, 3].map((n) => [col(`skyc${n}`), col(`skyl${n}`)])
  let low = 0, far = 0
  for (const line of lines) {
    const cells = line.split(',').map((v) => v.trim())
    if (!cells[vsby] || !(Number(cells[relh]) >= SATURATED_HUMIDITY)) continue
    if (!layers.some(([c, l]) => ['BKN', 'OVC', 'VV'].includes(cells[c]) && cells[l] && Number(cells[l]) <= 200)) continue
    low++
    if (Number(cells[vsby]) >= FAR_MILES) far++
  }
  return low >= MIN_REPORTS && far / low >= MAX_FAR_SHARE
}

/** Looks up the past of a sensor that is seeing miles under very low cloud now. For the next load. */
export async function checkSensor(id, station) {
  if (lowCloud(station)?.baseM !== VERY_LOW_M || !(station.seenM >= FAR_MILES * METERS_PER_MILE)) return
  if (asked.has(id) || Date.now() - (readStore()[id]?.at ?? 0) < KEEP_MS) return
  asked.add(id)
  const q = new URLSearchParams({ station: archiveId(id), tz: 'Etc/UTC', format: 'onlycomma', latlon: 'no', missing: 'empty', report_type: '3' })
  for (const f of ['relh', 'vsby', 'skyc1', 'skyl1', 'skyc2', 'skyl2', 'skyc3', 'skyl3']) q.append('data', f)
  for (const [n, t] of [[1, Date.now() - HISTORY_DAYS * 24 * 3600000], [2, Date.now()]]) {
    const d = new Date(t)
    q.set(`year${n}`, d.getUTCFullYear())
    q.set(`month${n}`, d.getUTCMonth() + 1)
    q.set(`day${n}`, d.getUTCDate())
  }
  try {
    const res = await fetchWithin(`${REPORTS_URL}?${q}`, HISTORY_TIMEOUT_MS)
    if (!res.ok) return
    const bad = seesTooFar(await res.text())
    localStorage.setItem(STORE_KEY, JSON.stringify({ ...readStore(), [id]: { at: Date.now(), bad } }))
  } catch { /* asked again next visit */ }
}
