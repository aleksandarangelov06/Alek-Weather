import { MRMS_BASE, inMrmsDomain } from '../utils/mrms'
import { fetchWithin } from '../utils/fetchTimeout'

const RADAR_TIMEOUT_MS = 6000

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

export function sweepVerdict(points, threshold) {
  const centre = points[0]
  if (centre == null) return { verdict: null, dbz: null }
  const known = points.filter(v => v != null)
  const sorted = [...known].sort((a, b) => a - b)
  const median = sorted.length >= 3 ? sorted[Math.floor(sorted.length / 2)] : centre
  const dbz = Number.isFinite(median) ? median : null
  const nearby = known.some(v => v >= threshold)
  if (centre === -Infinity && !nearby) return { verdict: true, dbz: null }
  if (centre !== -Infinity && dbz != null && dbz >= threshold) return { verdict: false, dbz }
  return { verdict: null, dbz }
}

export function radarVerdict(obs, { snowy = false } = {}) {
  const none = { clear: null, dbz: null, trend: null }
  if (!obs) return none
  if (obs.source !== 'mrms') return { ...none, clear: obs.verdict ?? null }
  const threshold = snowy ? SNOW_DBZ : RAIN_DBZ
  const [newest, prev] = (obs.sweeps ?? []).map(s => sweepVerdict(s.points, threshold))
  if (!newest) return none
  const out = (clear, trend = null) => ({ clear, dbz: clear === false ? newest.dbz : null, trend })
  if (!prev || newest.verdict === prev.verdict) return out(newest.verdict)
  if (newest.verdict === false) {
    return out(newest.dbz >= STRONG_DBZ ? false : null, prev.verdict === true ? 'starting' : null)
  }
  if (prev.verdict === false) return out(null, 'ending')
  // Clear now after a weak or unknown sweep: nothing was falling either time.
  return out(newest.verdict)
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
  const img = new Image()
  img.crossOrigin = 'anonymous'
  await new Promise((resolve, reject) => {
    // An <img> has no abort signal, so the same limit is a timer here.
    const timer = setTimeout(() => { img.src = ''; reject(new Error('Radar tile timed out')) }, RADAR_TIMEOUT_MS)
    img.onload = () => { clearTimeout(timer); resolve() }
    img.onerror = (e) => { clearTimeout(timer); reject(e) }
    img.src = url
  })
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
    try {
      sweeps = await sampleMrms(lat, lon)
    } catch { /* service down or malformed: RainViewer below */ }
    if (isCancelled()) return null
    if (sweeps) return { source: 'mrms', sampledAt, sweeps }
  }
  try {
    const verdict = await sampleRainViewer(lat, lon, isCancelled)
    if (isCancelled()) return null
    return { source: 'rainviewer', sampledAt, verdict }
  } catch {
    return null
  }
}
