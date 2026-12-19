import { MRMS_BASE } from './mrms'
import { mrmsDbz } from '../hooks/useRadarPrecip'

// The nearest precipitation around a place, read off the same radar frame the radar card
// draws (one NEXRAD station, the MRMS mosaic or RainViewer), so the card's line ("No rain
// within 100 miles", "Rain 18 mi west") always agrees with the map under it.

const TIMEOUT_MS = 8000
const Z = 7             // tile sources: about 1 km a pixel at mid latitudes
const TILE = 256
const MRMS_PX = 320     // MRMS: one image this many pixels across the whole circle
const RV_SOLID_ALPHA = 200 // RainViewer: inside an echo, not on its smoothed edge
const MIN_NEIGHBOURS = 4   // rain pixels around one before it counts: skips specks and clutter
const HERE_KM = 4
const EARTH_KM = 40075.016686
const CACHE_MS = 5 * 60 * 1000

export const NEARBY_RADIUS_KM = 160.9 // 100 miles

// NEXRAD's reflectivity colours (the NWS ramp the RIDGE tiles use), in dBZ.
const NWS_RAMP = [
  [5, 4, 233, 231], [10, 1, 159, 244], [15, 3, 0, 244], [20, 2, 253, 2], [25, 1, 197, 1],
  [30, 0, 142, 0], [35, 253, 248, 2], [40, 229, 188, 0], [45, 253, 149, 0], [50, 253, 0, 0],
  [55, 212, 0, 0], [60, 188, 0, 0], [65, 248, 0, 253], [70, 152, 84, 198], [75, 253, 253, 253],
]
function nwsDbz(r, g, b) {
  let best = Infinity, dbz = null
  for (const [d, rr, gg, bb] of NWS_RAMP) {
    const dist = (r - rr) ** 2 + (g - gg) ** 2 + (b - bb) ** 2
    if (dist < best) { best = dist; dbz = d }
  }
  return dbz
}

const cache = new Map()

function mercPx(lat, lon, z) {
  const n = TILE * 2 ** z
  const latRad = (lat * Math.PI) / 180
  return {
    x: ((lon + 180) / 360) * n,
    y: ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n,
  }
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    const timer = setTimeout(() => { img.src = ''; reject(new Error('Radar image timed out')) }, TIMEOUT_MS)
    img.onload = () => { clearTimeout(timer); resolve(img) }
    img.onerror = (e) => { clearTimeout(timer); reject(e) }
    img.src = url
  })
}

// The frame as a canvas around the place: its pixels, where the place sits, and the scale.
async function frameCanvas(lat, lon, frame) {
  const kmCos = Math.cos((lat * Math.PI) / 180)
  if (frame.src === 'mrms') {
    // One exportImage of the square around the place, in Web Mercator.
    const cx = (lon * Math.PI / 180) * 6378137
    const cy = Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 6378137
    const half = (NEARBY_RADIUS_KM * 1000) / kmCos * 1.02
    const q = new URLSearchParams({
      bbox: `${cx - half},${cy - half},${cx + half},${cy + half}`,
      bboxSR: '3857', imageSR: '3857', size: `${MRMS_PX},${MRMS_PX}`,
      format: 'png32', transparent: 'true', time: frame.range, f: 'image',
    })
    const img = await loadImage(`${MRMS_BASE}/exportImage?${q}`)
    const canvas = document.createElement('canvas')
    canvas.width = MRMS_PX
    canvas.height = MRMS_PX
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(img, 0, 0)
    return {
      data: ctx.getImageData(0, 0, MRMS_PX, MRMS_PX).data, w: MRMS_PX, h: MRMS_PX,
      cx: MRMS_PX / 2, cy: MRMS_PX / 2, pxPerKm: MRMS_PX / (2 * half / 1000 * kmCos),
    }
  }

  // Tile sources: the few tiles that cover the circle, stitched.
  const template = frame.url.replace('/512/', `/${TILE}/`)
  const c = mercPx(lat, lon, Z)
  const pxPerKm = (TILE * 2 ** Z) / (EARTH_KM * kmCos)
  const r = NEARBY_RADIUS_KM * pxPerKm
  const tx0 = Math.floor((c.x - r) / TILE), tx1 = Math.floor((c.x + r) / TILE)
  const ty0 = Math.floor((c.y - r) / TILE), ty1 = Math.floor((c.y + r) / TILE)
  const n = 2 ** Z
  const tiles = []
  for (let ty = Math.max(0, ty0); ty <= Math.min(n - 1, ty1); ty++) {
    for (let tx = tx0; tx <= tx1; tx++) tiles.push({ tx, ty })
  }
  const imgs = await Promise.all(tiles.map(({ tx, ty }) => loadImage(template
    .replace('{z}', Z).replace('{x}', ((tx % n) + n) % n).replace('{y}', ty))))
  const w = (tx1 - tx0 + 1) * TILE, h = (ty1 - ty0 + 1) * TILE
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  tiles.forEach(({ tx, ty }, i) => ctx.drawImage(imgs[i], (tx - tx0) * TILE, (ty - ty0) * TILE))
  return { data: ctx.getImageData(0, 0, w, h).data, w, h, cx: c.x - tx0 * TILE, cy: c.y - ty0 * TILE, pxPerKm }
}

