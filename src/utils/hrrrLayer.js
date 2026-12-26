import L from 'leaflet'
import { waitForTileHost, noteTileFailure, noteTileSuccess, tileWait } from './tileTrip'
import { windowReach } from './windowReach'
import { scrubFrames } from './scrubFrames'
import { storedTile, storeTile } from './tileStore'
import { fade, tilesInView, zoomLevels } from './zoomLevels'
import { T, decodePixels, gaussian, renderField, sourcesWithFallback } from './hrrrCore'
import { LUT } from './radarColors'
import { inLiveMrms, precipTypeUrl } from './mrms'

const SRC_MAX_ZOOM = 7

// Softening, in km: every radar gets the same, so they all have RainViewer's rounded edges.
const BLUR_KM = 2
const MIN_BLUR_PX = 0.6

const COARSE_BELOW = 7

// The type maps (rain, snow, hail) are about 2 km a pixel here, as fine as they get.
const KIND_MAX_ZOOM = 6
// How far out to look for what is falling, where the forecast doesn't say.
const KIND_MIN_ZOOM = 2

let scratchCtx = null
function scratch() {
  if (!scratchCtx) {
    const c = document.createElement('canvas')
    c.width = c.height = T
    scratchCtx = c.getContext('2d', { willReadFrequently: true })
    scratchCtx.imageSmoothingEnabled = false
  }
  return scratchCtx
}

function decode(img) {
  const ctx = scratch()
  ctx.clearRect(0, 0, T, T)
  ctx.drawImage(img, 0, 0, T, T)
  return decodePixels(ctx.getImageData(0, 0, T, T).data)
}

const SRC_CACHE_MAX = 192
const srcCache = new Map()
function sourceTile(key, url) {
  let p = srcCache.get(key)
  if (p) {
    srcCache.delete(key)
    srcCache.set(key, p)
    return p
  }
  // Held back while the server is standing down (see tileTrip).
  p = waitForTileHost(url).then(() => new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      noteTileSuccess(url)
      try { resolve(decode(img)) } catch (err) { reject(err) }
    }
    img.onerror = () => {
      noteTileFailure(url)
      reject(new Error('Radar source tile failed to load'))
    }
    img.src = url
  }))
  // A failure isn't remembered: the next screen tile to want it tries again.
  p.catch(() => { if (srcCache.get(key) === p) srcCache.delete(key) })
  srcCache.set(key, p)
  if (srcCache.size > SRC_CACHE_MAX) srcCache.delete(srcCache.keys().next().value)
  return p
}

const SLICE_MS = 6
const jobs = []
let pumping = false
let channel = null
let focus = null

export function focusHrrrLayer(layer) {
  focus = layer
  postFocus()
}

function pump() {
  const end = performance.now() + SLICE_MS
  do {
    let i = focus ? jobs.findIndex((j) => j.layer === focus) : -1
    if (i < 0) i = 0
    jobs.splice(i, 1)[0].run()
  } while (jobs.length && performance.now() < end)
  if (jobs.length) channel.port2.postMessage(null)
  else pumping = false
}

/** Runs `work` among the other tiles' on the page, a few milliseconds a turn. */
export function inSlice(layer, work) {
  return new Promise((resolve, reject) => {
    jobs.push({ layer, run: () => { try { resolve(work()) } catch (err) { reject(err) } } })
    if (pumping) return
    if (!channel) {
      channel = new MessageChannel()
      channel.port1.onmessage = pump
    }
    pumping = true
    channel.port2.postMessage(null)
  })
}

let worker = null
let workerDead = false
let nextJob = 1
const awaiting = new Map()

function getWorker() {
  if (worker || workerDead) return worker
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    workerDead = true
    return null
  }
  try {
    worker = new Worker(new URL('./hrrrWorker.js', import.meta.url), { type: 'module' })
  } catch {
    workerDead = true
    return null
  }
  worker.onmessage = ({ data: msg }) => {
    const job = awaiting.get(msg.id)
    if (!job) return
    awaiting.delete(msg.id)
    if (msg.error) job.reject(new Error(msg.error))
    else job.resolve(msg)
  }
  worker.onerror = () => {
    worker?.terminate()
    worker = null
    workerDead = true
    awaiting.forEach((job) => job.reject(new Error('Radar tile worker failed')))
    awaiting.clear()
  }
  postFocus()
  return worker
}

// The layer on screen, told to the worker so its tiles go first there too.
function postFocus() {
  worker?.postMessage({ type: 'focus', layer: focus instanceof HrrrLayer ? L.stamp(focus) : null })
}

