import { useEffect, useState } from 'react'
import L from 'leaflet'
import { MRMS_BASE, MRMS_FRAMES, fetchLiveTimes, inLiveMrms, liveMrmsFrames, mrmsImageUrl } from '../utils/mrms'
import { HrrrLayer, RETRY_MS, inSlice, paint, setLayerOpacity } from '../utils/hrrrLayer'
import { partOf, readRainViewer } from '../utils/hrrrCore'
import { windowReach } from '../utils/windowReach'
import { zoomLevels } from '../utils/zoomLevels'
import { scrubFrames } from '../utils/scrubFrames'
import { waitForTileHost, noteTileFailure, noteTileSuccess } from '../utils/tileTrip'
import { fetchWithin } from '../utils/fetchTimeout'
import { drawnSrc, drawnTime, pairAutoFrames } from '../utils/radarPairing'

// The radar card's sources and the pieces around them: RainViewer, MRMS and NEXRAD frames
// as Leaflet layers, the frame feeds and their cache, and the timings of the expand and
// collapse animation.

export const RADAR_LIST_TIMEOUT_MS = 8000

export const FRAMES_URL = 'https://api.rainviewer.com/public/weather-maps.json'

const MRMS_QUERY = `${MRMS_BASE}/query?where=1%3D1&outFields=idp_validtime&returnGeometry=false&orderByFields=idp_validtime%20DESC&resultRecordCount=200&f=json`

const MRMS_CLUSTER_MS = 150000

export const MRMS_SRC_MAX_ZOOM = 8

// Web Mercator half-circumference: the edge of the XYZ grid in projected metres.
const MERC_R = 20037508.342789244

export const MrmsLayer = HrrrLayer.extend({
  _sourceUrl(z, x, y) {
    const span = (2 * MERC_R) / 2 ** z
    const minX = -MERC_R + x * span
    const maxY = MERC_R - y * span
    return mrmsImageUrl({ bbox: [minX, maxY - span, minX + span, maxY], size: 256, range: this.options.timeRange })
  },
})

export async function fetchMrmsFrames(lat, lon) {
  if (inLiveMrms(lat, lon)) {
    try {
      const live = liveMrmsFrames(await fetchLiveTimes(RADAR_LIST_TIMEOUT_MS))
      if (live.length) return live
    } catch { /* the slower service below */ }
  }
  const data = await fetchWithin(MRMS_QUERY, RADAR_LIST_TIMEOUT_MS).then(r => r.json())
  const times = (data.features ?? [])
    .map(f => f.attributes?.idp_validtime)
    .filter(Number.isFinite)
    .sort((a, b) => b - a)

  const clusters = []
  for (const t of times) {
    const last = clusters[clusters.length - 1]
    if (last && last.from - t <= MRMS_CLUSTER_MS) { last.from = t; last.n++ }
    else clusters.push({ from: t, to: t, n: 1 })
    if (clusters.length > MRMS_FRAMES + 3) break
  }

  const full = Math.max(...clusters.map(c => c.n))

  return clusters
    .filter(c => c.n === full)
    .slice(0, MRMS_FRAMES)
    .reverse()
    .map(c => ({
      key: `mrms:${c.to}`,
      src: 'mrms',
      time: Math.round(c.to / 1000), // the sweep's own clock, for the caption
      range: `${c.from},${c.to}`,
    }))
}

const IEM_RADAR_API = 'https://mesonet.agron.iastate.edu/json/radar.py'

const NEXRAD_TILE_URL = (site, stamp) =>
  `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/ridge::${site}-N0B-${stamp}/{z}/{x}/{y}.png`

const NEXRAD_FRAMES = 20

const NEXRAD_WINDOW_MS = 2 * 60 * 60 * 1000

export const NEXRAD_SRC_MAX_ZOOM = 8

export const AUTO_HD_ZOOM = 8

// IEM's API wants minute-precision UTC: 2026-11-06T03:18Z.
const iemTime = (ms) => new Date(ms).toISOString().slice(0, 16) + 'Z'

