import { useEffect, useState } from 'react'
import L from 'leaflet'
import { MRMS_BASE } from '../utils/mrms'
import { HrrrLayer, RETRY_MS, setLayerOpacity } from '../utils/hrrrLayer'
import { tileWait, noteTileFailure } from '../utils/tileTrip'
import { fetchWithin } from '../utils/fetchTimeout'

// The radar card's sources and the pieces around them: RainViewer, MRMS and NEXRAD frames
// as Leaflet layers, the frame feeds and their cache, and the timings of the expand and
// collapse animation.

export const RADAR_LIST_TIMEOUT_MS = 8000

export const FRAMES_URL = 'https://api.rainviewer.com/public/weather-maps.json'

const MRMS_QUERY = `${MRMS_BASE}/query?where=1%3D1&outFields=idp_validtime&returnGeometry=false&orderByFields=idp_validtime%20DESC&resultRecordCount=200&f=json`

const MRMS_FRAMES = 15

const MRMS_CLUSTER_MS = 150000

export const MRMS_SRC_MAX_ZOOM = 8

export const MRMS_BLUR_KM = 1.2

// Web Mercator half-circumference: the edge of the XYZ grid in projected metres.
const MERC_R = 20037508.342789244

export const MrmsLayer = HrrrLayer.extend({
  _sourceUrl(z, x, y) {
    const span = (2 * MERC_R) / 2 ** z
    const minX = -MERC_R + x * span
    const maxY = MERC_R - y * span
    const q = new URLSearchParams({
      bbox: `${minX},${maxY - span},${minX + span},${maxY}`,
      bboxSR: '3857',
      imageSR: '3857',
      size: '256,256',
      format: 'png32',
      transparent: 'true',
      time: this.options.timeRange,
      f: 'image',
    })
    return `${MRMS_BASE}/exportImage?${q}`
  },
})

