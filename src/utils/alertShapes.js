// The alert areas on the Home and Radar maps, drawn here from their shapes. NOAA can also
// draw them as a picture of the view, but that takes it up to half a minute after each pan or
// zoom, with the old picture stretched over the map until then.
import L from 'leaflet'
import { alertRank } from './alertTypes'

const TILE = 256
// Closes the hairline gaps the simplified shapes leave between neighboring counties.
const SEAM = 1.5
// Drawn in ordinary memory, never by the graphics chip: with many alerts out, their outlines
// could hang it for seconds and take the base map down too.
const IN_MEMORY = { willReadFrequently: true }
// How long a frame may spend on them, in ms, so a zoom stays smooth while its tiles fill in.
const FRAME_MS = 6
// Points closer than this, in px, are left out: shapes loaded close up have thousands too fine
// to see once zoomed out. Under SEAM, so neighbors still meet.
const MIN_STEP = 0.7
// Fill and outline by how serious the type is: warnings, watches, then the rest.
const LOOKS = [
  { fill: 0.3, line: 2.2 },
  { fill: 0.13, line: 1.8 },
  { fill: 0.1, line: 1.3 },
]
const lookOf = (name) => LOOKS[Math.min(alertRank(name), LOOKS.length - 1)]

// Longitude and latitude to Web Mercator, both 0 to 1 across the world.
const mx = (lon) => (lon + 180) / 360
const my = (lat) => {
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180)
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)
}

/** GeoJSON areas as { name, rings, box }, in Mercator, ready to draw at any zoom. */
export function toShapes(features) {
  const out = []
  for (const f of features) {
    const name = f.properties?.prod_type
    const g = f.geometry
    if (!name || !g) continue
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []
    for (const poly of polys) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
      const rings = poly.map((ring) => ring.map(([lon, lat]) => {
        const x = mx(lon), y = my(lat)
        x0 = Math.min(x0, x); x1 = Math.max(x1, x)
        y0 = Math.min(y0, y); y1 = Math.max(y1, y)
        return [x, y]
      }))
      if (rings.length) out.push({ name, rings, box: [x0, y0, x1, y1] })
    }
  }
  return out
}

let scratch = null

// One tile: each type's areas as one shape, with a line only around the outside.
function paint(canvas, coords, shapes, colors) {
  const scale = canvas.width / TILE
  const ctx = canvas.getContext('2d', IN_MEMORY)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, canvas.width, canvas.height)

  const world = 2 ** coords.z * TILE
  const pad = 8 / world
  const left = (coords.x * TILE) / world, top = (coords.y * TILE) / world, span = TILE / world
  const byName = new Map()
  for (const s of shapes) {
    const [x0, y0, x1, y1] = s.box
    if (x1 < left - pad || x0 > left + span + pad || y1 < top - pad || y0 > top + span + pad) continue
    const path = new Path2D()
    for (const ring of s.rings) {
      let ax = 0, ay = 0
      ring.forEach(([x, y], i) => {
        const px = (x - left) * world, py = (y - top) * world
        if (i && Math.abs(px - ax) < MIN_STEP && Math.abs(py - ay) < MIN_STEP) return
        if (i) path.lineTo(px, py)
        else path.moveTo(px, py)
        ax = px
        ay = py
      })
      path.closePath()
    }
    if (!byName.has(s.name)) byName.set(s.name, [])
    byName.get(s.name).push(path)
  }
  if (!byName.size) return

  scratch ??= document.createElement('canvas')
  if (scratch.width !== canvas.width) scratch.width = scratch.height = canvas.width
  const pen = scratch.getContext('2d', IN_MEMORY)
  const start = (color) => {
    pen.setTransform(1, 0, 0, 1, 0, 0)
    pen.globalCompositeOperation = 'source-over'
    pen.clearRect(0, 0, scratch.width, scratch.height)
    pen.setTransform(scale, 0, 0, scale, 0, 0)
    pen.lineJoin = 'round'
    pen.fillStyle = pen.strokeStyle = color
  }
  const solid = (paths) => {
    pen.lineWidth = SEAM
    for (const p of paths) { pen.fill(p, 'evenodd'); pen.stroke(p) }
  }
  const stamp = (alpha) => {
    ctx.globalAlpha = alpha
    ctx.drawImage(scratch, 0, 0)
  }

  // The most serious last, so it's on top.
  const names = [...byName.keys()].sort((a, b) => alertRank(b) - alertRank(a) || a.localeCompare(b))
  for (const name of names) {
    const paths = byName.get(name)
    const color = colors.get(name) ?? '#c0c0c0'
    const look = lookOf(name)
    start(color)
    solid(paths)
    stamp(look.fill)
    // Every outline, then the areas themselves cut back out: the lines between counties go.
    start(color)
    pen.lineWidth = look.line * 2 + SEAM
    for (const p of paths) pen.stroke(p)
    pen.globalCompositeOperation = 'destination-out'
    solid(paths)
    stamp(1)
  }
  ctx.globalAlpha = 1
}

/**
 * The layer. `load(bounds, zoom)` resolves to { features, colors }; `hidden(name)` says which
 * types to leave out. Areas already loaded stay up, sharp, until newer ones arrive.
 */
export const AlertShapes = L.GridLayer.extend({
  options: { load: null, hidden: () => false, refreshMs: 5 * 60 * 1000, retryMs: 20 * 1000 },

  onAdd(map) {
    this._shapes = []
    this._colors = new Map()
    this._have = null
    this._asked = 0
    this._waiting = new Map() // canvas -> { coords, done }
    L.GridLayer.prototype.onAdd.call(this, map)
    map.on('moveend', this._look, this)
    this._every = setInterval(() => this._fetch(), this.options.refreshMs)
    this._fetch()
  },

  onRemove(map) {
    map.off('moveend', this._look, this)
    clearInterval(this._every)
    clearTimeout(this._later)
    this._asked++
    cancelAnimationFrame(this._frame)
    this._frame = 0
    this._waiting.clear()
    L.GridLayer.prototype.onRemove.call(this, map)
  },

  setHidden(hidden) {
    this.options.hidden = hidden
    this._repaint()
  },

  createTile(coords, done) {
    const canvas = document.createElement('canvas')
    // Finer than the screen, so it stays sharp between zoom levels.
    const scale = Math.min(3, (window.devicePixelRatio || 1) * 1.5)
    canvas.width = canvas.height = Math.round(TILE * scale)
    this._queue(canvas, coords, done)
    return canvas
  },

  // Until its turn comes, a new tile leaves the last zoom's in its place, and one being
  // drawn again keeps its old picture.
  _queue(canvas, coords, done) {
    this._waiting.set(canvas, { coords, done: done ?? this._waiting.get(canvas)?.done })
    this._frame ||= requestAnimationFrame(() => this._drain())
  },

  _drain() {
    this._frame = 0
    // The level on screen first. Ones zoomed past are dropped as Leaflet takes them away.
    const now = ([, { coords }]) => (coords.z === this._tileZoom ? 0 : 1)
    const end = performance.now() + FRAME_MS
    for (const [canvas, { coords, done }] of [...this._waiting].sort((a, b) => now(a) - now(b))) {
      this._waiting.delete(canvas)
      if (!canvas.isConnected) continue
      this._paint(canvas, coords)
      done?.(null, canvas)
      if (performance.now() > end) break
    }
    if (this._waiting.size) this._frame ||= requestAnimationFrame(() => this._drain())
  },

  _paint(canvas, coords) {
    paint(canvas, this._wrapCoords(coords), this._shapes.filter((s) => !this.options.hidden(s.name)), this._colors)
  },

  // In place, so the layer never blinks out.
  _repaint() {
    for (const t of Object.values(this._tiles ?? {})) this._queue(t.el, t.coords)
  },

  // After a move: only when it left the areas loaded, or needs them in finer detail.
  _look() {
    const have = this._have
    if (have && have.bounds.contains(this._map.getBounds()) && this._map.getZoom() <= have.zoom + 1.5) return
    this._fetch()
  },

  _fetch(again = false) {
    const map = this._map
    if (!map || !map.getSize().x) return
    clearTimeout(this._later)
    const bounds = map.getBounds().pad(0.4)
    const zoom = map.getZoom()
    const mine = ++this._asked
    const retry = () => { this._later = setTimeout(() => this._fetch(true), this.options.retryMs) }
    this.options.load(bounds, zoom).then(({ features, colors }) => {
      if (mine !== this._asked || !this._map) return
      // The service says there are no alerts anywhere while it reloads them: check before believing it.
      if (!features.length && this._shapes.length && !again) { retry(); return }
      this._shapes = toShapes(features)
      this._colors = colors
      this._have = { bounds, zoom }
      this._repaint()
    }).catch(() => { if (mine === this._asked && this._map) retry() })
  },
})
