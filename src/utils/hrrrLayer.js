import L from 'leaflet'
import { waitForTileHost, noteTileFailure, noteTileSuccess, tileWait } from './tileTrip'
import { T, MIN_DBZ, RV_MIN, RV_RAMP, idxToDbz, decodePixels, gaussian, renderField, sourcesWithFallback } from './hrrrCore'

export { colorDbz } from './hrrrCore'

const SRC_MAX_ZOOM = 7

// Softening, in km: every radar gets the same, so they all have RainViewer's rounded edges.
const BLUR_KM = 2
const MIN_BLUR_PX = 0.6

const COARSE_BELOW = 7

const byte = (s, at) => parseInt(s.slice(at, at + 2), 16)
const pack = (r, g, b, a) => ((a << 24) | (b << 16) | (g << 8) | r) >>> 0

// Every radar is painted in RainViewer's colors, whichever service its data came from.
const LUT = new Uint32Array(256)
for (let i = 1; i < 256; i++) {
  const dbz = idxToDbz(i)
  if (dbz < MIN_DBZ) continue
  const k = Math.min(Math.floor(dbz), 65) - RV_MIN
  if (k >= 0) {
    const o = k * 8
    LUT[i] = pack(byte(RV_RAMP, o), byte(RV_RAMP, o + 2), byte(RV_RAMP, o + 4), byte(RV_RAMP, o + 6))
  }
}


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

function inSlice(layer, work) {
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

const HELD_BYTES = 32 * 1024 * 1024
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

const STORE_DB = 'alek-weather-hrrr'
const STORE = 'tiles'
const STORE_KEEP_SEC = 4 * 3600
let dbPromise = null

function openStore() {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    let req
    try { req = indexedDB.open(STORE_DB, 1) } catch { resolve(null); return }
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE).createIndex('run', 'run')
    }
    req.onsuccess = () => {
      const db = req.result
      try {
        const cutoff = Date.now() / 1000 - STORE_KEEP_SEC
        const tx = db.transaction(STORE, 'readwrite')
        tx.objectStore(STORE).index('run').openCursor(IDBKeyRange.upperBound(cutoff)).onsuccess = (e) => {
          const cursor = e.target.result
          if (cursor) { cursor.delete(); cursor.continue() }
        }
      } catch { /* left for next time */ }
      resolve(db)
    }
    req.onerror = () => resolve(null)
    req.onblocked = () => resolve(null)
  })
  return dbPromise
}

async function storedTile(key) {
  const db = await openStore()
  if (!db) return undefined
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE).objectStore(STORE).get(key)
      req.onsuccess = () => resolve(req.result ? req.result.rec : undefined)
      req.onerror = () => resolve(undefined)
    } catch { resolve(undefined) }
  })
}

// Fire and forget: a tile that fails to store is only drawn again next time.
async function storeTile(key, run, rec) {
  const db = await openStore()
  if (!db) return
  try { db.transaction(STORE, 'readwrite').objectStore(STORE).put({ run, rec }, key) } catch { /* not kept */ }
}

function paint(tile, rec) {
  // Kept in ordinary memory: RadarRain reads every tile in view several times a second, and
  // each read from the graphics chip made it stop and copy.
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

const FADE_MS = 320
const FADE_EASE = 'cubic-bezier(0.2, 0, 0.2, 1)'

function fade(el, from, to) {
  if (!el?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  el.animate([{ opacity: from }, { opacity: to }], { duration: FADE_MS, easing: FADE_EASE })
  return true
}

// Eases a whole radar layer from one opacity to another. Its real opacity is already set, so
// nothing is left to undo when this ends or is cut short.
export const fadeLayer = (layer, from, to) => fade(layer?.getContainer?.(), from, to)

// Tiles arriving on a radar layer that is on screen (after a pan or a zoom) fade in. Leaflet
// drops the last zoom's tiles as soon as the new ones cover them, which would show bare map
// through the fade, so that waits until it's over. A hidden layer's tiles don't fade: playback
// loads its frames that way, and shows each one whole.
export const tileFade = (Base) => ({
  _tileReady(coords, err, tile) {
    if (!err && this._map && this.options.opacity > 0 && fade(tile, 0, 1)) {
      this._fadeEnd = performance.now() + FADE_MS
      clearTimeout(this._fadeTimer)
      this._fadeTimer = setTimeout(() => { this._fadeEnd = 0; this._pruneTiles() }, FADE_MS)
    }
    return Base.prototype._tileReady.call(this, coords, err, tile)
  },
  _pruneTiles() {
    if (performance.now() < (this._fadeEnd ?? 0)) return
    Base.prototype._pruneTiles.call(this)
  },
})

export const HrrrLayer = L.GridLayer.extend({
  ...tileFade(L.GridLayer),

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
    // Everything the tile's ramp indices depend on (see "Finished tiles, kept").
    const key = `${this.options.run}|${this._url}|${coords.z}/${coords.x}/${coords.y}|${tile.width}|${this.options.blurKm}`
    const rec = heldGet(key)
    if (rec !== undefined) {
      paint(tile, rec)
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

  async _load(tile, coords, key) {
    const rec = await storedTile(key)
    if (rec !== undefined) {
      heldSet(key, rec)
      if (tile.isConnected) paint(tile, rec)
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

    const run = this.options.run
    const keep = (rec, complete) => {
      // A partial drawing only goes on a tile that has nothing yet. Over one
      // that does, it could hold less than the tile already shows (a source
      // that loaded last time can fail this time, while the server is standing
      // down), and painting it would wipe radar off the map: the hole would
      // grow with every retry instead of closing. Only a full drawing replaces.
      if (complete || !tile._hrrrPainted) {
        paint(tile, rec)
        tile._hrrrPainted = true
      }
      if (!complete) { this._retry(tile, coords, key, attempt); return }
      heldSet(key, rec)
      // Only with a real run time, which is what clears it out later.
      if (Number.isFinite(run)) storeTile(key, run, rec)
    }

    const w = getWorker()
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
          type: 'render', id, layer: L.stamp(this),
          geom: { gx, gy, span, bx, by, bw, bh, kernel }, want: sources,
          W: tile.width, H: tile.height,
        })
        if (msg.cancelled || !tile.isConnected) return
        keep(msg.rec, msg.complete)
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
