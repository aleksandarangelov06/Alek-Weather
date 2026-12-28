import { useEffect, useRef } from 'react'
import { assertOpenMeteoQuota, noteOpenMeteo429 } from '../utils/openMeteoQuota'
import { SNOW_CODES } from '../utils/weatherCodes'
import { createRain, classifyMask, MASK_PX, PHASE_COLS, PHASE_ROWS } from '../utils/radarRainCore'

const PHASE_URL = 'https://api.open-meteo.com/v1/forecast'
const PHASE_PAD = 0.5              // fetch this much beyond each edge of the view, so a pan rarely leaves it
const PHASE_MAX_AGE = 30 * 60 * 1000
const PHASE_RETRY_MS = 2 * 60 * 1000 // after a failed fetch, wait this long before the next
const FREEZING_RAIN_CODES = new Set([56, 57, 66, 67])

function snowScore(tempF, code) {
  if (SNOW_CODES.has(code)) return -6
  if (FREEZING_RAIN_CODES.has(code)) return 2
  if (!Number.isFinite(tempF)) return null
  return tempF - 32
}

const wrapLng = (lng) => ((((lng + 180) % 360) + 360) % 360) - 180

let lastField = null

function fieldFits(field, b) {
  if (!field || Date.now() - field.at > PHASE_MAX_AGE) return false
  if (b.getSouth() < field.s || b.getNorth() > field.n || b.getWest() < field.w || b.getEast() > field.e) return false
  return (b.getNorth() - b.getSouth()) > (field.n - field.s) / 4
}

async function fetchPhaseField(b) {
  const latPad = (b.getNorth() - b.getSouth()) * PHASE_PAD
  const lngPad = (b.getEast() - b.getWest()) * PHASE_PAD
  const s = Math.max(-85, b.getSouth() - latPad)
  const n = Math.min(85, b.getNorth() + latPad)
  const w = b.getWest() - lngPad
  const e = b.getEast() + lngPad
  const lats = [], lngs = []
  for (let r = 0; r < PHASE_ROWS; r++) {
    for (let c = 0; c < PHASE_COLS; c++) {
      lats.push((s + ((n - s) * r) / (PHASE_ROWS - 1)).toFixed(3))
      lngs.push(wrapLng(w + ((e - w) * c) / (PHASE_COLS - 1)).toFixed(3))
    }
  }
  const q = `latitude=${lats.join(',')}&longitude=${lngs.join(',')}` +
    '&current=temperature_2m,weather_code&temperature_unit=fahrenheit'
  assertOpenMeteoQuota()
  const res = await fetch(`${PHASE_URL}?${q}`)
  if (res.status === 429) await noteOpenMeteo429(res)
  if (!res.ok) throw new Error(`phase grid: ${res.status}`)
  const data = await res.json()
  const list = Array.isArray(data) ? data : [data]
  if (list.length !== lats.length) throw new Error('phase grid: short response')
  const val = new Float32Array(list.length)
  const temp = new Float32Array(list.length)
  for (let i = 0; i < list.length; i++) {
    const cur = list[i]?.current
    val[i] = snowScore(cur?.temperature_2m, cur?.weather_code) ?? NaN
    temp[i] = Number.isFinite(cur?.temperature_2m) ? cur.temperature_2m : NaN
  }
  return { s, n, w, e, val, temp, at: Date.now() }
}

const MASK_MS = 80 // looks for a change this often, so the drops keep up with the radar playing
// The drops go while the map moves, and come back this long after: drawing them, and reading the
// map for where they fall, held up the drag.
const MOVE_REST_MS = 160
const DROPS_FADE = 'opacity 0.18s ease'

const canOffload = () =>
  typeof Worker !== 'undefined' &&
  typeof OffscreenCanvas !== 'undefined' &&
  typeof createImageBitmap === 'function' &&
  typeof HTMLCanvasElement !== 'undefined' &&
  'transferControlToOffscreen' in HTMLCanvasElement.prototype

let resizeOk = true
async function tileCopy(el, w, h) {
  if (resizeOk) {
    try {
      return await createImageBitmap(el, {
        resizeWidth: Math.max(1, Math.round(w)),
        resizeHeight: Math.max(1, Math.round(h)),
        resizeQuality: 'pixelated',
      })
    } catch {
      resizeOk = false
    }
  }
  return createImageBitmap(el)
}

function claimWorker(canvas) {
  let rec = canvas.__rainWorker
  if (rec) {
    clearTimeout(rec.closing)
    return rec
  }
  if (!canOffload()) return null
  let worker
  try {
    worker = new Worker(new URL('../utils/radarRainWorker.js', import.meta.url), { type: 'module' })
    const off = canvas.transferControlToOffscreen()
    worker.postMessage({ type: 'init', canvas: off }, [off])
  } catch {
    worker?.terminate()
    return null
  }
  rec = { worker, closing: 0 }
  canvas.__rainWorker = rec
  return rec
}
function releaseWorker(canvas) {
  const rec = canvas.__rainWorker
  if (!rec) return
  rec.worker.postMessage({ type: 'run', on: false })
  rec.closing = setTimeout(() => {
    rec.worker.terminate()
    if (canvas.__rainWorker === rec) canvas.__rainWorker = null
  }, 0)
}

