import { fetchWithin } from './fetchTimeout'

export const MRMS_BASE =
  'https://mapservices.weather.noaa.gov/eventdriven/rest/services/radar/radar_base_reflectivity_time/ImageServer'

const MRMS_REGIONS = [
  [21, 53, -134, -60],    // CONUS
  [50, 73, -180, -129],   // Alaska
  [17, 24, -162, -153],   // Hawaii
  [16, 20, -68, -63],     // Puerto Rico / Caribbean
  [12, 15, 143, 147],     // Guam
]

export const inMrmsDomain = (lat, lon) =>
  MRMS_REGIONS.some(([s, n, w, e]) => lat >= s && lat <= n && lon >= w && lon <= e)

// The same mosaic straight from NOAA's radar server, for the lower 48: a sweep about every
// 2 minutes, out about 2 minutes later. MRMS_BASE gets one only every 6 to 8 minutes and
// can run 10 behind, long enough for a shower to arrive unseen.
const LIVE_MRMS_URL = 'https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows'
const LIVE_MRMS_TIMES_URL = `${LIVE_MRMS_URL}?service=WMS&version=1.3.0&request=GetCapabilities`

export const inLiveMrms = (lat, lon) => lat >= 21 && lat <= 53 && lon >= -130 && lon <= -60

/** The sweep times (ms) in the live server's listing, oldest first. */
export function parseLiveTimes(xml) {
  const list = String(xml).match(/<Dimension name="time"[^>]*>([^<]*)/)?.[1] ?? ''
  return list.split(',').map((t) => Date.parse(t.trim())).filter(Number.isFinite).sort((a, b) => a - b)
}

export async function fetchLiveTimes(timeoutMs) {
  const res = await fetchWithin(LIVE_MRMS_TIMES_URL, timeoutMs, { cache: 'no-store' })
  if (!res.ok) throw new Error(`Live radar returned ${res.status}`)
  return parseLiveTimes(await res.text())
}

// How many frames the radar map's timeline looks back.
export const MRMS_FRAMES = 15

// The live server's sweeps are 2 minutes apart: the newest, then one for every 6 minutes of
// the clock, so a refreshed list keeps the frames already loaded.
const LIVE_STEP_MS = 6 * 60 * 1000
const LIVE_MAX_AGE_MS = 15 * 60 * 1000

export function liveMrmsFrames(times, now = Date.now()) {
  const newest = times[times.length - 1]
  if (newest == null || now - newest > LIVE_MAX_AGE_MS) return []
  const step = (t) => Math.floor(t / LIVE_STEP_MS)
  return times
    .filter((t, i) => t === newest || step(t) !== step(times[i + 1]))
    .slice(-MRMS_FRAMES)
    .map(t => ({ key: `mrms:${t}`, src: 'mrms', time: Math.round(t / 1000), range: `live,${t}` }))
}

/** An image of one live sweep. `bbox` is west,south,east,north in the units of `srs`. */
export function liveMrmsImageUrl({ bbox, size, time, srs = 'EPSG:3857' }) {
  const q = new URLSearchParams({
    SERVICE: 'WMS', VERSION: '1.1.1', REQUEST: 'GetMap', LAYERS: 'conus_bref_qcd', STYLES: '',
    SRS: srs, BBOX: bbox.join(','), WIDTH: size, HEIGHT: size,
    FORMAT: 'image/png', TRANSPARENT: 'true', TIME: new Date(time).toISOString(),
  })
  return `${LIVE_MRMS_URL}?${q}`
}

/**
 * An image of a radar frame, in Web Mercator. A frame's `range` names its sweep: "live,<ms>"
 * on the live server, or "<from ms>,<to ms>" on MRMS_BASE.
 */
export function mrmsImageUrl({ bbox, size, range }) {
  const [from, to] = range.split(',')
  if (from === 'live') return liveMrmsImageUrl({ bbox, size, time: Number(to) })
  const q = new URLSearchParams({
    bbox: bbox.join(','),
    bboxSR: '3857',
    imageSR: '3857',
    size: `${size},${size}`,
    format: 'png32',
    transparent: 'true',
    time: range,
    f: 'image',
  })
  return `${MRMS_BASE}/exportImage?${q}`
}