// Equirectangular distance in km — plenty to rank radars a few hundred km away.
function approxKm(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180
  const x = (lon2 - lon1) * rad * Math.cos(((lat1 + lat2) / 2) * rad)
  const y = (lat2 - lat1) * rad
  return 6371 * Math.hypot(x, y)
}

// The nearest site's frames, or those of `pinned` (a 3-letter IEM id) when one was picked.
export async function fetchNexradFrames(lat, lon, pinned = null) {
  const now = Date.now()
  let site = pinned ? { id: pinned } : null
  if (!site) {
    const avail = await fetchWithin(`${IEM_RADAR_API}?operation=available&lat=${lat}&lon=${lon}&start=${iemTime(now)}`, RADAR_LIST_TIMEOUT_MS)
      .then(r => r.json())
    site = (avail.radars ?? [])
      .filter(r => r.type === 'NEXRAD' && Number.isFinite(r.lat) && Number.isFinite(r.lon))
      .sort((a, b) => approxKm(lat, lon, a.lat, a.lon) - approxKm(lat, lon, b.lat, b.lon))[0]
  }
  if (!site) return []

  const list = await fetchWithin(
    `${IEM_RADAR_API}?operation=list&radar=${site.id}&product=N0B&start=${iemTime(now - NEXRAD_WINDOW_MS)}&end=${iemTime(now)}`,
    RADAR_LIST_TIMEOUT_MS,
  ).then(r => r.json())
  return (list.scans ?? [])
    .map(s => s.ts)
    .filter(ts => typeof ts === 'string' && Number.isFinite(Date.parse(ts)))
    .slice(-NEXRAD_FRAMES)
    .map(ts => ({
      key: `nexrad:${site.id}:${ts}`,
      src: 'nexrad',
      site: site.id,
      time: Math.round(Date.parse(ts) / 1000),
      // 2026-11-06T03:18Z -> 202611060318, the stamp RIDGE tiles are keyed by.
      url: NEXRAD_TILE_URL(site.id, ts.replace(/[-T:Z]/g, '')),
    }))
}

export { pairAutoFrames, drawnSrc, drawnTime }

// With its mosaic's sweep: a refreshed list can pair a scan with a newer one.
export const layerKey = (frame, hd) => {
  if (frame.src !== 'auto') return frame.key
  const src = drawnSrc(frame, hd)
  return src === 'mrms' ? `${frame.key}|mrms|${frame.range}` : `${frame.key}|${src}`
}

export const HRRR_META_URL = 'https://mesonet.agron.iastate.edu/data/gis/images/4326/hrrr/refd_0000.json'

export const HRRR_TILE_URL = (min) =>
  `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/hrrr::REFD-F${String(min).padStart(4, '0')}-0/{z}/{x}/{y}.png`

export const HRRR_STEP_MIN    = 15         // model output cadence

export const HRRR_MAX_MIN     = 540        // last step we'll ever request from a run: the horizon, and a run up to 4 hours old

export const HRRR_HORIZON_SEC = 5 * 3600   // don't extend the timeline past now + 5h

// How far the timeline looks back, from the newest scan.
export const PAST_SEC         = 3600

// HRRR domain (approximate CONUS bounds); outside it the tiles are blank.
export const inHrrrDomain = (lat, lon) => lat >= 21 && lat <= 53 && lon >= -134 && lon <= -60

export const MAP_MIN_ZOOM     = 4

export const MAP_MAX_ZOOM     = 12

export const RADAR_NATIVE_MAX = 7 // RainViewer's 512px radar tiles cap here; higher returns "zoom level not supported"

export const HOME_ZOOM        = 8

export { RADAR_OPACITY } from '../utils/radarColors'

export const RADAR_WINDOW      = 2 // frames either side of current kept attached to the map

export const SCRUB_SETTLE_MS   = 90

export const ZOOM_SETTLE_MS    = 300

const FEED_CACHE_MS = 10 * 60 * 1000

export const feedCache = new Map()

export const feedKey = (lat, lon, source, site) => `${lat},${lon},${source},${site ?? ''}`