export function RadarRain({ map, getLayer, snow = false, paused = false }) {
  const ref = useRef(null)
  const fallback = useRef(snow)
  const pausedRef = useRef(paused)
  const syncRef = useRef(null)
  const fallbackOut = useRef(null)
  useEffect(() => {
    fallback.current = snow
    fallbackOut.current?.(snow)
  })
  useEffect(() => {
    pausedRef.current = paused
    syncRef.current?.()
  }, [paused])

  useEffect(() => {
    const canvas = ref.current
    if (!canvas || !map) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let W = 0, H = 0, mw = 0, mh = 0
    let tainted = false
    let timer, fieldTimer, refreshTimer
    let field = null, fetching = false, alive = true
    let hasEcho = false, failedAt = 0
    let running = false
    let moving = false, restTimer = 0
    canvas.style.transition = DROPS_FADE

    const panOrigin = () => {
      const p = map.containerPointToLayerPoint([0, 0])
      return { x: p.x, y: p.y }
    }

    const ensureField = async () => {
      if (!hasEcho) return
      const b = map.getBounds()
      if (fieldFits(field, b)) return
      if (fieldFits(lastField, b)) { field = lastField; return }
      if (fetching || Date.now() - failedAt < PHASE_RETRY_MS) return
      fetching = true
      try {
        const next = await fetchPhaseField(b)
        if (!alive) return
        field = lastField = next
      } catch {
        failedAt = Date.now()
      } finally {
        fetching = false
      }
    }
    const onMoveEnd = () => {
      clearTimeout(fieldTimer)
      fieldTimer = setTimeout(ensureField, 500)
    }
    const onEcho = (echo) => {
      hasEcho = echo
      if (echo && !field) ensureField()
    }

    // ── The two places the drawing can run ──
    const rec = claimWorker(canvas)
    let backend
    if (rec) {
      const { worker } = rec
      let copying = false
      worker.onmessage = ({ data: msg }) => {
        if (!alive) return
        if (msg.type === 'echo') onEcho(msg.echo)
        else if (msg.type === 'tainted') { tainted = true; hasEcho = false }
      }
      const view = () => !moving && worker.postMessage({ type: 'view', origin: panOrigin(), zoom: map.getZoom() })
      map.on('move zoomend viewreset', view)
      view()
      backend = {
        resize: (w, h, dpr) => worker.postMessage({ type: 'resize', w, h, dpr }),
        fallback: (fb) => worker.postMessage({ type: 'fallback', fb }),
        run: (on) => { if (on) view(); worker.postMessage({ type: 'run', on }) },
        busy: () => copying,
        mask: (parts, place, fb, origin, typed) => {
          copying = true
          const copies = parts.map((p) =>
            tileCopy(p.el, p.w, p.h).then((bmp) => ({ x: p.x, y: p.y, w: p.w, h: p.h, bmp }), () => null))
          Promise.all(copies)
            .then((got) => {
              const ok = got.filter(Boolean)
              if (!alive) { ok.forEach((c) => c.bmp.close()); return }
              worker.postMessage(
                { type: 'tiles', parts: ok, mw, mh, origin, place, fb, typed },
                ok.map((c) => c.bmp),
              )
            })
            .finally(() => { copying = false })
        },
        dispose: () => {
          map.off('move zoomend viewreset', view)
          worker.onmessage = null
          releaseWorker(canvas)
        },
      }
    } else {
      const ctx = canvas.getContext('2d')
      const rain = createRain(ctx)
      const mctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
      let raf = 0
      const draw = (now) => {
        raf = requestAnimationFrame(draw)
        rain.frame(now, panOrigin(), map.getZoom())
      }
      backend = {
        resize: (w, h, dpr) => rain.resize(w, h, dpr),
        fallback: (fb) => rain.setFallback(fb),
        run: (on) => {
          if (on && !raf) { rain.reset(); raf = requestAnimationFrame(draw) }
          else if (!on && raf) { cancelAnimationFrame(raf); raf = 0 }
        },
        mask: (parts, place, fb, origin, typed) => {
          const c = mctx.canvas
          if (c.width !== mw || c.height !== mh) { c.width = mw; c.height = mh }
          mctx.clearRect(0, 0, mw, mh)
          mctx.imageSmoothingEnabled = false
          for (const p of parts) mctx.drawImage(p.el, p.x, p.y, p.w, p.h)
          let px
          try {
            px = mctx.getImageData(0, 0, mw, mh).data
          } catch {
            tainted = true // cross-origin tiles without CORS: nothing we can read
            rain.clearMask()
            return
          }
          const m = classifyMask(px, mw, mh, place, fb, typed)
          rain.setMask({ mask: m.mask, kind: m.kind, wet: m.wet, mw, mh }, origin)
          onEcho(m.echo)
        },
        dispose: () => { cancelAnimationFrame(raf); raf = 0 },
      }
    }
    fallbackOut.current = (fb) => backend.fallback(fb)
    backend.fallback(fallback.current)

    const resize = () => {
      // Its laid-out size, not its size on screen: a page grows into place as it opens, and the
      // smaller size it had on the way was kept, which stretched the drops off their echoes.
      W = Math.max(1, canvas.clientWidth)
      H = Math.max(1, canvas.clientHeight)
      mw = Math.ceil(W / MASK_PX)
      mh = Math.ceil(H / MASK_PX)
      backend.resize(W, H, Math.min(2, window.devicePixelRatio || 1))
    }

    // Everything the mask is made from, so it isn't made again while nothing has changed.
    let made = null
    const changed = (layer, tiles) => {
      const at = panOrigin()
      const now = [layer?._leaflet_id, layer?._upZoom, layer?.options.opacity, at.x, at.y, map.getZoom(), W, H, field?.at, fallback.current]
      for (const key in tiles) now.push(key, tiles[key].el._paints ?? 0)
      const said = now.join()
      if (said === made) return false
      made = said
      return true
    }

    const buildMask = () => {
      if (tainted) return
      const layer = getLayer()
      const tiles = layer?._tiles
      if (backend.busy?.() || !changed(layer, tiles)) return
      const parts = []
      const typed = !!layer?._tellsSnow?.()
      if (tiles && layer.options.opacity > 0) {
        const base = canvas.getBoundingClientRect()
        // Screen px to the map's own, for a page still growing into place (see resize).
        const px = MASK_PX * (base.width / W || 1), py = MASK_PX * (base.height / H || 1)
        for (const key in tiles) {
          const { el, coords } = tiles[key]
          // Another zoom's, on the map but out of sight (zoomLevels.js).
          if (layer._upZoom !== undefined && coords.z !== layer._upZoom) continue
          if (!(el instanceof HTMLCanvasElement) && (!el?.complete || !el.naturalWidth)) continue
          if (el.style.visibility === 'hidden') continue // nothing on it (paint)
          const r = el.getBoundingClientRect()
          if (r.right < base.left || r.left > base.right || r.bottom < base.top || r.top > base.bottom) continue
          parts.push({
            el,
            x: (r.left - base.left) / px, y: (r.top - base.top) / py,
            w: r.width / px, h: r.height / py,
          })
        }
      }
      let place = null
      if (field) {
        const lngs = new Float64Array(mw), lats = new Float64Array(mh)
        for (let x = 0; x < mw; x++) lngs[x] = map.containerPointToLatLng([(x + 0.5) * MASK_PX, 0]).lng
        for (let y = 0; y < mh; y++) lats[y] = map.containerPointToLatLng([0, (y + 0.5) * MASK_PX]).lat
        place = { field, lats, lngs }
      }
      backend.mask(parts, place, fallback.current, panOrigin(), typed)
    }

    let onScreen = true
    const active = () => alive && onScreen && !document.hidden && !pausedRef.current && !moving
    const sync = () => {
      const on = active()
      if (on === running) return
      running = on
      backend.run(on)
      made = null
      if (on) buildMask()
    }
    syncRef.current = sync
    const io = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting
      sync()
    })
    io.observe(canvas)
    const onMove = () => {
      clearTimeout(restTimer)
      if (moving) return
      moving = true
      canvas.style.opacity = '0'
      sync()
    }
    const onRest = () => {
      if (!moving) return
      clearTimeout(restTimer)
      restTimer = setTimeout(() => {
        moving = false
        canvas.style.opacity = ''
        sync()
      }, MOVE_REST_MS)
    }
    map.on('movestart zoomstart', onMove)
    map.on('moveend', onRest)
    document.addEventListener('visibilitychange', sync)

    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    map.on('moveend', onMoveEnd)
    ensureField()
    refreshTimer = setInterval(() => { if (active()) ensureField() }, PHASE_MAX_AGE)
    timer = setInterval(() => { if (active()) buildMask() }, MASK_MS)
    sync()
    return () => {
      alive = false
      syncRef.current = null
      fallbackOut.current = null
      backend.run(false)
      backend.dispose()
      clearInterval(timer)
      clearInterval(refreshTimer)
      clearTimeout(fieldTimer)
      clearTimeout(restTimer)
      map.off('movestart zoomstart', onMove)
      map.off('moveend', onRest)
      canvas.style.opacity = ''
      map.off('moveend', onMoveEnd)
      ro.disconnect()
      io.disconnect()
      document.removeEventListener('visibilitychange', sync)
    }
  }, [map, getLayer])

  return <canvas ref={ref} className="radar-rain" aria-hidden="true" />
}
