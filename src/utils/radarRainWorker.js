import { createRain, classifyMask } from './radarRainCore'

let rain = null
let mctx = null
let origin = { x: 0, y: 0 }
let zoom = null
let running = false
let handle = 0

const raf = self.requestAnimationFrame
  ? (cb) => self.requestAnimationFrame(cb)
  : (cb) => setTimeout(() => cb(performance.now()), 16)
const caf = self.cancelAnimationFrame ? (h) => self.cancelAnimationFrame(h) : clearTimeout

function loop(now) {
  if (!running) { handle = 0; return }
  handle = raf(loop)
  rain.frame(now, origin, zoom)
}

function buildMask({ parts, mw, mh, origin: at, place, fb, typed }) {
  if (!mctx) {
    mctx = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })
  }
  const c = mctx.canvas
  if (c.width !== mw || c.height !== mh) { c.width = mw; c.height = mh }
  mctx.clearRect(0, 0, mw, mh)
  mctx.imageSmoothingEnabled = false
  for (const { bmp, x, y, w, h } of parts) {
    mctx.drawImage(bmp, x, y, w, h)
    bmp.close()
  }
  let px
  try {
    px = mctx.getImageData(0, 0, mw, mh).data
  } catch {
    // Cross-origin tiles without CORS: nothing that can be read, now or later.
    rain.clearMask()
    self.postMessage({ type: 'tainted' })
    return
  }
  const m = classifyMask(px, mw, mh, place, fb, typed)
  rain.setMask({ mask: m.mask, kind: m.kind, wet: m.wet, mw, mh }, at)
  self.postMessage({ type: 'echo', echo: m.echo })
}

self.onmessage = ({ data: msg }) => {
  switch (msg.type) {
    case 'init':
      rain = createRain(msg.canvas.getContext('2d'))
      break
    case 'resize':
      rain?.resize(msg.w, msg.h, msg.dpr)
      break
    case 'tiles':
      if (rain) buildMask(msg)
      else msg.parts.forEach((p) => p.bmp.close())
      break
    case 'clear':
      rain?.clearMask()
      break
    case 'view':
      origin = msg.origin
      zoom = msg.zoom
      break
    case 'fallback':
      rain?.setFallback(msg.fb)
      break
    case 'run':
      if (!rain) break
      if (msg.on && !running) {
        running = true
        rain.reset()
        handle = raf(loop)
      } else if (!msg.on && running) {
        running = false
        caf(handle)
        handle = 0
      }
      break
  }
}
