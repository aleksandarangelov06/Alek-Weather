import { T, decodeKinds, decodePixels, renderField, sourcesWithFallback } from './hrrrCore'
import { storedTile, storeTile } from './tileStore'
import { waitForTileHost, noteTileFailure, noteTileSuccess, tileWait } from './tileTrip'

const SRC_CACHE_MAX = 192
const srcCache = new Map()

let ctx = null
function scratch() {
  if (!ctx) {
    ctx = new OffscreenCanvas(T, T).getContext('2d', { willReadFrequently: true })
    ctx.imageSmoothingEnabled = false
  }
  return ctx
}

async function fetchSource(url) {
  // Held back while the server is standing down (see tileTrip).
  await waitForTileHost(url)
  let res
  try {
    res = await fetch(url, { mode: 'cors', credentials: 'omit' })
  } catch (err) {
    noteTileFailure(url)
    throw err
  }
  if (!res.ok) {
    noteTileFailure(url, res.status)
    throw new Error(`Radar source tile ${res.status}`)
  }
  noteTileSuccess(url)
  return decodePixels(await pixelsOf(res))
}

async function pixelsOf(res) {
  const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none' })
  const c = scratch()
  c.clearRect(0, 0, T, T)
  c.drawImage(bmp, 0, 0, T, T)
  bmp.close()
  return c.getImageData(0, 0, T, T).data
}

function sourceTile(key, url) {
  let p = srcCache.get(key)
  if (p) {
    srcCache.delete(key)
    srcCache.set(key, p)
    return p
  }
  p = fetchSource(url)
  // A failure isn't remembered: the next tile to want it tries again.
  p.catch(() => { if (srcCache.get(key) === p) srcCache.delete(key) })
  srcCache.set(key, p)
  if (srcCache.size > SRC_CACHE_MAX) srcCache.delete(srcCache.keys().next().value)
  return p
}

const KIND_TIMEOUT_MS = 6000
const KINDS_MAX = 64
const kindTiles = new Map()

// What is falling over a tile. Undefined if it can't be had: the radar is drawn without it, as
// rain, rather than waiting.
async function kindsFor(kind) {
  if (!kind) return null
  let p = kindTiles.get(kind.url)
  if (!p) {
    if (tileWait(kind.url) > 0) return undefined
    p = fetch(kind.url, { mode: 'cors', credentials: 'omit', signal: AbortSignal.timeout(KIND_TIMEOUT_MS) })
      .then(async (res) => {
        // The mosaic's server answers a request it can't meet with a page of text.
        if (!res.ok || !res.headers.get('content-type')?.startsWith('image/')) throw new Error(`Type tile ${res.status}`)
        return decodeKinds(await pixelsOf(res), kind.forecast)
      })
    p.catch(() => { if (kindTiles.get(kind.url) === p) kindTiles.delete(kind.url) })
  } else kindTiles.delete(kind.url)
  kindTiles.set(kind.url, p)
  if (kindTiles.size > KINDS_MAX) kindTiles.delete(kindTiles.keys().next().value)
  try {
    const data = await p
    // The forecast's map leaves out what is weakest, so where it is all weak a wider one tells.
    if (!data && kind.wider) return await kindsFor(kind.wider)
    return { data, x: kind.x, y: kind.y, span: kind.span, forecast: kind.forecast }
  } catch {
    return undefined
  }
}

const live = new Map()
const ready = []
let focus = null
let pumping = false
const tick = new MessageChannel()

function pump() {
  pumping = false
  let i = ready.findIndex((j) => j.layer === focus)
  if (i < 0) i = 0
  const job = ready.splice(i, 1)[0]
  if (job && live.has(job.id)) {
    live.delete(job.id)
    try {
      const rec = renderField(job.geom, job.sources, job.W, job.H, job.kinds)
      const send = () => self.postMessage({ id: job.id, rec, complete: job.complete, untyped: job.kinds === undefined }, rec ? [rec.data.buffer] : [])
      // Sent once it is saved, as sending gives the picture away. Only with a real run time,
      // which is what clears it out later.
      if (job.complete && job.kinds !== undefined && Number.isFinite(job.run)) storeTile(job.key, job.run, rec).then(send, send)
      else send()
    } catch (err) {
      self.postMessage({ id: job.id, error: String(err?.message ?? err) })
    }
  }
  schedule()
}
tick.port1.onmessage = pump

function schedule() {
  if (pumping || ready.length === 0) return
  pumping = true
  tick.port2.postMessage(null)
}

async function render({ id, layer, key, run, geom, want, kind, W, H }) {
  live.set(id, true)
  const kept = await storedTile(key)
  if (!live.has(id)) return // cancelled while it looked
  if (kept !== undefined) {
    live.delete(id)
    self.postMessage({ id, rec: kept, complete: true }, kept ? [kept.data.buffer] : [])
    return
  }
  const typing = kindsFor(kind)
  const got = await Promise.allSettled(
    want.map((w) => (w.url ? sourceTile(w.key, w.url) : Promise.resolve(null))),
  )
  if (!live.has(id)) return // cancelled while its sources loaded
  const complete = got.every((g) => g.status === 'fulfilled')
  const data = complete ? got.map((g) => g.value)
    : await sourcesWithFallback(want, got, sourceTile, (url) => tileWait(url) === 0)
  if (!live.has(id)) return // cancelled while the fallbacks loaded
  if (!data) {
    live.delete(id)
    self.postMessage({ id, error: 'Radar source tiles unavailable' })
    return
  }
  const kinds = await typing
  if (!live.has(id)) return // cancelled while the types loaded
  const sources = want.map((w, i) => ({ tx: w.tx, ty: w.ty, data: data[i] }))
  ready.push({ id, layer, key, run, geom, sources, kinds, complete, W, H })
  schedule()
}

self.onmessage = ({ data: msg }) => {
  if (msg.type === 'render') render(msg)
  else if (msg.type === 'cancel') live.delete(msg.id)
  else if (msg.type === 'focus') focus = msg.layer
}
