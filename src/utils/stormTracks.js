import { fetchWithin } from './fetchTimeout'

// Where strong storms are heading: the cells each NEXRAD station tracks from scan to scan, as
// Iowa State publishes them. Measured motion, not a forecast. US only.

const URL = 'https://mesonet.agron.iastate.edu/geojson/nexrad_attr.geojson'
const TIMEOUT_MS = 8000
const FRESH_MS = 60 * 1000 // the feed's own cache time

// A storm worth an arrow: heavy rain, with some depth to it.
const MIN_DBZ = 45
const MIN_VIL = 5
const MIN_KT = 5 // 0 is a cell not tracked for long enough to tell
const MAX_KT = 100
const MAX_AGE_SEC = 20 * 60
// Two stations often track one storm: closer than this, they are the same.
const SAME_NM = 6
// A cell going nothing like the ones around it is a tracking slip.
const NEAR_NM = 80
const MIN_NEAR = 3
const MAX_OFF_DEG = 75

const RAD = Math.PI / 180

function apartNm(a, b) {
  const x = (b.lon - a.lon) * Math.cos(((a.lat + b.lat) / 2) * RAD)
  return Math.hypot(x, b.lat - a.lat) * 60
}

const turn = (a, b) => Math.abs(((a - b + 540) % 360) - 180)

function goesWithTheRest(cell, cells) {
  let x = 0, y = 0, n = 0
  for (const c of cells) {
    if (c === cell || apartNm(c, cell) > NEAR_NM) continue
    x += Math.cos(c.toward * RAD)
    y += Math.sin(c.toward * RAD)
    n++
  }
  return n < MIN_NEAR || turn((Math.atan2(y, x) / RAD + 360) % 360, cell.toward) <= MAX_OFF_DEG
}

/** The feed as strong, moving storms, strongest first: [{ lat, lon, toward, kt, time }]. */
export function parseStormTracks(geo) {
  const cells = (geo?.features ?? []).map((f) => {
    const p = f.properties ?? {}
    const [lon, lat] = f.geometry?.coordinates ?? []
    // `drct` is where the storm comes from, as with wind.
    return {
      lat, lon, toward: (p.drct + 180) % 360, kt: p.sknt, time: Date.parse(p.valid) / 1000,
      dbz: p.max_dbz, vil: p.vil,
    }
  }).filter((c) => [c.lat, c.lon, c.toward, c.time].every(Number.isFinite)
    && c.dbz >= MIN_DBZ && c.vil >= MIN_VIL && c.kt >= MIN_KT && c.kt <= MAX_KT)
  const out = []
  for (const c of cells.filter((x) => goesWithTheRest(x, cells)).sort((a, b) => b.dbz - a.dbz || b.vil - a.vil)) {
    if (!out.some((o) => apartNm(o, c) < SAME_NM)) out.push(c)
  }
  return out.map(({ lat, lon, toward, kt, time }) => ({ lat, lon, toward, kt, time }))
}

/** Where a storm is `minutes` on, going as it is now: [lat, lon]. */
export function ahead({ lat, lon, toward, kt }, minutes) {
  const deg = (kt * minutes) / 60 / 60 // a degree of latitude is 60 nautical miles
  return [
    lat + deg * Math.cos(toward * RAD),
    lon + (deg * Math.sin(toward * RAD)) / Math.cos(lat * RAD),
  ]
}

/** Each storm where it was on a radar frame of `time` (seconds): [{ at: [lat, lon], toward }]. */
export function arrowsAt(storms, time) {
  return storms.filter((s) => Math.abs(time - s.time) <= MAX_AGE_SEC)
    .map((s) => ({ at: ahead(s, (time - s.time) / 60), toward: s.toward }))
}

let hit = null

export function fetchStormTracks() {
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.promise
  const mine = {
    at: Date.now(),
    promise: fetchWithin(URL, TIMEOUT_MS)
      .then((r) => { if (!r.ok) throw new Error(`storm tracks ${r.status}`); return r.json() })
      .then(parseStormTracks)
      .catch((e) => { if (hit === mine) hit = null; throw e }),
  }
  hit = mine
  return mine.promise
}