const POINTS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest']

/**
 * `frame` is the radar card's newest observed frame, with `src` the source it is drawn
 * from: 'nexrad' or 'rv' (with a tile `url`) or 'mrms' (with its `range`). `minDbz` is
 * the echo that counts as falling precipitation. Resolves to { km, direction } for the
 * nearest echo within NEARBY_RADIUS_KM (direction null when overhead), { km: null } when
 * the frame is clear that far out, or null when it can't be read.
 */
export async function nearbyRain(lat, lon, frame, { minDbz = 20, isCancelled = () => false } = {}) {
  if (!frame || (frame.src === 'mrms' ? !frame.range : !frame.url)) return null
  const key = `${frame.key}|${frame.src}|${minDbz}|${lat.toFixed(2)},${lon.toFixed(2)}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value

  const f = await frameCanvas(lat, lon, frame)
  if (isCancelled()) return null
  const { data, w, h, cx, cy, pxPerKm } = f

  // Which pixels are precipitation, by how the source colours it.
  const wet = new Uint8Array(w * h)
  for (let i = 0, p = 0; p < wet.length; p++, i += 4) {
    const a = data[i + 3]
    if (!a) continue
    if (frame.src === 'rv') wet[p] = a >= RV_SOLID_ALPHA ? 1 : 0
    else if (frame.src === 'mrms') wet[p] = (mrmsDbz(`${data[i]} ${data[i + 1]} ${data[i + 2]} ${a}`) ?? -1) >= minDbz ? 1 : 0
    else wet[p] = a >= 128 && nwsDbz(data[i], data[i + 1], data[i + 2]) >= minDbz ? 1 : 0
  }
  const at = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? wet[y * w + x] : 0)

  const r = NEARBY_RADIUS_KM * pxPerKm
  const r2 = r * r
  let best = Infinity, bx = 0, by = 0
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(h - 1, Math.ceil(cy + r)); y++) {
    for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(w - 1, Math.ceil(cx + r)); x++) {
      if (!wet[y * w + x]) continue
      const d2 = (x - cx) ** 2 + (y - cy) ** 2
      if (d2 > r2 || d2 >= best) continue
      let around = 0
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if ((i || j) && at(x + i, y + j)) around++
      if (around < MIN_NEIGHBOURS) continue
      best = d2; bx = x; by = y
    }
  }

  let value
  if (best === Infinity) {
    value = { km: null }
  } else {
    const km = Math.sqrt(best) / pxPerKm
    const deg = (Math.atan2(bx - cx, cy - by) * 180 / Math.PI + 360) % 360
    value = { km, direction: km < HERE_KM ? null : POINTS[Math.round(deg / 45) % 8] }
  }
  cache.set(key, { at: Date.now(), value })
  return value
}

/** The card's line. `metric` picks km over miles; `snow` names what is falling. */
export function nearbyRainText(result, { metric = false, snow = false } = {}) {
  if (!result) return null
  const noun = snow ? 'Snow' : 'Rain'
  if (result.km == null) {
    return `No ${noun.toLowerCase()} within ${metric ? `${Math.round(NEARBY_RADIUS_KM)} km` : '100 miles'}`
  }
  if (!result.direction) return `${noun} here now`
  const d = metric ? Math.max(1, Math.round(result.km)) : Math.max(1, Math.round(result.km / 1.609344))
  return `${noun} ${d} ${metric ? 'km' : 'mi'} ${result.direction}`
}