export function cachedFeed(lat, lon, source, site) {
  const hit = feedCache.get(feedKey(lat, lon, source, site))
  return hit && Date.now() - hit.at < FEED_CACHE_MS ? hit.feed : null
}


export const TICK_W   = 16

export const TAP_SLOP = 4 // px of travel below which a pointer down/up is still a tap

export const WIDE_TRACK_MQ = '(min-width: 900px)'

export const clampIdx = (v, len) => Math.max(0, Math.min(len - 1, v))

export function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const onChange = () => setMatches(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [query])
  return matches
}

export const idxAcrossTrack = (clientX, el, len) => {
  const rect = el.getBoundingClientRect()
  return Math.round(Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) * (len - 1))
}

export const WHEEL_PX_MOUSE    = 150

export const WHEEL_PX_TRACKPAD = 60

export function isMouseWheel(e) {
  if (e.deltaMode !== 0) return true
  return e.wheelDeltaY != null && Math.abs(e.wheelDeltaY) % 120 === 0 && Math.abs(e.deltaY) >= 100
}

// RainViewer's tiles, by address, so any frame can be drawn at once (scrubFrames.js).
const RV_KEPT_MAX = 240
const RV_SIZE = 512
const rvImages = new Map() // url -> { rec, loading }, rec undefined until it is in, null if clear

// Read in RainViewer's colors, to be drawn in the radar's own (radarColors.js).
let rvCtx = null
function readTile(img) {
  const { naturalWidth: w, naturalHeight: h } = img
  rvCtx ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (rvCtx.canvas.width !== w || rvCtx.canvas.height !== h) Object.assign(rvCtx.canvas, { width: w, height: h })
  rvCtx.clearRect(0, 0, w, h)
  rvCtx.drawImage(img, 0, 0)
  return readRainViewer(rvCtx.getImageData(0, 0, w, h).data, w, h)
}

function rvImage(url) {
  let entry = rvImages.get(url)
  if (entry) {
    rvImages.delete(url)
    rvImages.set(url, entry)
    return entry
  }
  entry = { rec: undefined, loading: null }
  // Held back while the server is standing down (see tileTrip).
  entry.loading = waitForTileHost(url).then(() => new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      noteTileSuccess(url)
      inSlice(null, () => (entry.rec = readTile(img))).then(resolve, reject)
    }
    img.onerror = () => {
      noteTileFailure(url)
      reject(new Error('Radar tile failed to load'))
    }
    img.src = url
  }))
  // A failure isn't remembered: the next to want it tries again.
  entry.loading.catch(() => { if (rvImages.get(url) === entry) rvImages.delete(url) })
  rvImages.set(url, entry)
  if (rvImages.size > RV_KEPT_MAX) rvImages.delete(rvImages.keys().next().value)
  return entry
}

export const RainViewerLayer = L.GridLayer.extend({
  ...zoomLevels(L.GridLayer),
  ...windowReach,
  ...scrubFrames,
  // On the same tiles as the other radars, so its frames and the forecast's can stand in for
  // each other (scrubFrames.js). RainViewer's own are twice the size: each makes four.
  _kind: 'field',
  _tellsSnow: () => true,

  _updateOpacity: setLayerOpacity,

  initialize(url, options) {
    this._url = url
    L.GridLayer.prototype.initialize.call(this, options)
  },

  // Where a tile is found: RainViewer's address, and the square of it.
  _from({ x, y, z }) {
    const sz = Math.min(z - 1, RADAR_NATIVE_MAX)
    const up = 2 ** (z - sz)
    const size = RV_SIZE / up
    return {
      url: L.Util.template(this._url, { x: Math.floor(x / up), y: Math.floor(y / up), z: sz }),
      part: { x: (x % up) * size, y: (y % up) * size, size },
    }
  },

  _picture(coords) {
    const { url, part } = this._from(coords)
    return partOf(rvImages.get(url)?.rec, RV_SIZE, part)
  },

  _warmTile(coords) {
    const { url, part } = this._from(coords)
    return rvImage(url).loading.then((rec) => partOf(rec, RV_SIZE, part))
  },

  _paint: paint,

  createTile(coords, done) {
    const tile = L.DomUtil.create('canvas', 'leaflet-tile')
    const size = this.getTileSize()
    tile.width = size.x
    tile.height = size.y
    const load = (attempt) => {
      this._warmTile(coords).then((rec) => {
        this._put(tile, coords, rec)
        done(null, tile)
      }, (err) => {
        done(err, tile)
        if (attempt >= RETRY_MS.length) return
        setTimeout(() => { if (tile.isConnected && this._map) load(attempt + 1) }, RETRY_MS[attempt])
      })
    }
    load(0)
    return tile
  },
})

delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({ iconUrl: '', shadowUrl: '' })

// Making a formatter is slow, and the radar's labels are all made again as it opens.
const clocks = new Map()
function clock(timeZone, minute) {
  const key = `${timeZone}|${minute}`
  if (!clocks.has(key)) clocks.set(key, new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute, timeZone }))
  return clocks.get(key)
}

export const fmtTime = (unixSec, timezone) => clock(timezone, '2-digit').format(unixSec * 1000)

export const fmtHour = (unixSec, timezone) => clock(timezone, undefined).format(unixSec * 1000)

export function fmtRelative(unixSec, nowSec) {
  const mins = Math.round((unixSec - nowSec) / 60)
  if (Math.abs(mins) < 3) return 'Now'
  const a = Math.abs(mins)
  const h = Math.floor(a / 60), m = a % 60
  const span = h ? (m ? `${h} hr ${m} min` : `${h} hr`) : `${m} min`
  return mins < 0 ? `${span} ago` : `in ${span}`
}

// The map grows out of the card, and shrinks back into it.
export const WINDOW_IN_MS  = 380

// Held this long first, so the browser has the map ready before it moves.
export const WINDOW_IN_LEAD_MS = 34

export const WINDOW_OUT_MS = 280

// The controls: fade in after the map is up, out before it fades.
export const CHROME_IN_MS  = 280

export const CHROME_OUT_MS = 100

// Teardown waits for both halves of the close.
export const IRIS_OUT_MS = CHROME_OUT_MS + WINDOW_OUT_MS

// Off the card gently: a sharper start covered half the way in its first few frames.
export const WINDOW_IN_EASE  = 'cubic-bezier(0.35, 0, 0.15, 1)'

export const WINDOW_OUT_EASE = 'cubic-bezier(0.4, 0, 0.2, 1)'

export const FADE_FRAMES = [{ opacity: 0 }, { opacity: 1 }]

export const SETTLE_MAX_MS = 700

export function homeAlready(map, home) {
  const off = map.latLngToContainerPoint(home).distanceTo(map.getSize().divideBy(2))
  return map.getZoom() === HOME_ZOOM && off < 2
}

// Sizes for the radar's layer and the box inside it, against the frame's box.
export function irisGeometry(box) {
  const size = { left: '0px', top: '0px', width: `${box.width}px`, height: `${box.height}px` }
  return { circle: size, inner: size }
}

// As good as gone, but still drawn: at 0 the browser leaves the map until it shows, and the
// first frames of the opening waited for it. The same as .radar-iris--arm in 13-radar.css.
const UNSEEN = 0.01

/**
 * Undoes what a back swipe does to `frame`, which fills the window: still shrunk under the finger
 * as the map starts to close, but full size again by the time it lands (predictiveBack.js).
 */
export function unscaled(frame) {
  const at = frame.getBoundingClientRect()
  const s = at.width / frame.offsetWidth || 1
  return (r) => {
    const left = (r.left - at.left) / s, top = (r.top - at.top) / s
    const width = r.width / s, height = r.height / s
    return { left, top, width, height, right: left + width, bottom: top + height }
  }
}