function inWorker(w, msg) {
  return new Promise((resolve, reject) => {
    awaiting.set(msg.id, { resolve, reject })
    w.postMessage(msg)
  })
}

function cancelJob(id) {
  const job = awaiting.get(id)
  if (!job) return
  awaiting.delete(id)
  worker?.postMessage({ type: 'cancel', id })
  job.resolve({ cancelled: true })
}

export const RETRY_MS = [2000, 6000, 15000]
// Past RETRY_MS, a radar tile still missing data tries again this often (see
// HrrrLayer._retry), about five minutes in all.
const TILE_RETRY_TAIL_MS = 30000
const TILE_RETRY_MAX = 12

// Room for every frame on the timeline, for scrubbing (scrubFrames.js).
const HELD_BYTES = 128 * 1024 * 1024
const HELD_MAX = 4000 // entries, so clear tiles (null, no bytes) are bounded too
const held = new Map()
let heldBytes = 0
const recBytes = (rec) => (rec ? rec.data.byteLength : 0)

function heldGet(key) {
  const rec = held.get(key)
  if (rec !== undefined) {
    held.delete(key)
    held.set(key, rec)
  }
  return rec
}
function heldSet(key, rec) {
  const prev = held.get(key)
  if (prev !== undefined) {
    heldBytes -= recBytes(prev)
    held.delete(key)
  }
  held.set(key, rec)
  heldBytes += recBytes(rec)
  while (held.size > 1 && (heldBytes > HELD_BYTES || held.size > HELD_MAX)) {
    const oldest = held.keys().next().value
    heldBytes -= recBytes(held.get(oldest))
    held.delete(oldest)
  }
}

/** Puts a drawn tile on its canvas. */
export function paint(tile, rec) {
  tile._paints = (tile._paints ?? 0) + 1 // tells RadarRain there is something new to read
  // An empty tile costs the screen as much to lay over the map as a full one.
  tile.style.visibility = rec ? '' : 'hidden'
  // Kept in ordinary memory: RadarRain reads the tiles in view, and each read from the graphics
  // chip made it stop and copy.
  const ctx = tile.getContext('2d', { willReadFrequently: true })
  ctx.clearRect(0, 0, tile.width, tile.height)
  if (!rec) return
  const img = ctx.createImageData(tile.width, rec.rows)
  const out = new Uint32Array(img.data.buffer)
  const data = rec.data
  for (let i = 0; i < data.length; i++) out[i] = LUT[data[i]]
  ctx.putImageData(img, 0, rec.y0)
}

// Leaflet fades a layer's newest tiles in whenever its opacity is set, even on a map with fading
// off. Playback hides one frame as it shows the next, so that fade was a blink of bare map.
export function setLayerOpacity() {
  if (!this._map) return
  if (this._map._fadeAnimated) L.GridLayer.prototype._updateOpacity.call(this)
  else L.DomUtil.setOpacity(this._container, this.options.opacity)
}

// Eases a whole radar layer in, its real opacity already set.
export const fadeLayerIn = (layer) => fade(layer?.getContainer?.(), 0, 1)

