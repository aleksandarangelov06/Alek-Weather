import { MRMS_BASE, fetchLiveTimes, inLiveMrms, inMrmsDomain, liveMrmsImageUrl, liveTypeUrl } from '../utils/mrms'
import { isHailPixel } from '../utils/radarColors'
import { fetchWithin } from '../utils/fetchTimeout'

const RADAR_TIMEOUT_MS = 6000
// Shorter for the live server: MRMS_BASE is still there to ask.
const LIVE_TIMEOUT_MS = 3000

const FRAMES_URL = 'https://api.rainviewer.com/public/weather-maps.json'
const SAMPLE_Z   = 7   // RainViewer's radar native max zoom — the finest detail served
const TILE_SIZE  = 256
const WINDOW     = 1   // sample a (2*WINDOW+1)^2 px box around the point for robustness
const SOLID_ALPHA = 200 // at/above this a pixel is inside an echo, not on its smoothed edge

const MRMS_MAX_AGE_MS = 15 * 60 * 1000

// lon/lat → fractional slippy-map tile coordinates at zoom z (Web Mercator).
function project(lat, lon, z) {
  const n = 2 ** z
  const latRad = (lat * Math.PI) / 180
  return {
    x: ((lon + 180) / 360) * n,
    y: ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n,
  }
}

export const MRMS_RAMP = [
  [0,  152, 168, 184],
  [1,  136, 136, 184],
  [3,  104, 120, 168],
  [7,   72, 104, 168],
  [14,  88, 136, 184],
  [18,  88, 168, 200],
  [20,  88, 184, 200],
  [22,  88, 200, 184],
  [24,  88, 216, 168],
  [27,  56, 216, 104],
  [30,  24, 216,  40],
  [32,   8, 200,  24],
  [36,   8, 152,  24],
  [40,   8, 120,   8],
  [43,   8,  88,   8],
  [45,  56, 120,   8],
  [46, 104, 152,   8],
  [47, 152, 168,   8],
  [48, 200, 200,   8],
  [50, 248, 232,   8],
  [55, 248, 184,   8],
  [60, 248,  56,   8],
  [65, 200,   8,   8],
  [70, 248,   8, 248],
]

const RAMP_MAX_DIST = 40

export function mrmsDbz(rgba) {
  const [r, g, b, a] = String(rgba).split(/\s+/).map(Number)
  if (![r, g, b, a].every(Number.isFinite)) return null
  if (a === 0) return -Infinity
  let best = Infinity, dbz = null
  for (let i = 0; i < MRMS_RAMP.length - 1; i++) {
    const [d0, r0, g0, b0] = MRMS_RAMP[i]
    const [d1, r1, g1, b1] = MRMS_RAMP[i + 1]
    const sr = r1 - r0, sg = g1 - g0, sb = b1 - b0
    const len2 = sr * sr + sg * sg + sb * sb
    const u = Math.max(0, Math.min(1, ((r - r0) * sr + (g - g0) * sg + (b - b0) * sb) / len2))
    const dr = r - (r0 + u * sr), dg = g - (g0 + u * sg), db = b - (b0 + u * sb)
    const dist = Math.sqrt(dr * dr + dg * dg + db * db)
    if (dist < best) { best = dist; dbz = d0 + u * (d1 - d0) }
  }
  return best <= RAMP_MAX_DIST ? dbz : null
}

export const RAIN_DBZ = 20
export const SNOW_DBZ = 15
export const STRONG_DBZ = 35

const NEIGHBOUR_KM = 1.5
function samplePoints(lat, lon) {
  const dLat = NEIGHBOUR_KM / 111.32
  const dLon = NEIGHBOUR_KM / (111.32 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)))
  return [[lon, lat], [lon, lat + dLat], [lon, lat - dLat], [lon + dLon, lat], [lon - dLon, lat]]
}

const SWEEP_GAP_MAX_MS = 12 * 60 * 1000

export function mrmsSweeps(samples, pointCount, now = Date.now()) {
  if (!Array.isArray(samples) || !samples.length) return null
  const byTime = new Map()
  for (const s of samples) {
    const t = s?.attributes?.idp_validtime
    const i = s?.locationId
    if (!Number.isFinite(t) || !Number.isInteger(i) || i < 0 || i >= pointCount) continue
    if (!byTime.has(t)) byTime.set(t, Array(pointCount).fill(null))
    byTime.get(t)[i] = mrmsDbz(s.value)
  }
  const times = [...byTime.keys()].sort((a, b) => b - a)
  if (!times.length) return null
  if (now - times[0] > MRMS_MAX_AGE_MS) return null  // no live sweep to speak for now
  const sweeps = [{ time: times[0], points: byTime.get(times[0]) }]
  if (times[1] != null && times[0] - times[1] <= SWEEP_GAP_MAX_MS) {
    sweeps.push({ time: times[1], points: byTime.get(times[1]) })
  }
  return sweeps
}

