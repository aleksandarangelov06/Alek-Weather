// How one radar frame takes over from another. Two things must not happen, as playback and
// scrubbing would repeat them several times a second: bare map showing between frames (a flash,
// and flashing can set off seizures), and the rain's brightness dipping or swelling (a pulse).
//
// So every change is a cut, never a fade: a fade dims the bright spots, which have moved, two
// frames at once are brighter than one, and scrubbing on takes the old frame away mid-fade.
// And it cuts only once the browser has painted the new frame. It doesn't draw a layer at
// opacity 0, even one told that will change, and Android's WebView then showed the bare map
// for a frame while it caught up. So the new one is first drawn too faint to see.

const FAINT = '0.02'
const PAINT_FRAMES = 4

/** Has the browser paint a hidden layer ahead of its turn. Only for the next one up: each
    takes memory. */
export function primeLayer(layer, on) {
  const el = layer?.getContainer?.()
  if (!el) return
  el.style.willChange = on ? 'opacity' : ''
  if (!on && el.style.opacity === FAINT) el.style.opacity = '0'
}

/** Draws a hidden element too faint to see, and calls `then` once it is on screen. */
export function whenDrawn(el, then) {
  if (el) el.style.opacity = FAINT
  let left = PAINT_FRAMES
  const frame = () => { if (--left > 0) requestAnimationFrame(frame); else then() }
  requestAnimationFrame(frame)
}

/** The same for a loaded Leaflet layer. */
export function whenPainted(layer, then) {
  primeLayer(layer, true)
  whenDrawn(layer.getContainer(), then)
}

/** Puts the Leaflet layer `next`, already painted, up in place of `prev`. */
export function swapLayers(next, prev) {
  prev.setOpacity(0)
  next.setOpacity(1)
  primeLayer(prev, false)
}