export const HrrrLayer = L.GridLayer.extend({
  ...zoomLevels(L.GridLayer),
  ...windowReach,
  ...scrubFrames,
  _kind: 'field',
  _paint: paint,

  _updateOpacity: setLayerOpacity,

  options: { run: '', srcMaxZoom: SRC_MAX_ZOOM, blurKm: BLUR_KM, coarseBelow: COARSE_BELOW },

  initialize(url, options) {
    this._url = url
    L.GridLayer.prototype.initialize.call(this, options)
    this.on('tileunload', ({ tile }) => { if (tile._hrrrJob) cancelJob(tile._hrrrJob) })
  },

  _sourceUrl(z, x, y) {
    return L.Util.template(this._url, { z, x, y })
  },

  // Where to see what is falling over a tile: { url, forecast }, or null if nothing says.
  _kindUrl(z, x, y) {
    if (this.options.kindTime) {
      const url = precipTypeUrl(z, x, y, this.options.kindTime)
      return url && { url, forecast: false }
    }
    return this._url.includes('REFD') ? { url: L.Util.template(this._url.replace('REFD', 'REFP'), { z, x, y }), forecast: true } : null
  },

  _tellsSnow() {
    const c = this._map?.wrapLatLng(this._map.getCenter())
    if (!this.options.kindTime) return true
    return !!c && inLiveMrms(c.lat, c.lng)
  },

  // That, and the square of it the tile covers.
  _kindFor({ x, y, z }, from = Math.min(z, KIND_MAX_ZOOM)) {
    const n = 2 ** z
    const up = 2 ** (z - from)
    const wx = ((x % n) + n) % n
    const kx = Math.floor(wx / up), ky = Math.floor(y / up)
    const kind = this._kindUrl(from, kx, ky)
    if (!kind) return null
    // The forecast's comes as coarse as its strengths do (_draw): a quarter of the tiles to fetch.
    if (kind.forecast && from === z && z < this.options.coarseBelow && z > KIND_MIN_ZOOM) return this._kindFor({ x, y, z }, z - 1)
    const wider = kind.forecast && from > KIND_MIN_ZOOM ? this._kindFor({ x, y, z }, from - 1) : null
    return { ...kind, x: ((wx - kx * up) * T) / up, y: ((y - ky * up) * T) / up, span: T / up, wider }
  },

  // The coarser source tile covering source tile (x, y) at zoom z, and which
  // quarter of it that is: the stand-in if (x, y) fails to load.
  _parentSource(z, x, y) {
    if (z < 1) return undefined
    const url = this._sourceUrl(z - 1, x >> 1, y >> 1)
    return { key: `${this.options.run}|${url}`, url, qx: x & 1, qy: y & 1 }
  },

  createTile(coords, done) {
    const tile = L.DomUtil.create('canvas', 'leaflet-tile')
    const size = this.getTileSize()
    tile.width = size.x
    tile.height = size.y
    const key = this._tileKey(coords, tile.width)
    const rec = heldGet(key)
    if (rec !== undefined) {
      this._put(tile, coords, rec)
      // Leaflet only counts done() once createTile has returned.
      Promise.resolve().then(() => done(null, tile))
      return tile
    }
    this._load(tile, coords, key).then(
      () => done(null, tile),
      (err) => { done(err, tile); this._retry(tile, coords, key, 0) },
    )
    return tile
  },

  // A tile drawn with source tiles missing shows the coarser tile above each
  // one in its place (sourcesWithFallback), or a hole where that failed too
  // (and its neighbours' blur fades into the hole), so it keeps trying for the
  // full detail while it is on the map: the
  // RETRY_MS steps, then every TILE_RETRY_TAIL_MS, up to TILE_RETRY_MAX tries.
  // A retry only repaints the tile with a full drawing (see keep in _draw), so
  // trying again can close a hole but never widen one.
  _retry(tile, coords, key, attempt) {
    if (attempt >= TILE_RETRY_MAX) return
    setTimeout(() => {
      if (!tile.isConnected || !this._map) return
      this._draw(tile, coords, key, attempt + 1).catch(() => this._retry(tile, coords, key, attempt + 1))
    }, RETRY_MS[attempt] ?? TILE_RETRY_TAIL_MS)
  },

  // Draws the tiles of the next two wider levels into memory, for zooming out: what _widen in
  // zoomLevels.js asks for, twice the map across and then twice that.
  warmWider() {
    if (!this._map || this._wide || !(this._tileZoom > 2)) return
    this._warmLevel(this._tileZoom - 1, 2)
    if (this._tileZoom > 3) this._warmLevel(this._tileZoom - 2, 4)
  },

  _warmLevel(z, times) {
    const n = 2 ** z
    for (const { x, y } of tilesInView(this, z, times)) this._warmTile({ x: ((x % n) + n) % n, y, z })
  },

  _picture(coords) {
    return heldGet(this._tileKey(coords, this.getTileSize().x))
  },

  // Draws a tile into memory only. Works for a layer that isn't on the map too.
  _warmTile(coords) {
    const { x: width, y: height } = this.getTileSize()
    const key = this._tileKey(coords, width)
    if (held.has(key)) return undefined
    this._warming ??= new Map()
    let loading = this._warming.get(key)
    if (!loading) {
      // Stands in for a tile: drawn, but on no canvas.
      const tile = { ahead: true, isConnected: true, width, height }
      loading = this._load(tile, coords, key).catch(() => { /* drawn when it's wanted */ })
        .finally(() => this._warming.delete(key))
      this._warming.set(key, loading)
    }
    return loading
  },

  // Everything a tile's ramp indices depend on (see "Finished tiles, kept").
  _tileKey({ x, y, z }, width) {
    return `typed2|${this.options.run}|${this._url}|${z}/${x}/${y}|${width}|${this.options.blurKm}`
  },

  async _load(tile, coords, key) {
    // The worker looks in the store itself.
    const rec = getWorker() ? undefined : await storedTile(key)
    if (rec !== undefined) {
      heldSet(key, rec)
      if (tile.isConnected && !tile.ahead) this._put(tile, coords, rec)
      return
    }
    await this._draw(tile, coords, key)
  },

  async _draw(tile, coords, key, attempt = 0) {
    const { x, y, z } = coords
    const sz = Math.max(0, Math.min(z < this.options.coarseBelow ? z - 1 : z, this.options.srcMaxZoom))
    const n = 2 ** sz
    const span = T / 2 ** (z - sz) // this screen tile's width
    const gx = x * span
    const gy = y * span

    // The blur is set in km, so it needs the size of a source pixel here.
    const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (gy + span / 2)) / (T * n))))
    const pxKm = (40075.017 * Math.cos(lat)) / (T * n)
    const kernel = gaussian(Math.max(MIN_BLUR_PX, this.options.blurKm / pxKm))

    const m = (kernel.length - 1) / 2 + 2
    const bx = Math.floor(gx) - m
    const by = Math.floor(gy) - m
    const bw = Math.ceil(span) + 2 * m
    const bh = bw

    const w = getWorker()
    const run = this.options.run
    const keep = (rec, complete) => {
      // A partial drawing only goes on a tile that has nothing yet. Over one
      // that does, it could hold less than the tile already shows (a source
      // that loaded last time can fail this time, while the server is standing
      // down), and painting it would wipe radar off the map: the hole would
      // grow with every retry instead of closing. Only a full drawing replaces.
      if (!tile.ahead && (complete || !tile._hrrrPainted)) {
        this._put(tile, coords, rec)
        tile._hrrrPainted = true
      }
      if (!complete && tile.ahead) return
      if (!complete) { this._retry(tile, coords, key, attempt); return }
      heldSet(key, rec)
      // Only with a real run time, which is what clears it out later.
      if (!w && Number.isFinite(run)) storeTile(key, run, rec)
    }

    if (w) {
      const id = nextJob++
      tile._hrrrJob = id
      const sources = []
      for (let ty = Math.floor(by / T); ty <= Math.floor((by + bh - 1) / T); ty++) {
        for (let tx = Math.floor(bx / T); tx <= Math.floor((bx + bw - 1) / T); tx++) {
          if (ty < 0 || ty >= n) { sources.push({ tx, ty }); continue }
          const wx = ((tx % n) + n) % n
          const url = this._sourceUrl(sz, wx, ty)
          sources.push({ tx, ty, key: `${run}|${url}`, url, parent: this._parentSource(sz, wx, ty) })
        }
      }
      try {
        const msg = await inWorker(w, {
          type: 'render', id, layer: L.stamp(this), key, run,
          geom: { gx, gy, span, bx, by, bw, bh, kernel }, want: sources, kind: this._kindFor(coords),
          W: tile.width, H: tile.height,
        })
        if (msg.cancelled || !tile.isConnected) return
        keep(msg.rec, msg.complete)
        // Shown as rain for want of its type: asked for again.
        if (msg.untyped && msg.complete && !tile.ahead) this._retry(tile, coords, key, attempt)
        return
      } finally {
        tile._hrrrJob = 0
      }
    }

    const want = []
    for (let ty = Math.floor(by / T); ty <= Math.floor((by + bh - 1) / T); ty++) {
      for (let tx = Math.floor(bx / T); tx <= Math.floor((bx + bw - 1) / T); tx++) {
        if (ty < 0 || ty >= n) {
          want.push({ tx, ty, p: Promise.resolve(null) })
          continue
        }
        const wx = ((tx % n) + n) % n
        const url = this._sourceUrl(sz, wx, ty)
        want.push({ tx, ty, p: sourceTile(`${this.options.run}|${url}`, url), parent: this._parentSource(sz, wx, ty) })
      }
    }
    const got = await Promise.allSettled(want.map((w) => w.p))
    const complete = got.every((g) => g.status === 'fulfilled')
    const data = complete ? got.map((g) => g.value)
      : await sourcesWithFallback(want, got, sourceTile, (url) => tileWait(url) === 0)
    if (!data) throw new Error('Radar source tiles unavailable')

    const geom = { gx, gy, span, bx, by, bw, bh, kernel, want, data }
    return inSlice(this, () => {
      if (!tile.isConnected) return
      keep(this._render(geom, tile.width, tile.height), complete)
    })
  },

  _render({ want, data, ...geom }, W, H) {
    const sources = want.map((w, i) => ({ tx: w.tx, ty: w.ty, data: data[i] }))
    return renderField(geom, sources, W, H)
  },
})