function loadImage(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    // An <img> has no abort signal, so the limit is a timer here.
    const timer = setTimeout(() => { img.src = ''; reject(new Error('Radar tile timed out')) }, timeoutMs)
    img.onload = () => { clearTimeout(timer); resolve(img) }
    img.onerror = (e) => { clearTimeout(timer); reject(e) }
    img.src = url
  })
}

// Where samplePoints' five points sit in a 3 by 3 image centred on the place, whose pixels
// are NEIGHBOUR_KM apart: the middle, then north, south, east, west.
const LIVE_PIXELS = [4, 1, 7, 5, 3]

// The area those nine pixels cover.
function around(lat, lon) {
  const pts = samplePoints(lat, lon)
  const dLat = pts[1][1] - lat, dLon = pts[3][0] - lon
  return [lon - 1.5 * dLon, lat - 1.5 * dLat, lon + 1.5 * dLon, lat + 1.5 * dLat]
}

async function ninePixels(url) {
  const img = await loadImage(url, LIVE_TIMEOUT_MS)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 3
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0)
  return ctx.getImageData(0, 0, 3, 3).data
}

// Hail comes only from an echo this strong, so a weaker one isn't asked about.
const HAIL_DBZ = 50

/** Hail over the spot itself, and not from a lone pixel. `px` is nine pixels of the type map. */
export function hailOverhead(px) {
  const hail = Array.from({ length: 9 }, (_, i) => px[i * 4 + 3] >= 128 && isHailPixel(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]))
  return hail[4] && hail.filter(Boolean).length >= 3
}

async function sampleHail(lat, lon, sweeps) {
  if (!(sweeps?.[0]?.points[0] >= HAIL_DBZ)) return false
  try {
    return hailOverhead(await ninePixels(liveTypeUrl({ bbox: around(lat, lon), size: 3 })))
  } catch { return false }
}

async function sampleLiveMrms(lat, lon) {
  const times = (await fetchLiveTimes(LIVE_TIMEOUT_MS)).slice(-2)
  const pts = samplePoints(lat, lon)
  const bbox = around(lat, lon)
  const samples = await Promise.all(times.map(async (time) => {
    const px = await ninePixels(liveMrmsImageUrl({ bbox, size: 3, time, srs: 'EPSG:4326' }))
    return LIVE_PIXELS.map((p, locationId) => ({
      locationId,
      attributes: { idp_validtime: time },
      value: px.slice(p * 4, p * 4 + 4).join(' '),
    }))
  }))
  return mrmsSweeps(samples.flat(), pts.length)
}

async function sampleMrms(lat, lon) {
  const pts = samplePoints(lat, lon)
  const q = new URLSearchParams({
    geometry: JSON.stringify({ points: pts, spatialReference: { wkid: 4326 } }),
    geometryType: 'esriGeometryMultipoint',
    returnFirstValueOnly: 'false',
    outFields: 'idp_validtime',
    f: 'json',
  })
  const data = await fetchWithin(`${MRMS_BASE}/getSamples?${q}`, RADAR_TIMEOUT_MS).then(r => r.json())
  return mrmsSweeps(data?.samples, pts.length)
}

// How readily the radar overrides the forecast (Settings > Sources > Sensitivity).
// rain/snow: the echo, in dBZ, that counts as precipitation falling here.
// strong: the echo that counts on a single new sweep, before a second confirms it.
// clearGap: how far under the rain/snow level a nearby echo may be while the
// spot is still called dry. Higher clears a forecast more readily.
export const RADAR_SENSITIVITY_KEY = 'alek-weather-radar-sensitivity'
// How readily the radar overrides the forecast (Settings > Sources > Enhanced accuracy).
// rain/snow: the echo, in dBZ, that counts as precipitation falling here.
// strong: the echo that counts on a single new sweep, before a second confirms it.
// clearGap: how far under the rain/snow level a nearby echo may be while the
// spot is still called dry. Higher clears a forecast more readily.
// overheadWins: when the radar can't call it, what it does see over the spot
// still beats a forecast (see radarVerdict's forecastPrecip).
// sheet: an echo at least this strong over the spot and every point around it
// is light rain or snow, though under the rain/snow level: one weak reading can
// be noise, a solid sheet of them is drizzle reaching the ground.
export const RADAR_SENSITIVITY = {
  light:    { rain: 25, snow: 20, strong: 40, clearGap: -10, overheadWins: false, sheet: Infinity },
  balanced: { rain: RAIN_DBZ, snow: SNOW_DBZ, strong: STRONG_DBZ, clearGap: 0, overheadWins: true, sheet: 12 },
  strong:   { rain: 15, snow: 10, strong: 30, clearGap: 10, overheadWins: true, sheet: 10 },
}