export async function fetchMrmsFrames() {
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

// Softening for NEXRAD, in km: the same as MRMS, whose grid is the same ~1 km.
export const NEXRAD_BLUR_KM = 1.2

export const AUTO_HD_ZOOM = 8

const AUTO_PAIR_MS = 8 * 60 * 1000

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

export function pairAutoFrames(nexrad, mrms) {
  const oldest = mrms.length ? mrms[0].time * 1000 - AUTO_PAIR_MS : -Infinity
  return nexrad.filter(f => f.time * 1000 >= oldest).map(f => {
    let best = null
    for (const m of mrms) {
      const gap = Math.abs(m.time - f.time) * 1000
      if (gap <= AUTO_PAIR_MS && (!best || gap < best.gap)) best = { m, gap }
    }
    return { ...f, src: 'auto', range: best?.m.range ?? null }
  })
}

export const drawnSrc = (frame, hd) =>
  frame.src !== 'auto' ? frame.src : (hd || !frame.range ? 'nexrad' : 'mrms')

export const layerKey = (frame, hd) =>
  frame.src === 'auto' ? `${frame.key}|${drawnSrc(frame, hd)}` : frame.key

export const HRRR_META_URL = 'https://mesonet.agron.iastate.edu/data/gis/images/4326/hrrr/refd_0000.json'

export const HRRR_TILE_URL = (min) =>
  `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/hrrr::REFD-F${String(min).padStart(4, '0')}-0/{z}/{x}/{y}.png`

export const HRRR_STEP_MIN    = 15         // model output cadence

export const HRRR_MAX_MIN     = 360        // last step we'll ever request from a run

export const HRRR_HORIZON_SEC = 3 * 3600   // don't extend the timeline past now + 3h

// HRRR domain (approximate CONUS bounds); outside it the tiles are blank.
export const inHrrrDomain = (lat, lon) => lat >= 21 && lat <= 53 && lon >= -134 && lon <= -60

export const MAP_MIN_ZOOM     = 4

export const MAP_MAX_ZOOM     = 12

export const RADAR_NATIVE_MAX = 7 // RainViewer's 512px radar tiles cap here; higher returns "zoom level not supported"

export const HOME_ZOOM        = 8

export const RADAR_OPACITY     = 0.65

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



// NEXRAD tiles come from IEM, painted in its own N0Q ramp (the one nearbyRain reads):
// 15, 25, 42.5, 50 and 55 dBZ.

export { LEGEND_RAINVIEWER, LEGEND_NWS, LEGEND_NEXRAD } from '../utils/radarLegend'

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

export function retryTile({ tile }) {
  const url = tile.src
  noteTileFailure(url)
  const attempt = tile._retries ?? 0
  if (attempt >= RETRY_MS.length) return
  tile._retries = attempt + 1
  setTimeout(() => {
    if (tile.isConnected) tile.src = url
  }, Math.max(RETRY_MS[attempt], tileWait(url)))
}

export const RainViewerLayer = L.TileLayer.extend({
  _updateOpacity: setLayerOpacity,

  createTile(coords, done) {
    const tile = document.createElement('img')
    L.DomEvent.on(tile, 'load', L.Util.bind(this._tileOnLoad, this, done, tile))
    L.DomEvent.on(tile, 'error', L.Util.bind(this._tileOnError, this, done, tile))
    if (this.options.crossOrigin || this.options.crossOrigin === '') {
      tile.crossOrigin = this.options.crossOrigin === true ? '' : this.options.crossOrigin
    }
    if (typeof this.options.referrerPolicy === 'string') tile.referrerPolicy = this.options.referrerPolicy
    tile.alt = ''
    const url = this.getTileUrl(coords)
    const wait = tileWait(url)
    if (wait > 0) {
      setTimeout(() => { if (tile.isConnected) tile.src = url }, wait)
    } else {
      tile.src = url
    }
    return tile
  },
})

delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({ iconUrl: '', shadowUrl: '' })

export function fmtTime(unixSec, timezone) {
  return new Date(unixSec * 1000).toLocaleTimeString('en-US', {
    hour: 'numeric', minute: '2-digit', timeZone: timezone,
  })
}

export function fmtRelative(unixSec, nowSec) {
  const mins = Math.round((unixSec - nowSec) / 60)
  if (Math.abs(mins) < 3) return 'Now'
  const a = Math.abs(mins)
  const h = Math.floor(a / 60), m = a % 60
  const span = h ? (m ? `${h} hr ${m} min` : `${h} hr`) : `${m} min`
  return mins < 0 ? `${span} ago` : `in ${span}`
}

// The map grows out of the card, and shrinks back into it.
export const WINDOW_IN_MS  = 400

export const WINDOW_OUT_MS = 280

// The controls: fade in after the map is up, out before it fades.
export const CHROME_IN_MS  = 280

export const CHROME_OUT_MS = 100

// Teardown waits for both halves of the close.
export const IRIS_OUT_MS = CHROME_OUT_MS + WINDOW_OUT_MS

export const WINDOW_IN_EASE  = 'cubic-bezier(0.2, 0, 0, 1)'

export const WINDOW_OUT_EASE = 'cubic-bezier(0.4, 0, 0.2, 1)'

export const FADE_FRAMES = [{ opacity: 0 }, { opacity: 1 }]

// Kept short: the part under the card, where the map starts, has its tiles already.
export const ARM_TILE_WAIT_MS = 150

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

// Keyframes for the full map (`full`) growing out of the card's (`card`), or shrinking back.
// Both show the same spot at the same zoom, so a window the shape of the card's map opens to the
// whole layer while the layer slides from the card's centre to its own: nothing is scaled,
// and the map under the finger stays put. `layer` is the box being clipped.
export function growFrames({ layer, card, full, opening }) {
  const l = layer.getBoundingClientRect()
  const c = card.getBoundingClientRect()
  const f = full.getBoundingClientRect()
  if (!c.width || !f.width) return null
  // The card may still be springing back from the tap: its own size, about its centre.
  const w = card.offsetWidth, h = card.offsetHeight
  const cx = c.left + c.width / 2, cy = c.top + c.height / 2
  const inset = [
    cy - h / 2 - l.top, l.right - (cx + w / 2), l.bottom - (cy + h / 2), cx - w / 2 - l.left,
  ].map((v) => `${v}px`).join(' ')
  const radius = parseFloat(getComputedStyle(card).borderTopLeftRadius) || 0
  const slide = `translate(${cx - (f.left + f.width / 2)}px, ${cy - (f.top + f.height / 2)}px)`
  const small = { clipPath: `inset(${inset} round ${radius}px)` }
  const whole = { clipPath: 'inset(0px 0px 0px 0px round 0px)' }
  const there = { transform: slide }
  const home = { transform: 'translate(0px, 0px)' }
  // A short cross-fade at the card's end hides what differs there (its rain line).
  return opening
    ? { window: [small, whole], slide: [there, home], fade: [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1 }] }
    : { window: [whole, small], slide: [home, there], fade: [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }] }
}

export function snapshot(el) {
  const clone = el.cloneNode(true)
  const from = el.querySelectorAll('canvas')
  clone.querySelectorAll('canvas').forEach((c, i) => {
    try { c.getContext('2d')?.drawImage(from[i], 0, 0) } catch { /* leave it blank */ }
  })
  clone.style.marginBottom = '0'
  clone.querySelectorAll('button, a, [tabindex], [role="button"]').forEach(node => {
    node.tabIndex = -1
  })
  return clone
}

// Everything the loading sweep's reveal sets on the radar pane, for taking it
// off again (see startReveal).
export const REVEAL_STYLES = [
  'left', 'top', 'width', 'height', 'border-style', 'border-color', 'border-width',
  'mask-image', 'mask-repeat', 'mask-origin', 'mask-position', 'mask-size',
  '-webkit-mask-image', '-webkit-mask-repeat', '-webkit-mask-origin', '-webkit-mask-position', '-webkit-mask-size',
]

export const revealAnimates = () =>
  document.documentElement.dataset.shell === 'mobile' &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches
