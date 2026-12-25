// Zooming a Leaflet map a frame at a time, the way a pinch does. Leaflet's own zoom hands
// each layer to a CSS transition of its own, and the base map's plugin settles its canvas on
// a different clock, so the radar and the map under it came apart. Here every frame moves the
// whole map, and every layer draws that same view.

const GLIDE_MS = 250
// Zooming out waits this long to move, so the tiles past the map's edges are up by then.
const OUT_LEAD_MS = 40

const easeOut = (t) => 1 - (1 - t) ** 3

/**
 * How far the center has gone from start to end when the zoom is at `z`, as a fraction. Not the
 * zoom's own fraction: this is the path that keeps the spot under the cursor still.
 */
export function centerShare(z, from, to) {
  if (Math.abs(to - from) < 1e-6) return 1
  return (1 - 2 ** (from - z)) / (1 - 2 ** (from - to))
}

// Takes over the wheel, buttons, double-click, animated setView and the end of a pinch.
// flyTo already moves frame by frame.
export function glideZoom(map) {
  if (map._glideZoom) return
  map._glideZoom = true
  let glide = null // { from, to, zoom0, zoom, center, start, frame, level }

  const settle = (center, zoom) => {
    cancelAnimationFrame(glide.frame)
    glide = null
    // Without the pinch flag, the layers pick the tiles for where the map now is.
    const same = map.getZoom() === zoom
    map._move(center, zoom)
    if (same) map.fire('zoom')
    map._moveEnd(true)
  }

  const step = () => {
    const t = Math.min(1, Math.max(0, performance.now() - glide.start) / GLIDE_MS)
    if (t >= 1) { settle(glide.center, glide.zoom); return }
    const { from, to, zoom0, zoom } = glide
    const z = zoom0 + (zoom - zoom0) * easeOut(t)
    const at = from.add(to.subtract(from).multiplyBy(centerShare(z, zoom0, zoom)))
    glide.frame = requestAnimationFrame(step)
    map._move(map.unproject(at, zoom0), z, { pinch: true })
  }

  // To this view, from wherever the map is now, even partway through another glide.
  const start = (center, zoom, moving = false) => {
    if (glide) cancelAnimationFrame(glide.frame)
    else if (!moving) map._moveStart(true, false)
    const zoom0 = map.getZoom()
    const center0 = map.getCenter()
    const level = Math.round(zoom)
    const announce = glide?.level !== level
    const lead = !glide && !moving && zoom < zoom0 ? OUT_LEAD_MS : 0
    glide = {
      from: map.project(center0, zoom0), to: map.project(center, zoom0),
      zoom0, zoom, center, start: performance.now() + lead, frame: 0, level,
    }
    if (announce) {
      // Has the layers start on the tiles they'll need. It also puts them at the end of the
      // zoom, so they're moved back before anything is drawn.
      map._animatingZoom = true
      map._animateToCenter = center
      map._animateToZoom = zoom
      map.fire('zoomanim', { center, zoom, noUpdate: false })
      map._animatingZoom = false
      map._move(center0, zoom0, { pinch: true })
    }
    if (Math.abs(zoom - zoom0) < 1e-6) settle(center, zoom)
    else glide.frame = requestAnimationFrame(step)
  }

  // A drag, a jump or the map going away ends a glide where it is.
  const stop = map._stop
  map._stop = function () {
    if (glide) settle(map.getCenter(), map.getZoom())
    return stop.call(this)
  }

  map._tryAnimatedZoom = function (center, zoom, options = {}) {
    if (!map._zoomAnimated || options.animate === false || map._nothingToAnimate() ||
        Math.abs(zoom - map.getZoom()) > map.options.zoomAnimationThreshold) return false
    const offset = map._getCenterOffset(center).divideBy(1 - 1 / map.getZoomScale(zoom))
    if (options.animate !== true && !map.getSize().contains(offset)) return false
    start(center, zoom)
    return true
  }

  // The end of a pinch, easing back inside the zoom limits.
  map._animateZoom = function (center, zoom) {
    if (map._mapPane) start(center, zoom, true)
  }

  // Quick presses add up, rather than each starting over from partway.
  for (const [name, sign] of [['zoomIn', 1], ['zoomOut', -1]]) {
    const plain = map[name]
    map[name] = function (delta, options) {
      if (!glide) return plain.call(this, delta, options)
      start(glide.center, map._limitZoom(glide.zoom + sign * (delta || map.options.zoomDelta)))
      return this
    }
  }

  // Leaflet's wheel step, except that scrolling on during a glide moves its end further
  // instead of being dropped.
  const wheel = map.scrollWheelZoom
  if (!wheel) return
  wheel._performZoom = function () {
    if (!map._mapPane) return
    const turned = this._delta
    const snap = map.options.zoomSnap || 0
    this._delta = 0
    this._startTime = null
    // Whole-level maps take one step at a time.
    if (glide && snap) return
    if (!glide) map._stop()
    const d = 4 * Math.log(2 / (1 + Math.exp(-Math.abs(turned / (map.options.wheelPxPerZoomLevel * 4))))) / Math.LN2
    const by = snap ? Math.ceil(d / snap) * snap : d
    const base = glide ? glide.zoom : map.getZoom()
    const zoom = map._limitZoom(base + (turned > 0 ? by : -by))
    if (zoom === base) return
    if (!map._zoomAnimated) { map.setZoomAround(this._lastMousePos, zoom); return }
    const half = map.getSize().divideBy(2)
    const point = map.options.scrollWheelZoom === 'center' ? half : this._lastMousePos
    const shift = point.subtract(half).multiplyBy(1 - 1 / map.getZoomScale(zoom))
    start(map.containerPointToLatLng(half.add(shift)), zoom)
  }
}
