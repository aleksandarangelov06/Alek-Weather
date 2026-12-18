import { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from 'react'
import { Minimize2, Play, Pause, Navigation, ZoomIn, ZoomOut } from 'lucide-react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { MRMS_BASE, inMrmsDomain, usViewBounds } from '../utils/mrms'
import { HrrrLayer, focusHrrrLayer, RETRY_MS } from '../utils/hrrrLayer'
import { tileWait, noteTileFailure, noteTileSuccess } from '../utils/tileTrip'
import { addBasemap } from '../utils/basemap'
import { RadarRain } from './RadarRain'
import { RadarSweep, SWEEP_PERIOD_MS } from './RadarSweep'
import { fetchWithin } from '../utils/fetchTimeout'
import { releasePress, springFrom } from '../utils/tactilePress'

const RADAR_LIST_TIMEOUT_MS = 8000

const FRAMES_URL = 'https://api.rainviewer.com/public/weather-maps.json'

const MRMS_QUERY = `${MRMS_BASE}/query?where=1%3D1&outFields=idp_validtime&returnGeometry=false&orderByFields=idp_validtime%20DESC&resultRecordCount=200&f=json`
const MRMS_FRAMES = 15

const MRMS_CLUSTER_MS = 150000

const MRMS_SRC_MAX_ZOOM = 8
const MRMS_BLUR_KM = 1.2

// Web Mercator half-circumference: the edge of the XYZ grid in projected metres.
const MERC_R = 20037508.342789244

const MrmsLayer = HrrrLayer.extend({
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

async function fetchMrmsFrames() {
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
const NEXRAD_SRC_MAX_ZOOM = 8
// Softening for NEXRAD, in km: the same as MRMS, whose grid is the same ~1 km.
const NEXRAD_BLUR_KM = 1.2
const AUTO_HD_ZOOM = 8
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
async function fetchNexradFrames(lat, lon, pinned = null) {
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

function pairAutoFrames(nexrad, mrms) {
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

const drawnSrc = (frame, hd) =>
  frame.src !== 'auto' ? frame.src : (hd || !frame.range ? 'nexrad' : 'mrms')

const layerKey = (frame, hd) =>
  frame.src === 'auto' ? `${frame.key}|${drawnSrc(frame, hd)}` : frame.key

const HRRR_META_URL = 'https://mesonet.agron.iastate.edu/data/gis/images/4326/hrrr/refd_0000.json'
const HRRR_TILE_URL = (min) =>
  `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/hrrr::REFD-F${String(min).padStart(4, '0')}-0/{z}/{x}/{y}.png`
const HRRR_STEP_MIN    = 15         // model output cadence
const HRRR_MAX_MIN     = 360        // last step we'll ever request from a run
const HRRR_HORIZON_SEC = 3 * 3600   // don't extend the timeline past now + 3h
// HRRR domain (approximate CONUS bounds); outside it the tiles are blank.
const inHrrrDomain = (lat, lon) => lat >= 21 && lat <= 53 && lon >= -134 && lon <= -60
const MAP_MIN_ZOOM     = 4
const MAP_MAX_ZOOM     = 12
const RADAR_NATIVE_MAX = 7 // RainViewer's 512px radar tiles cap here; higher returns "zoom level not supported"
const HOME_ZOOM        = 8
const RADAR_OPACITY     = 0.65
const RADAR_WINDOW      = 2 // frames either side of current kept attached to the map
const SCRUB_SETTLE_MS   = 90
const ZOOM_SETTLE_MS    = 300

const FEED_CACHE_MS = 10 * 60 * 1000
const feedCache = new Map()
const feedKey = (lat, lon, source, site) => `${lat},${lon},${source},${site ?? ''}`
function cachedFeed(lat, lon, source, site) {
  const hit = feedCache.get(feedKey(lat, lon, source, site))
  return hit && Date.now() - hit.at < FEED_CACHE_MS ? hit.feed : null
}
const LEGEND_RAINVIEWER = ['#43a4c3', '#326985', '#ffd900', '#ff3300', '#d193c9']
const LEGEND_NWS        = ['#02fd02', '#0173c5', '#fdf802', '#fd9500', '#fd0000']

const TICK_W   = 16
const TAP_SLOP = 4 // px of travel below which a pointer down/up is still a tap

const WIDE_TRACK_MQ = '(min-width: 900px)'

const clampIdx = (v, len) => Math.max(0, Math.min(len - 1, v))

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const onChange = () => setMatches(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [query])
  return matches
}

const idxAcrossTrack = (clientX, el, len) => {
  const rect = el.getBoundingClientRect()
  return Math.round(Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) * (len - 1))
}

const WHEEL_PX_MOUSE    = 150
const WHEEL_PX_TRACKPAD = 10

function isMouseWheel(e) {
  if (e.deltaMode !== 0) return true
  return e.wheelDeltaY != null && Math.abs(e.wheelDeltaY) % 120 === 0 && Math.abs(e.deltaY) >= 100
}

function retryTile({ tile }) {
  const url = tile.src
  noteTileFailure(url)
  const attempt = tile._retries ?? 0
  if (attempt >= RETRY_MS.length) return
  tile._retries = attempt + 1
  setTimeout(() => {
    if (tile.isConnected) tile.src = url
  }, Math.max(RETRY_MS[attempt], tileWait(url)))
}

const RainViewerLayer = L.TileLayer.extend({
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

function fmtTime(unixSec, timezone) {
  return new Date(unixSec * 1000).toLocaleTimeString('en-US', {
    hour: 'numeric', minute: '2-digit', timeZone: timezone,
  })
}

function fmtRelative(unixSec, nowSec) {
  const mins = Math.round((unixSec - nowSec) / 60)
  if (Math.abs(mins) < 3) return 'Now'
  const a = Math.abs(mins)
  const h = Math.floor(a / 60), m = a % 60
  const span = h ? (m ? `${h} hr ${m} min` : `${h} hr`) : `${m} min`
  return mins < 0 ? `${span} ago` : `in ${span}`
}

const WINDOW_IN_MS  = 200
const WINDOW_OUT_MS = 180
// The controls: fade in after the map is up, out before it fades.
const CHROME_IN_MS  = 200
const CHROME_OUT_MS = 100
// Teardown waits for both halves of the close.
const IRIS_OUT_MS = CHROME_OUT_MS + WINDOW_OUT_MS
const WINDOW_IN_EASE  = 'cubic-bezier(0.2, 0, 0, 1)'
const WINDOW_OUT_EASE = 'cubic-bezier(0.3, 0, 0.8, 0.15)'
const FADE_FRAMES = [{ opacity: 0 }, { opacity: 1 }]

const ARM_TILE_WAIT_MS = 400

const SETTLE_MAX_MS = 700

function homeAlready(map, home) {
  const off = map.latLngToContainerPoint(home).distanceTo(map.getSize().divideBy(2))
  return map.getZoom() === HOME_ZOOM && off < 2
}

// Sizes for the radar's layer and the box inside it, against the frame's box.
function irisGeometry(box) {
  const size = { left: '0px', top: '0px', width: `${box.width}px`, height: `${box.height}px` }
  return { circle: size, inner: size }
}

function snapshot(el) {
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

function IrisShell({ fill, className, frameRef, scrimRef, circleRef, innerRef, circleStyle, innerStyle, children }) {
  if (fill) return children
  return (
    <div ref={frameRef} className={className}>
      <div ref={scrimRef} className="radar-iris-scrim" aria-hidden="true" />
      <div ref={circleRef} className="radar-iris-circle" style={circleStyle}>
        <div ref={innerRef} className="radar-iris-inner" style={innerStyle}>
          {children}
        </div>
      </div>
    </div>
  )
}

// Everything the loading sweep's reveal sets on the radar pane, for taking it
// off again (see startReveal).
const REVEAL_STYLES = [
  'left', 'top', 'width', 'height', 'border-style', 'border-color', 'border-width',
  'mask-image', 'mask-repeat', 'mask-origin', 'mask-position', 'mask-size',
  '-webkit-mask-image', '-webkit-mask-repeat', '-webkit-mask-origin', '-webkit-mask-position', '-webkit-mask-size',
]

const revealAnimates = () =>
  document.documentElement.dataset.shell === 'mobile' &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches

// `site` pins the radar to one NEXRAD station (its 3-letter IEM id). `onMap`
// is handed the Leaflet map whenever it is made or remade, and null when it
// goes. `active` is false while a filled radar sits on a hidden page: it then
// pauses and leaves the keyboard alone.
export function WeatherRadar({
  location, timezone, mode = 'split', source: sourcePref = 'auto', site = null, fill = false, sky = '',
  rainFx = true, snow = false, onOpen = null, onMap = null, active = true,
}) {
  // A pinned station is NEXRAD, whatever the setting says.
  const source = site ? 'nexrad' : sourcePref
  const combined = mode === 'combined'
  const mapRef      = useRef(null)
  const mapInst     = useRef(null)
  const baseTileRef = useRef(null)
  const layerCache  = useRef(new Map()) // frame.key -> L.TileLayer (kept alive for smooth playback)
  const activeKey   = useRef(null)
  const wantedKey   = useRef(null) // latest frame requested; guards stale async loads
  const trackRef    = useRef(null)
  const dragRef     = useRef(null)
  const cardRef     = useRef(null)
  const pageScroll  = useRef(0)
  const scrollPinned = useRef(false)
  const holdClone   = useRef(null)
  const stillPress  = useRef(1)

  const [feed, setFeed] = useState(() =>
    cachedFeed(location.latitude, location.longitude, source, site) ?? { past: [], cast: [], fut: [] })
  const [view, setView] = useState('observed')
  const [idx, setIdx]             = useState(0)
  const [drag, setDrag]           = useState(null)
  const [scrubbing, setScrubbing] = useState(false)
  const dragging = scrubbing || drag != null
  const [outFrozen, setOutFrozen] = useState(null)
  const liveCtl = useRef({ idx: 0, playing: false })
  const [playing, setPlaying]     = useState(false)
  const [expanded, setExpanded]   = useState(false)
  const [mapReady, setMapReady]   = useState(false)
  // The loading sweep over the live map: 'loading' until the first radar frame
  // is in, 'reveal' while the beam paints it in, then 'done'. See startReveal.
  // revealRef holds the running reveal's teardown.
  const [sweep, setSweep] = useState('loading')
  const revealRef = useRef(null)
  const sweepRef = useRef(null)
  const [zooming, setZooming] = useState(false)
  const [rainMap, setRainMap]     = useState(null)
  const [hd, setHd] = useState(true)

  const [revealStyle, setRevealStyle] = useState(null)
  const irisFrameRef  = useRef(null)
  const irisCircleRef = useRef(null)
  const irisInnerRef  = useRef(null)
  const irisScrimRef  = useRef(null)
  const placeholderRef = useRef(null)
  const snapFrameTime = useRef(null)
  const cardBorders = useRef(null)
  const [hold, setHold] = useState(null)
  const [phase, setPhase] = useState(null)
  const windowMoving = phase !== null
  const [settling, setSettling] = useState(false)
  const [nowSec, setNowSec] = useState(() => Date.now() / 1000)
  useEffect(() => {
    if (!fill) return
    const id = setInterval(() => setNowSec(Date.now() / 1000), 60000)
    return () => clearInterval(id)
  }, [fill])

  const { latitude: lat, longitude: lon } = location
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const wantMrms = inMrmsDomain(lat, lon)
      const wantHrrr = inHrrrDomain(lat, lon)
      const wantNexrad = !!site || (wantMrms && (source === 'auto' || source === 'nexrad'))

      const [rvRes, mrmsRes, hrrrRes, nexradRes] = await Promise.allSettled([
        fetchWithin(FRAMES_URL, RADAR_LIST_TIMEOUT_MS).then(r => r.json()),
        wantMrms ? fetchMrmsFrames() : Promise.resolve([]),
        wantHrrr ? fetchWithin(HRRR_META_URL, RADAR_LIST_TIMEOUT_MS).then(r => r.json()) : Promise.resolve(null),
        wantNexrad ? fetchNexradFrames(lat, lon, site) : Promise.resolve([]),
      ])

      let rvPast = [], rvCast = []
      if (rvRes.status === 'fulfilled') {
        const data = rvRes.value
        const mk = (f) => ({
          key: f.path,
          src: 'rv',
          time: f.time,
          url: `${data.host}${f.path}/512/{z}/{x}/{y}/2/1_0.png`,
        })
        try {
          rvPast = (data.radar.past ?? []).map(mk)
          rvCast = (data.radar.nowcast ?? []).map(mk)
        } catch { /* malformed frame list: no RainViewer frames */ }
      }

      const mrmsPast = mrmsRes.status === 'fulfilled' ? mrmsRes.value : []
      const nexradPast = nexradRes.status === 'fulfilled' ? nexradRes.value : []
      const nexradPick = source === 'auto' ? pairAutoFrames(nexradPast, mrmsPast) : nexradPast
      const past = source === 'rainviewer'
        ? (rvPast.length > 0 ? rvPast : mrmsPast)
        : nexradPick.length > 0 ? nexradPick
        : mrmsPast.length > 0 ? mrmsPast
        : rvPast
      const newest = past[past.length - 1]

      const futFrames = []
      if (hrrrRes.status === 'fulfilled' && hrrrRes.value) {
        const init = Date.parse(hrrrRes.value.model_init_utc) / 1000
        const nowSec = Date.now() / 1000
        const covered = (rvCast.length ? rvCast[rvCast.length - 1] : newest)?.time ?? nowSec
        const pal = (past[0]?.src ?? (source === 'rainviewer' ? 'rv' : 'mrms')) === 'rv' ? 'rv' : 'nws'
        if (Number.isFinite(init)) {
          for (let m = HRRR_STEP_MIN; m <= HRRR_MAX_MIN; m += HRRR_STEP_MIN) {
            const t = init + m * 60
            if (t <= covered + 60) continue         // already on the timeline
            if (t > nowSec + HRRR_HORIZON_SEC) break // keep the timeline short
            futFrames.push({
              key: `hrrr:${init}:${m}:${pal}`,
              src: 'hrrr',
              time: t,
              url: HRRR_TILE_URL(m),
              run: init,
              pal,
            })
          }
        }
      }

      if (cancelled || (past.length === 0 && rvCast.length === 0 && futFrames.length === 0)) return
      const next = { past, cast: rvCast, fut: futFrames }
      feedCache.set(feedKey(lat, lon, source, site), { feed: next, at: Date.now() })
      setFeed(next)
    })()
    return () => { cancelled = true }
  }, [lat, lon, source, site])

  const [prevMode, setPrevMode] = useState(mode)
  if (mode !== prevMode) {
    setPrevMode(mode)
    setView('observed')
  }

  // Only US locations get a forecast half, so only they get the toggle.
  const canForecast = feed.fut.length > 0

  const { frames, pastCount } = useMemo(() => {
    const { past, cast, fut } = feed
    if (combined) {
      return { frames: [...past, ...cast, ...fut], pastCount: past.length }
    }
    if ((view === 'forecast' || past.length === 0) && fut.length > 0) {
      return { frames: [...cast, ...fut], pastCount: 0 }
    }
    return { frames: past, pastCount: past.length }
  }, [feed, view, combined])
  // The frame list as of the last render, for the radar's back handler.
  const framesRef = useRef(frames)
  useEffect(() => { framesRef.current = frames })
  // The controls' live frame and play state, for the back handler to freeze.
  useEffect(() => { liveCtl.current = { idx, playing } })

  const hasFrames = frames.length > 0

  const startIdx = Math.min(Math.max(0, pastCount - 1), Math.max(0, frames.length - 1))
  const [idxFor, setIdxFor] = useState({ frames: null, pastCount })
  if (idxFor.frames !== frames || idxFor.pastCount !== pastCount) {
    setIdxFor({ frames, pastCount })
    setIdx(startIdx)
  }

  // Init Leaflet map (without base tile — handled separately so it can swap on theme change)
  useEffect(() => {
    if (!mapRef.current || mapInst.current || !hasFrames) return
    const cache = layerCache.current
    const map = L.map(mapRef.current, {
      zoomControl: false,
      attributionControl: false,
      dragging: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      touchZoom: false,
      boxZoom: false,
      keyboard: false,
      minZoom: MAP_MIN_ZOOM,
      maxZoom: MAP_MAX_ZOOM,
      zoomSnap: 0,
      zoomDelta: 1,
      wheelPxPerZoomLevel: WHEEL_PX_MOUSE,
      wheelDebounceTime: 40,
      zoomAnimation: true,
      markerZoomAnimation: true,
      fadeAnimation: false,       // no tile cross-fade (composites every tile load)
      updateWhenZooming: false,   // don't refresh the tile grid mid-zoom
    })

    const onWheel = (e) => {
      map.options.wheelPxPerZoomLevel = isMouseWheel(e) ? WHEEL_PX_MOUSE : WHEEL_PX_TRACKPAD
    }
    const wheelEl = mapRef.current
    wheelEl.addEventListener('wheel', onWheel, { capture: true, passive: true })

    map.setView([location.latitude, location.longitude], HOME_ZOOM)
    // Starts at HOME_ZOOM, at or past AUTO_HD_ZOOM, which is what `hd`'s initial state says.
    map.on('zoomend', () => setHd(map.getZoom() >= AUTO_HD_ZOOM))

    let zoomSettle = 0
    map.on('zoomanim', (e) => {
      const active = cache.get(activeKey.current)
      const level = (z) => (active?._clampZoom ? active._clampZoom(Math.round(z)) : Math.round(z))
      if (level(e.zoom) === (active?._tileZoom ?? level(map.getZoom()))) return
      clearTimeout(zoomSettle)
      cache.forEach((layer, key) => {
        if (key === activeKey.current || key === wantedKey.current || !map.hasLayer(layer)) return
        layer.setOpacity(0)
        layer._radarLoaded = false // tiles go with it; wait for a reload next time
        map.removeLayer(layer)
      })
      setZooming(true)
    })
    map.on('zoomend', () => {
      clearTimeout(zoomSettle)
      zoomSettle = setTimeout(() => setZooming(false), ZOOM_SETTLE_MS)
    })
    L.marker([location.latitude, location.longitude], {
      icon: L.divIcon({ className: 'radar-here', iconSize: [12, 12], iconAnchor: [6, 6] }),
      interactive: false,
      keyboard: false,
    }).addTo(map)
    // The radar frames get a pane of their own, above the basemap (tilePane,
    // 200) and below markers and overlays: one element the loading sweep's
    // reveal can mask without masking the map under it (see startReveal).
    map.createPane('radar').style.zIndex = '250'
    mapInst.current = map
    setMapReady(true)
    setRainMap(map)
    return () => {
      wheelEl.removeEventListener('wheel', onWheel, { capture: true })
      revealRef.current?.stop()
      revealRef.current = null
      map.remove()
      mapInst.current = null
      baseTileRef.current = null
      cache.clear()
      activeKey.current = null
      setMapReady(false)
      setRainMap(null)
      setSweep('loading')
      clearTimeout(zoomSettle)
      setZooming(false)
    }
  }, [hasFrames, location.latitude, location.longitude])

  // rainMap is the live map's identity: it changes even when the map is remade
  // within one commit, which mapReady alone would not show.
  const onMapRef = useRef(onMap)
  useEffect(() => { onMapRef.current = onMap })
  useEffect(() => {
    onMapRef.current?.(rainMap)
  }, [rainMap])
  useEffect(() => () => onMapRef.current?.(null), [])

  const [wasActive, setWasActive] = useState(active)
  if (active !== wasActive) {
    setWasActive(active)
    if (!active) setPlaying(false)
  }

  // Add base tile layer once map is ready
  useEffect(() => {
    const map = mapInst.current
    if (!map || !mapReady) return
    const remove = addBasemap(L, map, (base) => { baseTileRef.current = base })
    return () => {
      remove()
      baseTileRef.current = null
    }
  }, [mapReady])


  useEffect(() => {
    const map = mapInst.current
    const el = sweepRef.current
    if (!map || !mapReady || !el || sweep === 'done') return
    const here = [location.latitude, location.longitude]
    let box = null
    const measure = () => {
      const m = mapRef.current
      box = { x: m?.offsetLeft ?? 0, y: m?.offsetTop ?? 0, w: el.clientWidth, h: el.clientHeight }
    }
    const place = () => {
      const p = map.latLngToContainerPoint(here)
      el.style.setProperty('--sweep-dx', `${box.x + p.x - box.w / 2}px`)
      el.style.setProperty('--sweep-dy', `${box.y + p.y - box.h / 2}px`)
    }
    const onResize = () => { measure(); place() }
    onResize()
    map.on('move zoom viewreset', place)
    map.on('resize', onResize)
    return () => {
      map.off('move zoom viewreset', place)
      map.off('resize', onResize)
    }
  }, [mapReady, sweep, location.latitude, location.longitude])

  // The first radar frame, painted in by the loading sweep's beam. The radar
  // pane is masked to the sector the beam has swept since the frame arrived: a
  // conic gradient centred on the location (where the beam pivots), whose
  // angle (--reveal, registered in App.css) runs from 0 to a full turn on the
  // beam's own clock, starting from where the beam is at that moment, so the
  // radar appears just behind its leading edge. After one turn the mask comes
  // off and the sweep fades out. Called from the layer effect's show(), before
  // the frame's opacity goes up, so the frame is never drawn unmasked.
  //
  // The mask is drawn over its element's box and hides everything outside it,
  // and the pane has no box: Leaflet leaves it at the map pane's origin, which
  // moves with every pan. So for the length of the reveal the pane is given one
  // that covers the map's view (a transparent border on its top and left keeps
  // its children exactly where they were), and the mask image is laid over the
  // view. Kept there through pans, zooms and resizes.
  //
  // Skipped under reduced motion, where the beam holds still: the frame just shows.
  const startReveal = useCallback(() => {
    const map = mapInst.current
    const pane = map?.getPane('radar')
    const turn = sweepRef.current?.querySelector('.radar-sweep-rotor')?.getAnimations?.()[0]
    const progress = turn?.effect?.getComputedTiming?.().progress
    if (!map || !pane?.animate || progress == null ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setSweep('done')
      return
    }
    const here = [location.latitude, location.longitude]
    const from = progress * 360
    const s = pane.style
    const place = () => {
      const v = map.containerPointToLayerPoint([0, 0]) // the view's top-left, in the pane
      const size = map.getSize()
      const c = map.latLngToContainerPoint(here)
      const lx = Math.min(0, v.x)
      const ly = Math.min(0, v.y)
      s.left = `${lx}px`
      s.top = `${ly}px`
      s.borderStyle = 'solid'
      s.borderColor = 'transparent'
      s.borderWidth = `${-ly}px 0 0 ${-lx}px`
      s.width = `${Math.max(0, v.x + size.x)}px`
      s.height = `${Math.max(0, v.y + size.y)}px`
      s.webkitMaskPosition = s.maskPosition = `${v.x - lx}px ${v.y - ly}px`
      s.webkitMaskSize = s.maskSize = `${size.x}px ${size.y}px`
      s.webkitMaskImage = s.maskImage =
        `conic-gradient(from ${from}deg at ${c.x}px ${c.y}px, #000 var(--reveal), transparent var(--reveal))`
    }
    place()
    s.webkitMaskRepeat = s.maskRepeat = 'no-repeat'
    s.webkitMaskOrigin = s.maskOrigin = 'border-box'
    const anim = pane.animate([{ '--reveal': '0deg' }, { '--reveal': '360deg' }], {
      duration: SWEEP_PERIOD_MS, easing: 'linear', fill: 'forwards',
    })
    // On the clock the beam's angle was just read on, not the next frame's.
    const now = document.timeline?.currentTime
    if (now != null) anim.startTime = now
    map.on('move zoom resize viewreset zoomend', place)
    const stop = () => {
      map.off('move zoom resize viewreset zoomend', place)
      anim.cancel()
      for (const p of REVEAL_STYLES) s.removeProperty(p)
    }
    anim.onfinish = () => {
      stop()
      revealRef.current = null
      setSweep('done')
    }
    revealRef.current = { stop }
    setSweep('reveal')
  }, [location.latitude, location.longitude])

  useEffect(() => {
    const map = mapInst.current
    if (!map || !mapReady || frames.length === 0) return

    const getLayer = (frame, attach) => {
      const key = layerKey(frame, hd)
      let layer = layerCache.current.get(key)
      if (!layer) {
        const src = drawnSrc(frame, hd)
        const opts = {
          opacity: 0, zIndex: 200, maxZoom: MAP_MAX_ZOOM, crossOrigin: true, className: 'radar-tiles', pane: 'radar',
          rainRamp: src === 'hrrr' ? frame.pal : src === 'rv' ? 'rv' : 'nws',
        }
        if (src === 'mrms') {
          layer = new MrmsLayer('', {
            ...opts, timeRange: frame.range, run: Number(frame.range.split(',')[1]) / 1000,
            srcMaxZoom: MRMS_SRC_MAX_ZOOM, blurKm: MRMS_BLUR_KM,
          })
        } else if (src === 'nexrad') {
          layer = new HrrrLayer(frame.url, {
            ...opts, run: frame.time, srcMaxZoom: NEXRAD_SRC_MAX_ZOOM, blurKm: NEXRAD_BLUR_KM,
          })
        } else if (src === 'hrrr') {
          layer = new HrrrLayer(frame.url, { ...opts, palette: frame.pal, run: frame.run })
        } else {
          layer = new RainViewerLayer(frame.url, {
            ...opts, tileSize: 512, zoomOffset: -1, maxNativeZoom: RADAR_NATIVE_MAX + 1,
          })
          layer.on('tileerror', retryTile)
          layer.on('tileload', ({ tile }) => noteTileSuccess(tile.src))
        }
        layer.on('load', () => { layer._radarLoaded = true })
        layerCache.current.set(key, layer)
      }
      if (attach && !map.hasLayer(layer)) layer.addTo(map)
      return layer
    }

    const narrow = windowMoving || zooming
    const win = narrow ? 0 : playing ? RADAR_WINDOW + 1 : RADAR_WINDOW

    const inWindow = new Set()
    for (let d = -win; d <= win; d++) {
      inWindow.add(layerKey(frames[((idx + d) % frames.length + frames.length) % frames.length], hd))
    }
    layerCache.current.forEach((layer, key) => {
      if (!inWindow.has(key) && map.hasLayer(layer) && key !== activeKey.current) {
        layer.setOpacity(0)
        layer._radarLoaded = false // tiles get unloaded on detach; wait for reload next time
        map.removeLayer(layer)
      }
    })

    const frame = frames[idx]
    if (!frame) return
    const key = layerKey(frame, hd)
    wantedKey.current = key
    const layer = getLayer(frame, false)
    // The forecast's tiles for this frame are drawn ahead of any other's.
    focusHrrrLayer(layer)

    const show = () => {
      if (wantedKey.current !== key) return // user moved on before this loaded
      const prev = activeKey.current
      if (prev && prev !== key) {
        const prevLayer = layerCache.current.get(prev)
        if (prevLayer) prevLayer.setOpacity(0)
      }
      // The first frame since the map was made: the sweep paints it in rather
      // than it appearing at once. Set up before the opacity below, in the
      // same task, so the frame is never drawn unmasked.
      if (!prev) startReveal()
      layer.setOpacity(RADAR_OPACITY)
      activeKey.current = key
    }

    const attachAndShow = () => {
      if (!map.hasLayer(layer)) layer.addTo(map)
      if (layer._radarLoaded) show()
      else layer.once('load', show)
    }

    if (dragging && !layer._radarLoaded) {
      const settle = setTimeout(attachAndShow, SCRUB_SETTLE_MS)
      return () => clearTimeout(settle)
    }
    attachAndShow()
    if (dragging || narrow) return

    getLayer(frames[(idx + 1) % frames.length], true)
    const idle = window.requestIdleCallback ?? ((cb) => setTimeout(cb, 16))
    const cancelIdle = window.cancelIdleCallback ?? clearTimeout
    let d = 2
    let handle = 0
    const next = () => {
      getLayer(frames[(idx + d) % frames.length], true)
      if (++d <= win) handle = idle(next, { timeout: 300 })
    }
    if (d <= win) handle = idle(next, { timeout: 300 })
    return () => cancelIdle(handle)
  }, [mapReady, frames, idx, playing, hd, dragging, windowMoving, zooming, startReveal])

  useEffect(() => {
    if (!playing || frames.length === 0) return
    let holds = 0
    const id = setInterval(() => {
      if (document.hidden) return
      const next = (idx + 1) % frames.length
      const layer = layerCache.current.get(layerKey(frames[next], hd))
      if (layer?._radarLoaded || ++holds >= 4) setIdx(next)
    }, 450)
    return () => clearInterval(id)
  }, [playing, frames, idx, hd])

  const expand = () => {
    pageScroll.current = window.scrollY
    scrollPinned.current = true
    const el = cardRef.current
    stillPress.current = releasePress(el?.querySelector('.radar-map-wrap'))
    const cs = el && getComputedStyle(el)
    cardBorders.current = cs
      ? [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth]
      : null
    setHold(el
      ? {
          height: `${el.getBoundingClientRect().height}px`,
          marginBottom: cs.marginBottom,
          borderRadius: cs.borderRadius,
        }
      : null)
    baseTileRef.current?.getMaplibreMap()?.redraw()
    holdClone.current = el ? snapshot(el) : null
    snapFrameTime.current = frames[idx]?.time ?? null
    history.pushState({ overlay: 'radar' }, '')
    if (!revealAnimates()) { setExpanded(true); return }
    setRevealStyle(irisGeometry({ width: window.innerWidth, height: window.innerHeight }))
    setExpanded(true)
    setPhase('arm')
  }

  const collapse = () => history.back()

  useEffect(() => {
    if (!expanded) return
    if (phase === 'out') return
    const handler = () => {
      setPlaying(false)
      setOutFrozen(liveCtl.current)
      const t = snapFrameTime.current
      const back = t == null ? -1 : framesRef.current.findIndex(f => f.time === t)
      if (back !== -1) setIdx(back)
      if (!revealStyle) {
        setExpanded(false); setPhase(null); setHold(null); holdClone.current = null
        return
      }
      setPhase('out')
    }
    window.addEventListener('popstate', handler)
    return () => window.removeEventListener('popstate', handler)
  }, [expanded, phase, revealStyle])

  useEffect(() => {
    if (phase !== 'arm') return
    let inner, cap, unhook
    const outer = requestAnimationFrame(() => {
      const box = cardRef.current?.getBoundingClientRect()
      mapInst.current?.invalidateSize()
      if (box) setRevealStyle(irisGeometry(box))
      inner = requestAnimationFrame(() => {
        const pending = [baseTileRef.current, layerCache.current.get(activeKey.current)]
          .filter(l => l?.isLoading?.())
        if (pending.length === 0) { setPhase('in'); return }
        const unhooks = []
        const go = () => { clearTimeout(cap); unhook?.(); unhook = null; setPhase('in') }
        let left = pending.length
        for (const l of pending) {
          const h = () => { if (--left === 0) go() }
          l.once('load', h)
          unhooks.push(() => l.off('load', h))
        }
        unhook = () => unhooks.forEach(u => u())
        cap = setTimeout(go, ARM_TILE_WAIT_MS)
      })
    })
    return () => {
      cancelAnimationFrame(outer); cancelAnimationFrame(inner)
      clearTimeout(cap); unhook?.()
    }
  }, [phase])

  useLayoutEffect(() => {
    if (phase !== 'in' && phase !== 'out') return
    const circle = irisCircleRef.current
    const scrim  = irisScrimRef.current
    const opening = phase === 'in'
    if (!circle) {
      if (!opening) return
      const t = setTimeout(() => setPhase('chrome'), WINDOW_IN_MS)
      return () => clearTimeout(t)
    }
    const order = (frames) => (opening ? frames : [...frames].reverse())
    const timing = opening
      ? { duration: WINDOW_IN_MS, easing: WINDOW_IN_EASE, fill: 'both' }
      : { duration: WINDOW_OUT_MS, delay: CHROME_OUT_MS, easing: WINDOW_OUT_EASE, fill: 'both' }
    const anims = [circle.animate(order(FADE_FRAMES), timing)]
    if (scrim) anims.push(scrim.animate(order(FADE_FRAMES), { ...timing, easing: 'linear' }))
    if (opening) anims[0].onfinish = () => setPhase('chrome')
    return () => anims.forEach(a => a.cancel())
  }, [phase])

  useEffect(() => {
    if (phase !== 'out') return
    const map = mapInst.current
    if (!map) return
    const home = [location.latitude, location.longitude]
    if (homeAlready(map, home)) return
    map.flyTo(home, HOME_ZOOM, { duration: IRIS_OUT_MS / 1000, easeLinearity: 0.5 })
    return () => map.stop()
  }, [phase, location.latitude, location.longitude])

  useEffect(() => {
    if (phase !== 'chrome') return
    const t = setTimeout(() => setPhase(null), CHROME_IN_MS)
    return () => clearTimeout(t)
  }, [phase])

  useEffect(() => {
    if (phase !== 'out') return
    const t = setTimeout(() => {
      setExpanded(false)
      setPhase(null)
      setRevealStyle(null)
      setHold(null)
      setSettling(!!holdClone.current)
    }, IRIS_OUT_MS)
    return () => clearTimeout(t)
  }, [phase])

  useEffect(() => {
    if (!settling) return
    let done = false
    const unhooks = []
    const finish = () => {
      if (done) return
      done = true
      setSettling(false)
      holdClone.current = null
    }
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => {
        raf = requestAnimationFrame(() => {
          const pending = [baseTileRef.current, layerCache.current.get(activeKey.current)]
            .filter(l => l?.isLoading?.())
          if (pending.length === 0) { finish(); return }
          let left = pending.length
          for (const l of pending) {
            const h = () => { if (--left === 0) finish() }
            l.once('load', h)
            unhooks.push(() => l.off('load', h))
          }
        })
      })
    })
    const cap = setTimeout(finish, SETTLE_MAX_MS)
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(cap)
      unhooks.forEach(u => u())
    }
  }, [settling])

  useLayoutEffect(() => {
    if (!scrollPinned.current) return
    window.scrollTo(0, pageScroll.current)
    // Disarmed on the way out, so this never fires on an unrelated render.
    if (!expanded) scrollPinned.current = false
  }, [expanded])

  useEffect(() => {
    if (!expanded && !(fill && active)) return
    const onKey = (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
      // Typing, or a dialog over the map, keeps its keys.
      const el = e.target
      if (el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      if (!expanded && (document.querySelector('[aria-modal="true"]') || el?.closest?.('[data-map-keys="off"]'))) return
      if (e.key === 'Escape') {
        if (expanded && phase !== 'out' && phase !== 'shrink') collapse()
      } else if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault() // stop the page from scrolling
        setPlaying(v => !v)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        setPlaying(false)
        setIdx(i => (i + 1) % frames.length)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        setPlaying(false)
        setIdx(i => (i - 1 + frames.length) % frames.length)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        mapInst.current?.zoomIn()
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        mapInst.current?.zoomOut()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [expanded, fill, active, frames.length, phase])

  useEffect(() => {
    const map = mapInst.current
    if (!map) return
    const t = setTimeout(() => {
      map.invalidateSize()
      if (!expanded && !fill) map.setView([location.latitude, location.longitude], HOME_ZOOM, { animate: false })
    }, 80)
    if (expanded || fill) {
      map.dragging.enable(); map.scrollWheelZoom.enable()
      map.doubleClickZoom.enable(); map.touchZoom.enable()
    } else {
      map.dragging.disable(); map.scrollWheelZoom.disable()
      map.doubleClickZoom.disable(); map.touchZoom.disable()
    }
    return () => clearTimeout(t)
  }, [expanded, fill, mapReady, location.latitude, location.longitude])

  useEffect(() => {
    const el = mapRef.current
    const map = mapInst.current
    if (!el || !map) return
    const ro = new ResizeObserver(() => map.invalidateSize())
    ro.observe(el)
    return () => ro.disconnect()
  }, [mapReady])

  useLayoutEffect(() => {
    const map = mapInst.current
    if (!map || expanded || fill) return
    map.invalidateSize()
    map.setView([location.latitude, location.longitude], HOME_ZOOM, { animate: false })
  }, [expanded, fill, mapReady, location.latitude, location.longitude])

  const usOnly = frames.length > 0 && frames.every((f) => f.src !== 'rv')
  const usBounds = useMemo(
    () => (usOnly ? usViewBounds(location.latitude, location.longitude) : null),
    [usOnly, location.latitude, location.longitude],
  )
  useEffect(() => {
    const map = mapInst.current
    if (!map || !usBounds) return
    const bounds = L.latLngBounds(usBounds)
    const fitMinZoom = () => {
      map.setMinZoom(Math.min(MAP_MAX_ZOOM - 3, Math.max(MAP_MIN_ZOOM, map.getBoundsZoom(bounds, true))))
    }
    map.options.maxBoundsViscosity = 1 // a hard edge, not a rubber band
    map.setMaxBounds(bounds)
    fitMinZoom()
    map.on('resize', fitMinZoom)
    return () => {
      map.off('resize', fitMinZoom)
      // The map may already be gone (unmount removes it first).
      if (mapInst.current !== map) return
      map.setMaxBounds(null)
      map.setMinZoom(MAP_MIN_ZOOM)
    }
  }, [mapReady, usBounds])

  const handleLocate = useCallback(() => {
    const map = mapInst.current
    if (!map) return
    map.setView([location.latitude, location.longitude], HOME_ZOOM, { animate: true })
  }, [location.latitude, location.longitude])

  // The radar layer currently on screen, for RadarRain to read its tiles from.
  const getActiveLayer = useCallback(() => layerCache.current.get(activeKey.current), [])

  const handleZoomIn  = useCallback(() => mapInst.current?.zoomIn(),  [])
  const handleZoomOut = useCallback(() => mapInst.current?.zoomOut(), [])

  const fullSize = expanded || fill

  const wideTrack = useMediaQuery(WIDE_TRACK_MQ)
  const stripScrubber = fill && !wideTrack

  const handlePointerDown = useCallback((e) => {
    setPlaying(false)
    e.currentTarget.setPointerCapture(e.pointerId)
    if (!stripScrubber) {
      dragRef.current = { whole: true }
      setScrubbing(true)
      setIdx(idxAcrossTrack(e.clientX, e.currentTarget, frames.length))
      return
    }
    dragRef.current = { x0: e.clientX, from: idx, moved: false }
    setDrag(idx)
  }, [stripScrubber, idx, frames.length])

  const handlePointerMove = useCallback((e) => {
    const d = dragRef.current
    if (!d) return
    if (d.whole) {
      setIdx(idxAcrossTrack(e.clientX, trackRef.current, frames.length))
      return
    }
    const dx = e.clientX - d.x0
    // A few pixels of slop, so a tap that shivers is still a tap.
    if (Math.abs(dx) > TAP_SLOP) d.moved = true
    const pos = clampIdx(d.from - dx / TICK_W, frames.length)
    setDrag(pos)
    setIdx(Math.round(pos))
  }, [frames.length])

  const handlePointerUp = useCallback((e) => {
    const d = dragRef.current
    dragRef.current = null
    if (d && !d.whole && !d.moved && trackRef.current) {
      const rect = trackRef.current.getBoundingClientRect()
      const off  = (e.clientX - rect.left - rect.width / 2) / TICK_W
      setIdx(Math.round(clampIdx(d.from + off, frames.length)))
    }
    setDrag(null)
    setScrubbing(false)
  }, [frames.length])

  const attachSnapshot = useCallback((node) => {
    if (node && holdClone.current) node.appendChild(holdClone.current)
  }, [])
  const attachSettle = useCallback((node) => {
    if (!node) return
    const card = node.parentElement
    if (card) {
      let widths = cardBorders.current
      if (!widths) {
        const cs = getComputedStyle(card)
        widths = [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth]
      }
      node.style.inset = widths.map(w => `-${parseFloat(w) || 0}px`).join(' ')
    }
    attachSnapshot(node)
  }, [attachSnapshot])
  const attachPlaceholder = useCallback((node) => {
    placeholderRef.current = node
    attachSnapshot(node)
    if (node && holdClone.current && stillPress.current < 1) {
      springFrom(holdClone.current.querySelector('.radar-map-wrap'), stillPress.current)
      stillPress.current = 1
    }
  }, [attachSnapshot])

  if (frames.length === 0) {
    return fill ? (
      <div className="card radar-card radar-fill" aria-busy="true">
        <div className="radar-map-wrap">
          <div className="radar-map" />
          <RadarSweep />
        </div>
      </div>
    ) : null
  }

  const frozenCtl    = phase === 'out' ? outFrozen : null
  const shownIdx     = frozenCtl ? frozenCtl.idx : idx
  const shownPlaying = frozenCtl ? frozenCtl.playing : playing
  const frameSrc     = frames[shownIdx] && drawnSrc(frames[shownIdx], hd)
  const frameRamp    = frameSrc === 'hrrr' ? frames[shownIdx].pal : frameSrc
  const legendColors = frameRamp === 'rv' ? LEGEND_RAINVIEWER : LEGEND_NWS

  const showDivider = combined && pastCount > 0 && pastCount < frames.length

  const SOURCE_NAMES = {
    mrms: 'NOAA MRMS radar',
    // Names the site, since which radar it is decides where the coverage ends.
    nexrad: `NOAA NEXRAD ${frames[shownIdx]?.site ?? ''}`.trim(),
    rv:   'RainViewer radar',
    hrrr: 'NOAA HRRR model',
  }
  const sourceLabel = shownIdx >= pastCount
    ? `Forecast · ${frameSrc === 'hrrr' ? SOURCE_NAMES.hrrr : 'RainViewer nowcast'}`
    : `Observed · ${SOURCE_NAMES[frameSrc] ?? SOURCE_NAMES.rv}`

  const irisOn = !!revealStyle && (phase === 'arm' || phase === 'in' || phase === 'out')
  const irisFramed = !!revealStyle && (expanded || irisOn)
  const irisC =
    (irisFramed ? ' radar-iris--framed' : '') +
    (irisOn ? ` radar-iris--on radar-iris--${phase}` : '') +
    (phase === 'chrome' ? ' radar-iris--chrome' : '')

  return (
    <>
    {expanded && hold && (
      <div className="radar-placeholder" style={hold} ref={attachPlaceholder} aria-hidden="true" />
    )}
    <IrisShell
      fill={fill}
      className={`radar-iris${irisC}`}
      frameRef={irisFrameRef}
      scrimRef={irisScrimRef}
      circleRef={irisCircleRef}
      innerRef={irisInnerRef}
      circleStyle={irisOn ? revealStyle.circle : undefined}
      innerStyle={irisOn ? revealStyle.inner : undefined}
    >
    {expanded && (
      <div className={`radar-sky ${sky}`} aria-hidden="true" />
    )}
    <div
      ref={cardRef}
      className={`card radar-card${expanded ? ' radar-expanded' : ''}${fill ? ' radar-fill' : ''}${settling ? ' radar-settling' : ''}`}
    >
      {/* The still, held over the card just after it closes — see SETTLE_MAX_MS. */}
      {settling && <div className="radar-settle" ref={attachSettle} aria-hidden="true" />}
      {!expanded && !fill && (
        <div className="radar-header">
          <span className="section-label" style={{ margin: 0 }}>RADAR</span>
        </div>
      )}

      <div className="radar-map-stage">
      <div className="radar-map-wrap">
        <div ref={mapRef} className="radar-map" />
        <RadarSweep done={sweep === 'done'} dot={false} enter={false} anchorRef={sweepRef} />
        {rainFx && rainMap && (
          <RadarRain map={rainMap} getLayer={getActiveLayer} snow={snow} paused={irisOn} />
        )}
        {fill && (
          <div className="radar-map-tools" role="group" aria-label="Map">
            <button className="radar-zoom-btn" onClick={handleZoomIn} aria-label="Zoom in" title="Zoom in">
              <ZoomIn size={18} />
            </button>
            <button className="radar-zoom-btn" onClick={handleZoomOut} aria-label="Zoom out" title="Zoom out">
              <ZoomOut size={18} />
            </button>
            <span className="radar-map-tools-sep" aria-hidden="true" />
            <button className="radar-locate-btn" onClick={handleLocate} aria-label="Center on location" title="Center on location">
              <Navigation size={17} />
            </button>
          </div>
        )}
        {expanded && (
          <>
            <button className="radar-expand-btn radar-expand-btn--floating" onClick={collapse} aria-label="Collapse">
              <Minimize2 size={20} />
            </button>
            <div className="radar-zoom-btns">
              <button className="radar-zoom-btn" onClick={handleZoomIn} aria-label="Zoom in">
                <ZoomIn size={16} />
              </button>
              <button className="radar-zoom-btn" onClick={handleZoomOut} aria-label="Zoom out">
                <ZoomOut size={16} />
              </button>
            </div>
          </>
        )}
        {!expanded && !fill && !phase && (
          <div
            className="radar-map-tap"
            onClick={onOpen ?? expand}
            onKeyDown={onOpen ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen() } } : undefined}
            tabIndex={onOpen ? 0 : undefined}
            role="button"
            aria-label={onOpen ? 'Open the radar page' : 'Expand radar'}
            title={onOpen ? 'Open radar' : undefined}
          />
        )}
      </div>
      </div>

      <div className="radar-controls">
        {expanded && (
          <button className="radar-locate-btn" onClick={handleLocate} aria-label="Center on location">
            <Navigation size={15} />
          </button>
        )}
        {fill ? (
          <div className="radar-main-row radar-main-row--dock">
            <button className={`radar-play-circle${playing ? ' is-playing' : ''}`} onClick={() => setPlaying(v => !v)} aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause (Space)' : 'Play (Space)'}>
              {playing ? <Pause size={20} /> : <Play size={20} />}
            </button>
            <div className="radar-time-block">
              <div className="radar-big-time">
                {frames[idx] ? fmtTime(frames[idx].time, timezone) : ''}
              </div>
              <div className="radar-time-sub">
                <span className={`radar-rel${idx >= pastCount ? ' radar-rel--future' : ''}`}>
                  {frames[idx] ? fmtRelative(frames[idx].time, nowSec) : ''}
                </span>
                <span className="radar-time-src">{sourceLabel}</span>
              </div>
            </div>
            <div className="radar-legend radar-legend--dock" aria-label="Precipitation intensity, light to heavy">
              <span className="radar-legend-lbl">Light</span>
              <div className="radar-legend-blocks">
                {legendColors.map((color, i) => (
                  <div key={i} className="radar-legend-block" style={{ background: color }} />
                ))}
              </div>
              <span className="radar-legend-lbl">Heavy</span>
            </div>
          </div>
        ) : (
          <div className="radar-main-row">
            <div className="radar-big-time">
              {frames[shownIdx] ? fmtTime(frames[shownIdx].time, timezone) : ''}
            </div>
            <div className="radar-row-actions">
              <button className={`radar-play-circle${shownPlaying ? ' is-playing' : ''}`} onClick={() => setPlaying(v => !v)} aria-label={shownPlaying ? 'Pause' : 'Play'}>
                {shownPlaying ? <Pause size={22} /> : <Play size={22} />}
              </button>
            </div>
          </div>
        )}

        {(expanded || fill) && canForecast && !combined && (
          <div className="radar-view-toggle" role="group" aria-label="Radar timeline">
            {[
              { value: 'observed', label: 'Observed' },
              { value: 'forecast', label: 'Forecast' },
            ].map(opt => (
              <button
                key={opt.value}
                className={`radar-view-btn${view === opt.value ? ' radar-view-btn--active' : ''}`}
                onClick={() => setView(opt.value)}
                aria-pressed={view === opt.value}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        <div
          className={[
            'radar-tick-track',
            stripScrubber && 'radar-tick-track--strip',
            stripScrubber && drag !== null && 'radar-tick-track--dragging',
            fullSize && wideTrack && 'radar-tick-track--wide',
            !stripScrubber && 'radar-tick-track--rail',
            !stripScrubber && scrubbing && 'radar-tick-track--scrubbing',
          ].filter(Boolean).join(' ')}
          ref={trackRef}
          style={stripScrubber ? { '--radar-tick-w': `${TICK_W}px` } : undefined}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          {!stripScrubber && frames.length > 0 && (
            <div
              className="radar-scrub"
              aria-hidden="true"
              style={{
                '--scrub-pos': `${((shownIdx + 0.5) / frames.length) * 100}%`,
                '--scrub-fc': `${(pastCount / frames.length) * 100}%`,
              }}
            >
              <div className="radar-scrub-rail" />
              {pastCount < frames.length && <div className="radar-scrub-forecast" />}
              <div className="radar-scrub-fill" />
              <div className="radar-scrub-thumb" />
            </div>
          )}
          <div
            className="radar-tick-strip"
            style={stripScrubber
              ? { transform: `translate3d(${-((drag ?? idx) + 0.5) * TICK_W}px, 0, 0)` }
              : undefined}
          >
            {frames.map((frame, i) => {
              const d    = new Date(frame.time * 1000)
              const prev = i > 0 ? new Date(frames[i - 1].time * 1000) : null
              const isHour = prev !== null && d.getHours() !== prev.getHours()
              return (
                <div key={i} className="radar-tick-col">
                  {showDivider && i === pastCount && <span className="radar-now-divider" aria-hidden="true" />}
                  <div className={[
                    'radar-tick',
                    i === idx      && 'radar-tick--active',
                    isHour         && 'radar-tick--hour',
                    i >= pastCount && 'radar-tick--forecast',
                  ].filter(Boolean).join(' ')} />
                  {isHour && (
                    <span className="radar-tick-label">
                      {d.toLocaleTimeString('en-US', { hour: 'numeric', timeZone: timezone })}
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        {/* Fill carries both of these in the dock's top row instead. */}
        {!fill && (
          <>
            <div className="radar-legend">
              <span className="radar-legend-lbl">Light</span>
              <div className="radar-legend-blocks">
                {legendColors.map((color, i) => (
                  <div key={i} className="radar-legend-block" style={{ background: color }} />
                ))}
              </div>
              <span className="radar-legend-lbl">Heavy</span>
            </div>

            <p className="radar-source">{sourceLabel}</p>
          </>
        )}
      </div>
    </div>
    </IrisShell>
    </>
  )
}