// Under this a faint echo over the spot is haze, clutter or rain drying up on
// the way down: nothing reaching the ground.
export const FAINT_FLOOR_DBZ = 10
// Snow reflects far less than rain: light snow often reads under 10 dBZ. Forecast snow
// stands under any echo, unless a nearby station reports it dry.
const SNOW_FAINT_FLOOR_DBZ = 0

export function radarSensitivity() {
  try {
    const v = localStorage.getItem(RADAR_SENSITIVITY_KEY)
    return Object.hasOwn(RADAR_SENSITIVITY, v ?? '') ? v : 'balanced'
  } catch { return 'balanced' }
}

// One sweep over the spot (points[0]) and four neighbours 1.5 km out.
// verdict: true dry, false precipitating, null can't call it, and then why:
// 'nearby' (nothing overhead, rain close by), 'faint' (an echo overhead too weak
// to count; faintDbz is its strength), 'edge' (a real echo overhead, little
// around it) or 'unknown' (overhead unreadable). A false verdict says 'rain', or
// 'sheet' when it is a solid sheet of light echo under the threshold.
export function sweepVerdict(points, threshold, clearThreshold = threshold, sheetThreshold = Infinity) {
  const centre = points[0]
  if (centre == null) return { verdict: null, dbz: null, reason: 'unknown' }
  const known = points.filter(v => v != null)
  const sorted = [...known].sort((a, b) => a - b)
  const median = sorted.length >= 3 ? sorted[Math.floor(sorted.length / 2)] : centre
  const dbz = Number.isFinite(median) ? median : null
  const nearby = known.some(v => v >= clearThreshold)
  if (centre === -Infinity && !nearby) return { verdict: true, dbz: null, reason: 'dry' }
  if (centre !== -Infinity && dbz != null && dbz >= threshold) return { verdict: false, dbz, reason: 'rain' }
  if (known.length >= 4 && known.every(v => v >= sheetThreshold)) return { verdict: false, dbz, reason: 'sheet' }
  if (centre === -Infinity) return { verdict: null, dbz, reason: 'nearby' }
  // A real echo over the spot with little around it: the rim of a cell.
  if (centre >= threshold) return { verdict: null, dbz, reason: 'edge' }
  return { verdict: null, dbz, reason: 'faint', faintDbz: centre }
}

// The radar's call for right now from the newest sweep and, when there is one,
// the sweep before it. reason says why when clear is null: 'nearby', 'faint',
// 'edge', 'starting' (a new echo, not yet confirmed), 'ending' (rain just
// stopped) or 'unknown'.
//
// forecastPrecip: the app is showing precipitation only because a forecast says
// so (not a station or a warning). Then, at levels where overheadWins, what the
// radar sees overhead beats it even when it can't make a full call: nothing
// overhead is dry, and a faint echo is precipitation only as heavy as the echo.
//
// foggy: stations put fog here. Then only an echo that counts as rain anywhere else, and that
// the radar card would call rain here too, takes its place: not a faint one or a sheet of them.
export function radarVerdict(obs, { snowy = false, sensitivity = radarSensitivity(), forecastPrecip = false, stationDry = false, foggy = false } = {}) {
  const none = { clear: null, dbz: null, trend: null, reason: null }
  if (!obs) return none
  if (obs.source !== 'mrms') {
    const clear = obs.verdict ?? null
    return { ...none, clear, reason: clear === true ? 'dry' : clear === false ? 'rain' : 'edge' }
  }
  const level = RADAR_SENSITIVITY[sensitivity] ?? RADAR_SENSITIVITY.balanced
  const threshold = snowy ? level.snow : level.rain
  const fogStands = foggy && !snowy
  const sheet = fogStands ? Infinity : Math.min(level.sheet, threshold)
  const [newest, prev] = (obs.sweeps ?? []).map(s => sweepVerdict(s.points, threshold, threshold + level.clearGap, sheet))
  if (!newest) return none

  let clear, trend = null, reason
  if (!prev || newest.verdict === prev.verdict) {
    // reason: the newest sweep's, so a sheet stays a sheet beside one of rain.
    clear = newest.verdict; reason = newest.reason
  } else if (newest.verdict === false) {
    clear = newest.dbz >= level.strong ? false : null
    trend = prev.verdict === true ? 'starting' : null
    reason = clear === false ? newest.reason : 'starting'
  } else if (prev.verdict === false) {
    clear = null; trend = 'ending'; reason = 'ending'
  } else {
    // Clear now after a weak or unknown sweep: nothing was falling either time.
    clear = newest.verdict; reason = newest.reason
  }

  let dbz = clear === false ? newest.dbz : null
  if (clear === null && forecastPrecip && level.overheadWins) {
    // Rain that just ended is judged by what the newest sweep sees overhead.
    const overhead = reason === 'ending' ? newest.reason : reason
    if (overhead === 'dry' || overhead === 'nearby') clear = true
    else if (overhead === 'faint') {
      const floor = fogStands ? threshold : snowy && !stationDry ? SNOW_FAINT_FLOOR_DBZ : FAINT_FLOOR_DBZ
      if (newest.faintDbz < floor) clear = true
      else { clear = false; dbz = newest.faintDbz }
    }
  }
  return { clear, dbz, trend, reason }
}

async function sampleRainViewer(lat, lon, isCancelled) {
  const data = await (await fetchWithin(FRAMES_URL, RADAR_TIMEOUT_MS)).json()
  const past = data.radar?.past ?? []
  const frame = past[past.length - 1] // most recent observed frame
  if (!frame || !data.host) return null

  const { x, y } = project(lat, lon, SAMPLE_Z)
  const tileX = Math.floor(x)
  const tileY = Math.floor(y)
  const px = Math.floor((x - tileX) * TILE_SIZE)
  const py = Math.floor((y - tileY) * TILE_SIZE)

  // color 2 + smooth flag: same tile flavor the radar map draws.
  const url = `${data.host}${frame.path}/${TILE_SIZE}/${SAMPLE_Z}/${tileX}/${tileY}/2/1_0.png`
  const img = await loadImage(url, RADAR_TIMEOUT_MS)
  if (isCancelled()) return null

  const canvas = document.createElement('canvas')
  canvas.width = TILE_SIZE
  canvas.height = TILE_SIZE
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0)

  const x0 = Math.max(0, px - WINDOW)
  const y0 = Math.max(0, py - WINDOW)
  const x1 = Math.min(TILE_SIZE - 1, px + WINDOW)
  const y1 = Math.min(TILE_SIZE - 1, py + WINDOW)
  const pixels = ctx.getImageData(x0, y0, x1 - x0 + 1, y1 - y0 + 1).data

  let total = 0, any = 0, solid = 0
  for (let i = 3; i < pixels.length; i += 4) {
    total++
    if (pixels[i] > 0) any++
    if (pixels[i] >= SOLID_ALPHA) solid++
  }

  if (any === 0) return true                  // nothing at all overhead
  if (solid * 2 > total) return false          // solidly inside an echo
  return null                                  // clipping an edge — can't call it
}

export const RADAR_ENHANCED_KEY = 'alek-weather-radar-enhanced'

// On unless explicitly turned off, matching App's default.
export function radarEnhancedOn() {
  try { return localStorage.getItem(RADAR_ENHANCED_KEY) !== 'false' }
  catch { return true }
}

export async function sampleRadar(lat, lon, isCancelled = () => false) {
  const sampledAt = Date.now()
  if (inMrmsDomain(lat, lon)) {
    let sweeps = null
    if (inLiveMrms(lat, lon)) {
      try {
        sweeps = await sampleLiveMrms(lat, lon)
      } catch { /* service down or malformed: the slower one next */ }
      if (isCancelled()) return null
    }
    try {
      sweeps ??= await sampleMrms(lat, lon)
    } catch { /* service down or malformed: RainViewer below */ }
    if (isCancelled()) return null
    if (sweeps) {
      const hail = inLiveMrms(lat, lon) && await sampleHail(lat, lon, sweeps)
      if (isCancelled()) return null
      return { source: 'mrms', sampledAt, sweeps, hail }
    }
  }
  try {
    const verdict = await sampleRainViewer(lat, lon, isCancelled)
    if (isCancelled()) return null
    return { source: 'rainviewer', sampledAt, verdict }
  } catch {
    return null
  }
}