// Keyframes for the full map (`full`) growing out of the card's (`card`), or shrinking back.
// Both show the same spot at the same zoom, so a window the shape of the card's map opens to the
// whole layer while the layer slides from the card's centre to its own: nothing is scaled,
// and the map under the finger stays put. `layer` is the box being clipped.
//
// The window is two boxes the size of the layer, one in the other, each cutting off what is
// outside it: slid apart, what they both still show is the card's shape. Its corners are square,
// as round ones cost another full-screen pass each; the fade covers that. Only sliding is left to animate, which goes on smoothly while the page is busy. A
// clip-path is redrawn by the page itself, so it froze and jumped, and blinked out on closing.
// `clips` has the frames for each box, outermost first. `away`: the map has been moved off the
// card's spot, so there is nothing to line up and it fades into the card over most of the way.
export function growFrames({ frame, layer, card, full, opening, away = false }) {
  const inFrame = unscaled(frame)
  const l = inFrame(layer.getBoundingClientRect())
  const c = card.getBoundingClientRect()
  const f = inFrame(full.getBoundingClientRect())
  if (!c.width || !f.width) return null
  // The card may still be springing back from the tap: its own size, about its centre.
  const w = card.offsetWidth, h = card.offsetHeight
  const cx = c.left + c.width / 2, cy = c.top + c.height / 2
  const top = cy - h / 2 - l.top, bottom = cy + h / 2 - l.bottom
  const left = cx - w / 2 - l.left, right = cx + w / 2 - l.right
  // Where each box goes, then the map itself, against the layer. Each rides on the one before.
  const spots = [
    [left, top], [right, bottom],
    [cx - (f.left + f.width / 2), cy - (f.top + f.height / 2)],
  ]
  const home = { transform: 'translate(0px, 0px)' }
  const slides = spots.map(([x, y], i) => {
    const [px, py] = spots[i - 1] ?? [0, 0]
    const there = { transform: `translate(${x - px}px, ${y - py}px)` }
    return opening ? [there, home] : [home, there]
  })
  const clips = slides.slice(0, -1)
  const slide = slides.at(-1)
  // A short cross-fade at the card's end hides what differs there (its rain line).
  return opening
    ? { clips, slide, fade: [{ opacity: UNSEEN }, { opacity: 1, offset: 0.2 }, { opacity: 1 }] }
    : { clips, slide, fade: [{ opacity: 1 }, { opacity: 1, offset: away ? 0.25 : 0.8 }, { opacity: 0 }] }
}

// Holds the page's endless animations (the weather icons) while the map covers it: each frame
// of theirs costs a restyle and a repaint that nobody sees. Returns what lets them go again.
export function pausePageAnimations(card) {
  const paused = (document.getAnimations?.() ?? []).filter((a) =>
    a.playState === 'running' && a.effect?.target && !card?.contains(a.effect.target)
    && a.effect.getComputedTiming().iterations === Infinity)
  paused.forEach((a) => a.pause())
  return () => paused.forEach((a) => { if (a.playState === 'paused') a.play() })
}

export function snapshot(el) {
  const clone = el.cloneNode(true)
  const from = [...el.querySelectorAll('canvas')]
  const to = [...clone.querySelectorAll('canvas')]
  // The frames either side of the one showing are on the map too, unseen. Copying them would
  // hold up the opening, which waits for this.
  const unseen = [...clone.querySelectorAll('.radar-tiles')].filter((layer) => layer.style.opacity === '0')
  unseen.forEach((layer) => layer.remove())
  // Nor the tiles loaded beyond the card's edges (windowReach.js).
  const box = el.getBoundingClientRect()
  to.forEach((c, i) => {
    if (!c.classList.contains('leaflet-tile')) return
    const r = from[i].getBoundingClientRect()
    if (r.right < box.left || r.left > box.right || r.bottom < box.top || r.top > box.bottom) c.remove()
  })
  to.forEach((c, i) => {
    if (!clone.contains(c)) return
    try { c.getContext('2d')?.drawImage(from[i], 0, 0) } catch { /* leave it blank */ }
  })
  clone.style.marginBottom = '0'
  clone.querySelectorAll('button, a, [tabindex], [role="button"]').forEach(node => {
    node.tabIndex = -1
  })
  return clone
}

export const revealAnimates = () =>
  document.documentElement.dataset.shell === 'mobile' &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches
