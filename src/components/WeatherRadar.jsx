import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useCallback } from 'react'
import { Minimize2, Play, Pause, Navigation, RadioTower, ZoomIn, ZoomOut } from 'lucide-react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { inMrmsDomain } from '../utils/mrms'
import { HrrrLayer, fadeLayerIn, focusHrrrLayer } from '../utils/hrrrLayer'
import { primeLayer, swapLayers, whenPainted } from '../utils/frameSwap'
import { reachWindow, tilesOnMap } from '../utils/windowReach'
import { nearestLeft } from '../utils/scrubFrames'
import { addBasemap } from '../utils/basemap'
import { RadarRain } from './RadarRain'
import { RadarRing } from './RadarRing'
import { RadarStorms } from './RadarStorms'
import { RadarBackdrop } from './RadarBackdrop'
import { RadarLoadingCard, RadarLoadingFill } from './RadarLoadingCard'
import { RadarPlacePick } from './RadarPlacePick'
import { ForecastGap, RadarSwitch } from './RadarSwitch'
import { RadarPicker } from './RadarPicker'
import { warmGlass } from '../utils/warmGlass'
import { autoRadar, frameAt, nearestSite, nextFrame } from '../utils/radarCoverage'

// The longest the loading backdrop waits on the base map.
const BACKDROP_MAX_MS = 6000
// The controls' blur and shadows freeze the screen for about 0.2 s the first time the phone
// draws them after the app starts. warmGlass.js gets that over with on the home screen. Opened
// before it could, the radar goes without them until the map has rested.
const EFFECTS_AFTER_MS = 500
let effectsDrawn = false
// How long the map rests before the wider view is fetched.
const WARM_AFTER_MS = 400
// The timeline's other frames, ready for scrubbing: how long the map rests before they are
// fetched, how many at a time, and how many while a finger is on the timeline.
const FRAMES_AFTER_MS = 1200
const FRAMES_AT_ONCE = 2
const FRAMES_AT_ONCE_HELD = 3
// The radar sheet's way out (RadarPicker.css).
const PICKER_OUT_MS = 220

// How good each source of observed radar is, to tell a fallback from the one asked for.
const RADAR_RANK = { rv: 0, mrms: 1, nexrad: 2, auto: 2 }
import { fetchWithin } from '../utils/fetchTimeout'
import { releasePress, springFrom } from '../utils/tactilePress'
import { RADAR_LIST_TIMEOUT_MS, FRAMES_URL, MRMS_SRC_MAX_ZOOM, MrmsLayer, fetchMrmsFrames, NEXRAD_SRC_MAX_ZOOM, AUTO_HD_ZOOM, fetchNexradFrames, pairAutoFrames, drawnSrc, drawnTime, layerKey, HRRR_META_URL, HRRR_TILE_URL, HRRR_STEP_MIN, HRRR_MAX_MIN, HRRR_HORIZON_SEC, inHrrrDomain, MAP_MIN_ZOOM, MAP_MAX_ZOOM, RADAR_NATIVE_MAX, HOME_ZOOM, RADAR_OPACITY, RADAR_WINDOW, SCRUB_SETTLE_MS, ZOOM_SETTLE_MS, feedCache, feedKey, cachedFeed, RADAR_LEGEND, RADAR_RAMP, TICK_W, TAP_SLOP, WIDE_TRACK_MQ, clampIdx, useMediaQuery, idxAcrossTrack, WHEEL_PX_MOUSE, WHEEL_PX_TRACKPAD, isMouseWheel, RainViewerLayer, fmtTime, fmtHour, fmtRelative, WINDOW_IN_MS, WINDOW_IN_LEAD_MS, WINDOW_OUT_MS, CHROME_IN_MS, CHROME_OUT_MS, IRIS_OUT_MS, WINDOW_IN_EASE, WINDOW_OUT_EASE, FADE_FRAMES, SETTLE_MAX_MS, homeAlready, irisGeometry, growFrames, pausePageAnimations, snapshot, revealAnimates } from './radarSources'
import { fetchRadarSites } from '../utils/mapLayers'
import { IrisShell } from './RadarIrisShell'
import { nearbyRain, nearbyRainText } from '../utils/nearbyRain'

// Longer than the map's own glide back to the place.
const FOLLOW_FIRST_MS = 500

// The ring (RadarRing) is up for the first load from the start. A later one has to last this
// long before it shows, so quick ones never flash; and it shows this long after, so back-to-back loads don't flicker.
const RELOAD_SHOW_MS = 400
const RELOAD_HIDE_MS = 600

// How often the frames on screen are brought up to date, and how often that is looked at.
const FEED_REFRESH_MS = 3 * 60 * 1000
const FEED_CHECK_MS = 30 * 1000

function useSteady(on) {
  const [shown, setShown] = useState(on)
  useEffect(() => {
    if (on === shown) return
    const t = setTimeout(() => setShown(on), on ? RELOAD_SHOW_MS : RELOAD_HIDE_MS)
    return () => clearTimeout(t)
  }, [on, shown])
  return shown
}

// `site` pins the radar to one NEXRAD station (its 3-letter IEM id). `onMap`
// is handed the Leaflet map whenever it is made or remade, and null when it
// goes. `active` is false while a filled radar sits on a hidden page: it then
// pauses and leaves the keyboard alone. With `onOpenPlace`, holding a spot on the
// full-size map shows the place there and offers to open it. `onRadarPick` hands the page a radar
// taken from the out-of-range prompt; without it the radar keeps the pick itself, while it's open.
// `stormArrows` marks where strong storms are heading (the Web layout's radar only, for now).
// With `onSourceChange` (which saves the source setting) the open radar has a button to choose one.
export function WeatherRadar({
  location, timezone, source: sourceSetting = 'auto', site: siteProp = null, fill = false, sky = '',
  rainFx = true, snow = false, dry = false, metric = false, onOpen = null, onMap = null, active = true, onSource = null,
  unit = 'F', onOpenPlace = null, onRadarPick = null, onSourceChange = null,
  stormArrows = false,
}) {
  const [ownPick, setOwnPick] = useState(null)
  const [follow, setFollow] = useState(null)
  const placeKey = `${location.latitude},${location.longitude}`
  const [pickFor, setPickFor] = useState(placeKey)
  if (pickFor !== placeKey) {
    setPickFor(placeKey)
    setOwnPick(null)
    setFollow(null)
  }
  const site = siteProp ?? ownPick?.id ?? null
  // On Automatic the radar goes where the map does (followMap): `follow` is the station or the
  // world radar it has changed to, or null for the place's own.
  const automatic = sourceSetting === 'auto' && !siteProp && !ownPick
  const followed = automatic ? follow : null
  const sourcePref = ownPick?.world || followed?.world ? 'rainviewer' : sourceSetting
  // A pinned station is NEXRAD, whatever the setting says.
  const source = site ? 'nexrad' : sourcePref
  const feedSite = site ?? followed?.id ?? null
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
    cachedFeed(location.latitude, location.longitude, source, feedSite) ?? { past: [], cast: [], fut: [] })
  const [idx, setIdx]             = useState(0)
  const [drag, setDrag]           = useState(null)
  const [scrubbing, setScrubbing] = useState(false)
  const dragging = scrubbing || drag != null
  const [outFrozen, setOutFrozen] = useState(null)
  const liveCtl = useRef({ idx: 0, playing: false })
  const [playing, setPlaying]     = useState(false)
  const [expanded, setExpanded]   = useState(false)
  const [mapReady, setMapReady]   = useState(false)
  const [baseIn, setBaseIn]       = useState(false)
  // Whether the first radar frame is up since the map was made.
  const [firstIn, setFirstIn] = useState(false)
  // Whether the frame wanted now still has tiles on the way: after a pan, a zoom, a scrub to
  // a time not loaded yet or a change of radar. Counted from the tiles, since Leaflet's own
  // isLoading() can stick when the last ones are dropped before they arrive.
  const [tilesBusy, setTilesBusy] = useState(false)
  // How much of it is in, for the ring. Written straight to the ring, not kept in state: it
  // changes with every tile. Only ever forward, and short of full until the load is over.
  const ringRef = useRef(null)
  const ringShare = useRef(0)
  const setRing = useCallback((share) => {
    ringShare.current = share
    ringRef.current?.style.setProperty('--ring', share.toFixed(3))
  }, [])
  const syncTiles = useCallback(() => {
    const layer = layerCache.current.get(wantedKey.current)
    const tiles = layer && mapInst.current?.hasLayer(layer) ? tilesOnMap(layer) : []
    const loaded = tiles.filter(t => t.loaded).length
    setTilesBusy(loaded < tiles.length)
    if (loaded < tiles.length) setRing(Math.max(ringShare.current, 0.9 * loaded / tiles.length))
  }, [setRing])
  const [zooming, setZooming] = useState(false)
  const zoomMoving = useRef(false) // during a zoom, fingers down included
  const [rainMap, setRainMap]     = useState(null)
  const [hd, setHd] = useState(true)
  const [stormsShown, setStormsShown] = useState(false) // arrows in view (RadarStorms)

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
  // The feed that came back with nothing from any source, by its key.
  // Where the radar is wanted: the place, or the station the map has been moved to.
  const atLat = followed?.id ? followed.lat : lat
  const atLon = followed?.id ? followed.lon : lon
  const [emptyFeed, setEmptyFeed] = useState(null)
  const feedEmpty = emptyFeed === feedKey(lat, lon, source, feedSite)
  // What RadarRing shows: the first frame, then any tiles or another radar's list of frames.
  const feedBusy = !feedEmpty && feed.key !== feedKey(lat, lon, source, feedSite)
  const loadingMore = !firstIn || tilesBusy || feedBusy
  const reloading = useSteady(active && !windowMoving && loadingMore)
  // Each load starts the ring over, unless it's still up from the one before.
  useEffect(() => {
    if (loadingMore && !reloading) setRing(0)
  }, [loadingMore, reloading, setRing])
  // Whether new frames can go in unnoticed: not on a hidden page, nor under a finger or playback.
  const canRefresh = useRef(false)
  useEffect(() => { canRefresh.current = active && !playing && !dragging && !windowMoving && !zooming })
  useEffect(() => {
    let cancelled = false
    let timer = 0
    let shown = -1
    let loadedAt = 0
    // `had` is the rank of the radar already showing, when this is another go at a better one.
    // `refresh` takes newer frames of a radar as good as that one.
    const load = async (had = -1, tries = 0, refresh = false) => {
      loadedAt = Date.now()
      const wantMrms = inMrmsDomain(atLat, atLon)
      const wantHrrr = inHrrrDomain(atLat, atLon)
      const wantNexrad = !!site || (wantMrms && (source === 'auto' || source === 'nexrad'))

      const [rvRes, mrmsRes, hrrrRes, nexradRes] = await Promise.allSettled([
        fetchWithin(FRAMES_URL, RADAR_LIST_TIMEOUT_MS).then(r => r.json()),
        wantMrms ? fetchMrmsFrames(atLat, atLon) : Promise.resolve([]),
        wantHrrr ? fetchWithin(HRRR_META_URL, RADAR_LIST_TIMEOUT_MS).then(r => r.json()) : Promise.resolve(null),
        wantNexrad ? fetchNexradFrames(atLat, atLon, site) : Promise.resolve([]),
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
        if (Number.isFinite(init)) {
          for (let m = HRRR_STEP_MIN; m <= HRRR_MAX_MIN; m += HRRR_STEP_MIN) {
            const t = init + m * 60
            if (t <= covered + 60) continue         // already on the timeline
            if (t > nowSec + HRRR_HORIZON_SEC) break // keep the timeline short
            futFrames.push({
              key: `hrrr:${init}:${m}`,
              src: 'hrrr',
              time: t,
              url: HRRR_TILE_URL(m),
              run: init,
            })
          }
        }
      }

      if (cancelled) return
      // A feed that didn't answer leaves the radar on a lesser one: ask again shortly, and
      // switch only once something better is there.
      // Automatic without its mosaic counts as a lesser one: zoomed out, it's a single station.
      const rank = !past.length ? -1
        : newest.src === 'auto' && !newest.range ? RADAR_RANK.mrms
        : RADAR_RANK[newest.src] ?? 0
      const wanted = wantNexrad ? RADAR_RANK.nexrad : wantMrms && source !== 'rainviewer' ? RADAR_RANK.mrms : 0
      const best = Math.max(rank, had)
      if (best >= 0 && best < wanted) {
        clearTimeout(timer)
        timer = setTimeout(() => load(best, tries + 1), Math.min(30_000 * 2 ** tries, 5 * 60_000))
      }
      if (had >= 0 && (refresh ? rank < had || !canRefresh.current : rank <= had)) return
      // Nothing from any source: the card goes away rather than loading forever.
      if (past.length === 0 && rvCast.length === 0 && futFrames.length === 0) { setEmptyFeed(feedKey(lat, lon, source, feedSite)); return }
      const next = { past, cast: rvCast, fut: futFrames, key: feedKey(lat, lon, source, feedSite) }
      feedCache.set(feedKey(lat, lon, source, feedSite), { feed: next, at: Date.now() })
      shown = rank
      setFeed(next)
    }
    load()
    const check = setInterval(() => {
      if (shown < 0 || document.hidden || !canRefresh.current || Date.now() - loadedAt < FEED_REFRESH_MS) return
      load(shown, 0, true)
    }, FEED_CHECK_MS)
    return () => { cancelled = true; clearTimeout(timer); clearInterval(check) }
  }, [lat, lon, atLat, atLon, source, site, feedSite])

  // Back to the radar the card is meant to show, at once if its frames are still at hand.
  const dropOwnPick = () => {
    if (!ownPick && !follow) return
    setOwnPick(null)
    setFollow(null)
    const kept = cachedFeed(lat, lon, siteProp ? 'nexrad' : sourceSetting, siteProp)
    if (kept) setFeed(kept)
  }

  // Tells the page what the observed radar is: one NEXRAD site ({ site: 'LWX' }) or a
  // mosaic ({ mosaic: 'mrms' | 'rv' }), so it can name the station Automatic picked.
  const newestPast = feed.past[feed.past.length - 1]
  const sourceSite = newestPast?.site ?? null
  const sourceMosaic = newestPast && !newestPast.site ? newestPast.src : null
  // The phone card's line: the nearest rain on the newest scan the map draws, read off that
  // same frame so the words and the map always agree.
  const nearbyFrame = !fill && newestPast ? { ...newestPast, src: drawnSrc(newestPast, hd) } : null
  const nearbyKey = nearbyFrame ? `${nearbyFrame.key}|${nearbyFrame.src}` : null
  const [nearby, setNearby] = useState(null)
  const [nearbyRead, setNearbyRead] = useState(null) // the nearbyKey last read, found or not
  useEffect(() => {
    if (!nearbyKey) return
    let cancelled = false
    nearbyRain(lat, lon, nearbyFrame, { minDbz: snow ? 15 : 20, isCancelled: () => cancelled })
      .then((r) => { if (!cancelled) setNearby(r) })
      .catch(() => { if (!cancelled) setNearby(null) })
      .finally(() => { if (!cancelled) setNearbyRead(nearbyKey) })
    return () => { cancelled = true }
    // nearbyKey stands for the frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lon, nearbyKey, snow])
  // The desktop Home's card, a way in to the full map: `onOpen` takes a click there.
  const homeCard = !fill && !!onOpen
  const nearbyClear = !!nearby && nearby.km == null
  const nearbyText = nearbyRainText(nearby, { metric, snow, dry })

  useEffect(() => {
    onSource?.(sourceSite ? { site: sourceSite } : sourceMosaic ? { mosaic: sourceMosaic } : null)
  }, [onSource, sourceSite, sourceMosaic])

  // One timeline: observed frames, then the forecast's (US only).
  const { frames, pastCount } = useMemo(() => {
    const { past, cast, fut } = feed
    return { frames: [...past, ...cast, ...fut], pastCount: past.length }
  }, [feed])
  // The frame list as of the last render, for the radar's back handler.
  const framesRef = useRef(frames)
  useEffect(() => { framesRef.current = frames })
  // The controls' live frame and play state, for the back handler to freeze.
  useEffect(() => { liveCtl.current = { idx, playing } })

  const hasFrames = frames.length > 0

  const startIdx = Math.min(Math.max(0, pastCount - 1), Math.max(0, frames.length - 1))
  const [idxFor, setIdxFor] = useState({ frames: null, pastCount, start: 0, place: placeKey })
  if (idxFor.frames !== frames || idxFor.pastCount !== pastCount) {
    // Another radar over the same place: a time scrubbed or played to is kept.
    const was = idxFor.place === placeKey && idx !== idxFor.start ? idxFor.frames?.[idx] : null
    setIdxFor({ frames, pastCount, start: startIdx, place: placeKey })
    setIdx(was && frames.length ? frameAt(frames, was.time) : startIdx)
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
    })

    const onWheel = (e) => {
      map.options.wheelPxPerZoomLevel = isMouseWheel(e) ? WHEEL_PX_MOUSE : WHEEL_PX_TRACKPAD
    }
    const wheelEl = mapRef.current
    wheelEl.addEventListener('wheel', onWheel, { capture: true, passive: true })

    map.setView([location.latitude, location.longitude], HOME_ZOOM)
    // Starts at HOME_ZOOM, at or past AUTO_HD_ZOOM, which is what `hd`'s initial state says.
    map.on('zoomend', () => setHd(map.getZoom() >= AUTO_HD_ZOOM))

    // The tiles go unblended while the map opens and closes, as that costs frames. Once zoomed
    // their gaps are wider, so from then on they stay blended through the close too.
    map.on('zoomstart', () => map.getContainer().classList.add('radar-seams'))

    map.on('zoomstart', () => { zoomMoving.current = true })
    map.on('zoomend', () => { zoomMoving.current = false })

    let zoomSettle = 0
    map.on('zoomanim', (e) => {
      const active = cache.get(activeKey.current)
      const level = (z) => (active?._clampZoom ? active._clampZoom(Math.round(z)) : Math.round(z))
      if (!active?._wide && level(e.zoom) === (active?._tileZoom ?? level(map.getZoom()))) return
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
    // 200) and below markers and overlays: one element, apart from the
    // map under it. The see-through is the pane's, not each frame's.
    const radarPane = map.createPane('radar')
    radarPane.style.zIndex = '250'
    radarPane.style.opacity = RADAR_OPACITY
    mapInst.current = map
    setMapReady(true)
    setRainMap(map)
    return () => {
      wheelEl.removeEventListener('wheel', onWheel, { capture: true })
      map.remove()
      mapInst.current = null
      baseTileRef.current = null
      cache.clear()
      activeKey.current = null
      setMapReady(false)
      setRainMap(null)
      setFirstIn(false)
      setTilesBusy(false)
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

  // Whether the forecast reaches where the map is.
  const [forecastHere, setForecastHere] = useState(true)
  useEffect(() => {
    if (!rainMap) return
    const look = () => {
      const c = rainMap.getCenter().wrap()
      setForecastHere(inHrrrDomain(c.lat, c.lng))
    }
    look()
    rainMap.on('moveend', look)
    return () => rainMap.off('moveend', look)
  }, [rainMap])

  // Automatic, following the map: each time it stops, the radar for where it is now.
  const followMap = useEffectEvent((map, sites) => {
    const c = map.getCenter().wrap()
    // The one already changed to counts as shown, though its frames may still be on their way:
    // moving straight back has to undo it. The same going home, while the last one is drawn.
    const settled = feed.key === feedKey(lat, lon, source, feedSite)
    const shown = follow?.world ? { mosaic: 'rv' }
      : follow ? { site: follow.id }
      : !settled && inMrmsDomain(lat, lon) ? { site: nearestSite(sites, { lat, lon })?.site.id }
      : sourceSite ? { site: sourceSite }
      : sourceMosaic ? { mosaic: sourceMosaic } : null
    const closeUp = map.getZoom() >= AUTO_HD_ZOOM || !newestPast?.range
    const to = autoRadar(shown, sites, { lat: c.lat, lon: c.lng }, closeUp)
    if (!to) return
    // The radar the place has anyway is null, so its own frames are used.
    const own = to.world ? !inMrmsDomain(lat, lon)
      : inMrmsDomain(lat, lon) && nearestSite(sites, { lat, lon })?.site.id === to.id
    const next = own ? null : to
    if (next?.id === follow?.id && next?.world === follow?.world) return
    setFollow(next)
    const kept = cachedFeed(lat, lon, next?.world ? 'rainviewer' : 'auto', next?.id ?? null)
    if (kept) setFeed(kept)
  })
  const following = automatic && (expanded || fill) && active && !phase
  useEffect(() => {
    if (!following || !rainMap) return
    let gone = false
    const look = () => {
      fetchRadarSites().then((sites) => { if (!gone) followMap(rainMap, sites) }).catch(() => { /* next move */ })
    }
    // Back on Automatic with the map somewhere else, once it isn't on its way home.
    const first = setTimeout(look, FOLLOW_FIRST_MS)
    rainMap.on('moveend', look)
    return () => {
      gone = true
      clearTimeout(first)
      rainMap.off('moveend', look)
    }
  }, [following, rainMap])

  const [wasActive, setWasActive] = useState(active)
  if (active !== wasActive) {
    setWasActive(active)
    if (!active) setPlaying(false)
  }

  // Add base tile layer once map is ready
  useEffect(() => {
    const map = mapInst.current
    if (!map || !mapReady) return
    // The loading backdrop stays until the base map has drawn, or a few seconds at
    // most (no basemap is survivable: the radar still draws on the card's ground).
    const cap = setTimeout(() => setBaseIn(true), BACKDROP_MAX_MS)
    const remove = addBasemap(L, map, (base) => {
      baseTileRef.current = base
      if (!base.isLoading?.()) setBaseIn(true)
      else base.once('load', () => setBaseIn(true))
    }, { grows: document.documentElement.dataset.shell === 'mobile' })
    return () => {
      clearTimeout(cap)
      remove()
      baseTileRef.current = null
      setBaseIn(false)
    }
  }, [mapReady])

  // A frame's layer, made the first time it is asked for.
  const layerFor = useCallback((frame) => {
    const key = layerKey(frame, hd)
    let layer = layerCache.current.get(key)
    if (!layer) {
      const src = drawnSrc(frame, hd)
      const opts = {
        opacity: 0, zIndex: 200, maxZoom: MAP_MAX_ZOOM, crossOrigin: true, className: 'radar-tiles', pane: 'radar',
        updateWhenZooming: false, // zoomLevels.js picks the level during a zoom
      }
      if (src === 'mrms') {
        layer = new MrmsLayer('', {
          ...opts, timeRange: frame.range, run: Number(frame.range.split(',')[1]) / 1000,
          srcMaxZoom: MRMS_SRC_MAX_ZOOM,
        })
      } else if (src === 'nexrad') {
        layer = new HrrrLayer(frame.url, {
          ...opts, run: frame.time, srcMaxZoom: NEXRAD_SRC_MAX_ZOOM,
        })
      } else if (src === 'hrrr') {
        layer = new HrrrLayer(frame.url, { ...opts, run: frame.run })
      } else {
        layer = new RainViewerLayer(frame.url, {
          ...opts, tileSize: 512, zoomOffset: -1, maxNativeZoom: RADAR_NATIVE_MAX + 1,
        })
      }
      layer.on('loading', () => { layer._radarLoaded = false }) // more to come, after a pan
      layer.on('load', () => { layer._radarLoaded = true })
      layer.on('tileloadstart tileload tileunload load', syncTiles)
      layerCache.current.set(key, layer)
    }
    return layer
  }, [hd, syncTiles])

  useEffect(() => {
    const map = mapInst.current
    if (!map || !mapReady || frames.length === 0) return

    const getLayer = (frame, attach) => {
      const layer = layerFor(frame)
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

    // The new frame takes over once it is painted, so nothing flashes (frameSwap.js). With no
    // frame up yet, one that had to load (`waited`) eases in over the map.
    const grows = !fill && document.documentElement.dataset.shell === 'mobile'
    const show = (waited) => {
      if (wantedKey.current !== key) return // user moved on before this loaded
      const prev = activeKey.current
      const prevLayer = prev && prev !== key ? layerCache.current.get(prev) : null
      if (prevLayer && map.hasLayer(prevLayer)) {
        whenPainted(layer, () => {
          if (mapInst.current !== map || activeKey.current !== prev) return
          if (wantedKey.current !== key) { primeLayer(layer, false); return }
          // Its tiles are for where a zoom ends, and don't reach the edges before that.
          if (zoomMoving.current) { map.once('zoomend', () => show(waited)); return }
          swapLayers(layer, prevLayer)
          prevLayer.showAs(prevLayer) // out of sight now, its own frame again
          activeKey.current = key
          if (grows) reachWindow(layer)
        })
        return
      }
      layer.setOpacity(1)
      if (prev !== key && waited) fadeLayerIn(layer)
      if (!prev) setFirstIn(true)
      activeKey.current = key
      if (grows) reachWindow(layer)
    }

    const attachAndShow = () => {
      if (!map.hasLayer(layer)) layer.addTo(map)
      if (layer._radarLoaded) show(false)
      else layer.once('load', () => show(true))
      syncTiles()
    }

    // Moved along by hand, the layer on screen draws the frame at once if it is in memory
    // (scrubFrames.js). Its own layer waits for the finger to lift.
    const onScreen = layerCache.current.get(activeKey.current)
    const drawn = !playing && !!onScreen && map.hasLayer(onScreen) && onScreen.showAs(layer)
    if (dragging && drawn) {
      syncTiles()
      return
    }

    if (dragging && !layer._radarLoaded) {
      const settle = setTimeout(attachAndShow, SCRUB_SETTLE_MS)
      return () => clearTimeout(settle)
    }
    attachAndShow()
    if (dragging || narrow) return

    const upNext = getLayer(frames[nextFrame(frames, idx, forecastHere)], true)
    if (upNext !== layer) primeLayer(upNext, playing)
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
  }, [mapReady, frames, idx, playing, hd, dragging, windowMoving, zooming, forecastHere, syncTiles, fill, layerFor])

  useEffect(() => {
    if (!playing || frames.length === 0) return
    let holds = 0
    const id = setInterval(() => {
      if (document.hidden || zoomMoving.current) return
      const next = nextFrame(frames, idx, forecastHere)
      const layer = layerCache.current.get(layerKey(frames[next], hd))
      if (layer?._radarLoaded || ++holds >= 4) setIdx(next)
    }, 450)
    return () => clearInterval(id)
  }, [playing, frames, idx, hd, forecastHere])

  // At rest, the next wider view is made ready, so zooming out has rain to show at once.
  const mapResting = (expanded || fill) && active && !phase && !playing && !dragging && !zooming && !tilesBusy
  useEffect(() => {
    if (!mapResting || !firstIn) return
    const t = setTimeout(() => layerCache.current.get(activeKey.current)?.warmWider?.(), WARM_AFTER_MS)
    return () => clearTimeout(t)
  }, [mapResting, firstIn, idx, hd, frames])

  // Every frame's picture of the view is fetched ahead, nearest the one showing first, so
  // scrubbing has them all at hand. The small card waits until its timeline is touched.
  // Gently, unless a finger is waiting on them: all at once, it held up the map as it opened.
  const warming = firstIn && active && !windowMoving && !zooming && !playing && (dragging || expanded || fill)
  useEffect(() => {
    if (!warming || !rainMap) return
    let round = 0
    let timer = 0
    const start = () => {
      const mine = ++round
      clearTimeout(timer)
      timer = setTimeout(() => {
        const left = new Set(frames.keys())
        if (!forecastHere) frames.forEach((f, i) => { if (f.src === 'hrrr') left.delete(i) })
        const fetchNext = async () => {
          while (mine === round && left.size) {
            if (!dragging) await new Promise((r) => { (window.requestIdleCallback ?? setTimeout)(r, { timeout: 500 }) })
            if (mine !== round) return
            const shown = layerCache.current.get(activeKey.current)
            if (!shown) return
            const i = nearestLeft(left, liveCtl.current.idx)
            left.delete(i)
            await layerFor(frames[i]).warmAs(shown)
          }
        }
        for (let k = 0; k < (dragging ? FRAMES_AT_ONCE_HELD : FRAMES_AT_ONCE); k++) fetchNext()
      }, dragging ? 0 : FRAMES_AFTER_MS)
    }
    const stop = () => {
      round++
      clearTimeout(timer)
    }
    start()
    rainMap.on('movestart', stop)
    rainMap.on('moveend', start)
    return () => {
      stop()
      rainMap.off('movestart', stop)
      rainMap.off('moveend', start)
    }
  }, [warming, rainMap, frames, forecastHere, layerFor, dragging])

  const expand = () => {
    // Everything read from the page comes before anything that changes it, so it is laid out once.
    const animates = revealAnimates()
    pageScroll.current = window.scrollY
    scrollPinned.current = true
    const el = cardRef.current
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
    stillPress.current = releasePress(el?.querySelector('.radar-map-wrap'))
    history.pushState({ overlay: 'radar' }, '')
    if (!animates) { setExpanded(true); return }
    setRevealStyle(irisGeometry({ width: window.innerWidth, height: window.innerHeight }))
    setExpanded(true)
    setPhase('arm')
  }

  const collapse = () => history.back()
  const onLeave = useEffectEvent(dropOwnPick)

  // The radar sheet has an entry too, so Back closes it before the radar.
  const [picking, setPicking] = useState(null) // 'open', then 'closing' while it slides away
  const pickerLeaving = useRef(false)
  const openPicker = () => {
    pickerLeaving.current = false
    history.pushState({ overlay: 'radar-picker' }, '')
    setPicking('open')
  }
  const closePicker = () => {
    if (pickerLeaving.current) return
    pickerLeaving.current = true
    history.back()
  }
  const leavePicker = useEffectEvent(() => {
    if (picking !== 'open') return false
    setPicking(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? null : 'closing')
    return true
  })
  useEffect(() => {
    if (picking !== 'closing') return
    const t = setTimeout(() => setPicking(null), PICKER_OUT_MS)
    return () => clearTimeout(t)
  }, [picking])

  // Expanded, the radar has a history entry of its own: step out of it first.
  const openPicked = (place) => {
    if (!expanded) { onOpenPlace(place); return }
    window.addEventListener('popstate', () => onOpenPlace(place), { once: true })
    collapse()
  }

  useEffect(() => {
    if (!expanded) return
    if (phase === 'out') return
    const handler = () => {
      if (leavePicker()) return
      setPlaying(false)
      onLeave()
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
    const frame = requestAnimationFrame(() => {
      const box = cardRef.current?.getBoundingClientRect()
      mapInst.current?.invalidateSize()
      if (box) setRevealStyle(irisGeometry(box))
      // No wait for tiles: the card has the whole window's already (windowReach, basemap.js).
      setPhase('in')
    })
    return () => cancelAnimationFrame(frame)
  }, [phase])

  useLayoutEffect(() => {
    if (phase !== 'in' && phase !== 'out') return
    const circle = irisCircleRef.current
    const scrim  = irisScrimRef.current
    const opening = phase === 'in'
    if (!circle) {
      if (!opening) return
      const t = setTimeout(() => setPhase('chrome'), WINDOW_IN_MS + WINDOW_IN_LEAD_MS)
      return () => clearTimeout(t)
    }
    const order = (frames) => (opening ? frames : [...frames].reverse())
    const timing = opening
      ? { duration: WINDOW_IN_MS, delay: WINDOW_IN_LEAD_MS, easing: WINDOW_IN_EASE, fill: 'both' }
      : { duration: WINDOW_OUT_MS, delay: CHROME_OUT_MS, easing: WINDOW_OUT_EASE, fill: 'both' }
    const card = placeholderRef.current?.querySelector('.radar-map-wrap')
    const inner = irisInnerRef.current
    const grow = card && inner && mapRef.current
      ? growFrames({ layer: circle, card, full: mapRef.current, opening })
      : null
    const boxes = [circle, circle.querySelector('.radar-iris-clip')]
    const anims = grow
      ? [
          ...boxes.map((box, i) => box.animate(grow.clips[i], timing)),
          inner.animate(grow.slide, timing),
          circle.animate(grow.fade, { ...timing, easing: 'linear' }),
        ]
      : [circle.animate(order(FADE_FRAMES), timing)]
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
    // Opening another place unmounts the radar mid-flight, and its map is removed
    // before this runs. Leaflet throws if a removed map is told to stop.
    return () => { if (mapInst.current === map) map.stop() }
  }, [phase, location.latitude, location.longitude])

  useEffect(() => {
    if (phase !== 'chrome') return
    const t = setTimeout(() => setPhase(null), CHROME_IN_MS)
    return () => clearTimeout(t)
  }, [phase])

  useEffect(() => {
    if (phase !== 'out') return
    const t = setTimeout(() => {
      mapRef.current?.classList.remove('radar-seams')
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

  // Let go as the map starts to close, when the page shows again.
  const pageCovered = expanded && phase !== 'out'
  useLayoutEffect(() => (pageCovered ? pausePageAnimations(cardRef.current) : undefined), [pageCovered])

  const [plain, setPlain] = useState(!effectsDrawn)
  useEffect(() => {
    if (!plain || !expanded || phase) return
    const t = setTimeout(() => { effectsDrawn = true; setPlain(false) }, EFFECTS_AFTER_MS)
    return () => clearTimeout(t)
  }, [plain, expanded, phase])

  const cardReady = frames.length > 0 && !fill
  useEffect(() => {
    if (!plain || expanded || !cardReady || !revealAnimates()) return
    return warmGlass(() => { effectsDrawn = true; setPlain(false) })
  }, [plain, expanded, cardReady])

  // For the styles outside the radar that depend on it.
  useLayoutEffect(() => {
    if (!expanded) return
    const root = document.documentElement
    root.toggleAttribute('data-radar-open', true)
    return () => root.removeAttribute('data-radar-open')
  }, [expanded])
  useLayoutEffect(() => {
    if (!pageCovered) return
    const root = document.documentElement
    root.toggleAttribute('data-radar-over', true)
    return () => root.removeAttribute('data-radar-over')
  }, [pageCovered])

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
        if (picking === 'open') closePicker()
        else if (expanded && phase !== 'out' && phase !== 'shrink') collapse()
      } else if (picking === 'open') {
        return // the sheet's own keys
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
  }, [expanded, fill, active, frames.length, phase, picking])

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

  const handleLocate = () => {
    const map = mapInst.current
    if (!map) return
    dropOwnPick()
    map.setView([location.latitude, location.longitude], HOME_ZOOM, { animate: true })
  }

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
    if (fill) return <RadarLoadingFill loading={!feedEmpty} />
    return feedEmpty ? null : <RadarLoadingCard location={location} onOpen={onOpen} />
  }

  const frozenCtl    = phase === 'out' ? outFrozen : null
  const shownIdx     = frozenCtl ? frozenCtl.idx : idx
  const shownPlaying = frozenCtl ? frozenCtl.playing : playing
  const frameSrc     = frames[shownIdx] && drawnSrc(frames[shownIdx], hd)

  const showDivider = pastCount > 0 && pastCount < frames.length

  const SOURCE_NAMES = {
    mrms: 'NOAA MRMS radar',
    // Names the site, since which radar it is decides where the coverage ends.
    nexrad: `NOAA NEXRAD ${frames[shownIdx]?.site ?? ''}`.trim(),
    rv:   'RainViewer radar',
    hrrr: 'NOAA HRRR model',
  }
  const isForecast = shownIdx >= pastCount && shownIdx < frames.length
  const sourceName = isForecast && frameSrc !== 'hrrr' ? 'RainViewer nowcast' : SOURCE_NAMES[frameSrc] ?? SOURCE_NAMES.rv
  const shownTime = frames[shownIdx] && drawnTime(frames[shownIdx], hd)

  // Storm arrows: only on the newest scan, held still. Playing shows the movement itself.
  const stormTime = stormArrows && fullSize && active && !phase && !playing && !dragging && pastCount > 0 && idx === pastCount - 1
    ? shownTime : null
  const stormNote = stormsShown ? ' · Arrows show where storms are heading' : ''

  const forecastGap = !forecastHere && frames[idx]?.src === 'hrrr'

  const irisOn = !!revealStyle && (phase === 'arm' || phase === 'in' || phase === 'out')
  const irisFramed = !!revealStyle && (expanded || irisOn)
  const irisC =
    (irisFramed ? ' radar-iris--framed' : '') +
    (irisOn ? ` radar-iris--on radar-iris--${phase}` : '') +
    (phase === 'chrome' ? ' radar-iris--chrome' : '') +
    (irisFramed && plain ? ' radar-iris--plain' : '')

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
          <span className="section-label" style={{ margin: 0 }}>Radar</span>
        </div>
      )}

      <div className="radar-map-stage">
      <div className="radar-map-wrap">
        <div ref={mapRef} className="radar-map" />
        {document.documentElement.dataset.shell !== 'desktop' && <RadarBackdrop done={baseIn} />}
        {rainFx && rainMap && (
          <RadarRain map={rainMap} getLayer={getActiveLayer} snow={snow} paused={irisOn} />
        )}
        {rainMap && stormTime && (
          <RadarStorms map={rainMap} time={stormTime} onShown={setStormsShown} />
        )}
        {onOpenPlace && rainMap && fullSize && active && !phase && (
          <RadarPlacePick map={rainMap} unit={unit} onOpen={openPicked} />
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
        {!expanded && !fill && (nearbyText || !nearbyRead) && (
          <div className="radar-nearby">
            <span className="radar-nearby-text" role="status">{nearbyText || 'Checking for rain nearby'}</span>
          </div>
        )}
        {!expanded && !fill && !phase && (
          <div
            className="radar-map-tap"
            onClick={onOpen ?? expand}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); (onOpen ?? expand)() } }}
            tabIndex={0}
            role="button"
            aria-label={onOpen ? 'Open the radar page' : 'Expand radar'}
            title={onOpen ? 'Open radar' : undefined}
          />
        )}
      </div>
      </div>

      {expanded && picking && rainMap && (
        <RadarPicker
          map={rainMap}
          home={{ lat, lon }}
          source={sourceSetting}
          site={site}
          world={!!ownPick?.world}
          onSource={(id) => { setOwnPick(null); onSourceChange(id) }}
          onSite={setOwnPick}
          closing={picking === 'closing'}
          onClose={closePicker}
        />
      )}

      {/* Automatic changes by itself, so this is for a radar picked by hand. */}
      {/* Not while another radar's frames are on their way, or over the forecast, which has none. */}
      {fullSize && rainMap && active && !phase && forecastGap && (
        <ForecastGap onObserved={() => setIdx(startIdx)} />
      )}
      {fullSize && rainMap && active && !phase && !forecastGap && !automatic && (
        <RadarSwitch
          map={rainMap}
          shownSite={newestPast && feed.key === feedKey(lat, lon, source, feedSite) && drawnSrc(newestPast, hd) === 'nexrad' ? sourceSite : null}
          mosaic={newestPast && feed.key === feedKey(lat, lon, source, feedSite) ? drawnSrc(newestPast, hd) : null}
          home={sourceSetting === 'auto' || sourceSetting === 'nexrad' ? { lat, lon } : null}
          onPick={onRadarPick ?? setOwnPick}
        />
      )}

      <div className="radar-controls">
        {expanded && onSourceChange && (
          <button className="radar-locate-btn radar-source-btn" onClick={openPicker} disabled={!rainMap} aria-label="Choose a radar" aria-haspopup="dialog">
            <RadioTower size={15} />
          </button>
        )}
        {expanded && (
          <button className="radar-locate-btn" onClick={handleLocate} aria-label="Center on location">
            <Navigation size={15} />
          </button>
        )}
        {fill ? (
          <div className="radar-main-row radar-main-row--dock">
            <div className="radar-play">
              <button className={`radar-play-circle${playing ? ' is-playing' : ''}`} onClick={() => setPlaying(v => !v)} aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause (Space)' : 'Play (Space)'}>
                {playing ? <Pause size={20} /> : <Play size={20} />}
              </button>
              <RadarRing on={reloading} full={!loadingMore} ringRef={ringRef} />
            </div>
            <div className="radar-time-block">
              <div className="radar-big-time">
                {shownTime ? fmtTime(shownTime, timezone) : ''}
                {isForecast && <span className="radar-fc-tag">Forecast</span>}
              </div>
              <div className="radar-time-sub">
                <span className={`radar-rel${idx >= pastCount ? ' radar-rel--future' : ''}`}>
                  {shownTime ? fmtRelative(shownTime, nowSec) : ''}
                </span>
                <span className="radar-time-src">{isForecast ? sourceName : `Observed · ${sourceName}${stormNote}`}</span>
              </div>
            </div>
            <div className="radar-legend radar-legend--dock" aria-label="Precipitation intensity, light to heavy">
              <span className="radar-legend-lbl">Light</span>
              <div className="radar-legend-ramp" style={{ background: RADAR_RAMP }} />
              <span className="radar-legend-lbl">Heavy</span>
            </div>
          </div>
        ) : (
          <div className="radar-main-row">
            <div className="radar-time-stack">
              <div className="radar-big-time">{shownTime ? fmtTime(shownTime, timezone) : ''}</div>
              <span className={`radar-time-kind${isForecast ? ' radar-time-kind--forecast' : ''}`}>
                {isForecast ? 'Forecast' : 'Observed'}
              </span>
            </div>
            {homeCard && (
              // With no rain about, only while other frames are looked through: they may have some.
              <div className={`radar-legend radar-legend--home${nearbyClear && !shownPlaying && shownIdx === startIdx ? ' is-off' : ''}`} aria-hidden="true">
                <span className="radar-legend-lbl">Light</span>
                <div className="radar-legend-ramp" style={{ background: RADAR_RAMP }} />
                <span className="radar-legend-lbl">Heavy</span>
              </div>
            )}
            <div className="radar-row-actions">
              <div className="radar-play">
                <button className={`radar-play-circle${shownPlaying ? ' is-playing' : ''}`} onClick={() => setPlaying(v => !v)} aria-label={shownPlaying ? 'Pause' : 'Play'}>
                  {shownPlaying ? <Pause size={22} /> : <Play size={22} />}
                </button>
                <RadarRing on={reloading} full={!loadingMore} ringRef={ringRef} />
              </div>
            </div>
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
                      {fmtHour(frame.time, timezone)}
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        {/* Fill carries both of these in the dock's top row instead. */}
        {!fill && !homeCard && (
          <>
            <div className="radar-legend">
              <span className="radar-legend-lbl">Light</span>
              <div className="radar-legend-blocks">
                {RADAR_LEGEND.map((color, i) => (
                  <div key={i} className="radar-legend-block" style={{ background: color }} />
                ))}
              </div>
              <span className="radar-legend-lbl">Heavy</span>
            </div>

            <p className="radar-source">{sourceName}</p>
          </>
        )}
      </div>
    </div>
    </IrisShell>
    </>
  )
}
