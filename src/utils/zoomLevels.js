import L from 'leaflet'
import { whenDrawn } from './frameSwap'

// How a radar layer changes to the tiles of another zoom level. Leaflet lays the new ones over
// the old a tile at a time. Radar is see-through, so for as long as both were there the rain
// was drawn twice, and brighter: a flash on every zoom. And the old ones went as each new one
// came, leaving squares missing. Here the old level stays up alone until the new one covers the
// map, painted out of sight, and then they change over in one cut, as frames do (frameSwap.js).
//
// Zooming out, the map soon shows past the tiles it has. A coarser level reaching twice as far
// is fetched for that during the pinch itself. `warmWider` has it ready beforehand.

const COARSEST = 2
// How far past the map's edges a pinch out looks for tiles, to have more in before it gets there.
const LOOK_AHEAD = 1.25
const FADE_MS = 320
const FADE_EASE = 'cubic-bezier(0.2, 0, 0.2, 1)'

/** Fades an element in or out, its real opacity already set. */
export function fade(el, from, to) {
  if (!el?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  el.animate([{ opacity: from }, { opacity: to }], { duration: FADE_MS, easing: FADE_EASE })
  return true
}

/** The tiles of level `z` that a view `times` the size of the map takes, as {x, y}. */
export function tilesInView(layer, z, times = 1) {
  const map = layer._map
  const half = map.getSize().multiplyBy(times / (2 * map.getZoomScale(map.getZoom(), z)))
    .subtract([2, 2]) // Leaflet rounds the centre, so a sliver at the edge doesn't count
  const center = map.project(map.getCenter(), z)
  const { min, max } = layer._pxBoundsToTileRange(L.bounds(center.subtract(half), center.add(half)))
  const rows = (2 ** z * 256) / layer.getTileSize().y
  const out = []
  for (let y = Math.max(0, min.y); y <= Math.min(rows - 1, max.y); y++) {
    for (let x = min.x; x <= max.x; x++) out.push({ x, y })
  }
  return out
}

const covers = (layer, z, { loaded = false, times = 1 } = {}) => tilesInView(layer, z, times).every(({ x, y }) => {
  const tile = layer._tiles[`${x}:${y}:${z}`]
  return tile && (!loaded || tile.loaded)
})

/** For a radar tile layer. `_upZoom` is the level on screen, `_tileZoom` the one wanted. */
export const zoomLevels = (Base) => ({
  _updateLevels() {
    const level = Base.prototype._updateLevels.call(this)
    if (!this._levels[this._upZoom]) this._upZoom = this._tileZoom
    this._showLevel()
    return level
  },

  _showLevel() {
    for (const z in this._levels) {
      const { style } = this._levels[z].el
      const up = Number(z) === this._upZoom
      style.opacity = up ? '' : '0'
      style.willChange = up ? '' : 'transform, opacity'
    }
  },

  // Leaflet starts over from the zoom the map is at when that is over a level from the one it
  // is fetching. It is while pinching far out, or as a second press comes mid-zoom, and starting
  // over dropped tiles still on screen. _setView has picked the level already.
  _update(center) {
    this._fetching = true
    Base.prototype._update.call(this, center)
    this._fetching = false
  },

  _clampZoom(zoom) {
    return this._fetching ? this._tileZoom : Base.prototype._clampZoom.call(this, zoom)
  },

  _setView(center, zoom, noPrune, noUpdate) {
    if (!noUpdate) this._wide = false
    Base.prototype._setView.call(this, center, zoom, noPrune, noUpdate)
    if (this._tileZoom === undefined) return
    // The start of a glide asks for the view at its end, which isn't on screen yet. Until it
    // gets there it has the tiles it needs on the way.
    if (noPrune && !noUpdate) this._gliding = true
    else {
      if (!noUpdate) this._gliding = false
      const out = zoom < (this._lastZoom ?? zoom)
      this._lastZoom = zoom
      if (noUpdate && out && !this._gliding && this.options.opacity > 0 && this._tileZoom > COARSEST && !covers(this, this._tileZoom, { times: LOOK_AHEAD })) {
        this._widen(center, zoom)
      }
    }
    this._takeOver()
  },

  _widen(center, zoom) {
    this._wide = true
    this._tileZoom -= 1
    this._updateLevels()
    this._resetGrid()
    this._update(center)
    this._noPrune = true
    this._setZoomTransforms(center, zoom)
  },

  _ready() {
    return !!this._levels[this._tileZoom]
      && Object.values(this._tiles).every((t) => !t.current || t.loaded)
      && covers(this, this._tileZoom, { loaded: true })
  },

  // Puts the wanted level up once it is all there and painted.
  _takeOver() {
    const z = this._tileZoom
    if (this._taking || !this._map || z === undefined || z === this._upZoom || !this._ready()) return
    this._taking = true
    whenDrawn(this._levels[z].el, () => {
      this._taking = false
      if (!this._map) return
      if (this._tileZoom !== z || !this._ready()) {
        this._showLevel()
        this._takeOver()
        return
      }
      this._upZoom = z
      this._showLevel()
      this._pruneTiles()
    })
  },

  // Tiles arriving on the level on screen, after a pan, fade in. A hidden layer's don't:
  // playback loads its frames that way, and shows each one whole.
  _tileReady(coords, err, tile) {
    if (!err && this._map && this.options.opacity > 0 && coords.z === this._upZoom) fade(tile, 0, 1)
    Base.prototype._tileReady.call(this, coords, err, tile)
    this._takeOver()
  },

  _pruneTiles() {
    if (!this._map) return
    const up = this._upZoom
    if (up === this._tileZoom || !this._levels[up]) Base.prototype._pruneTiles.call(this)
    else {
      for (const key in this._tiles) {
        const t = this._tiles[key]
        if (!t.current && (t.coords.z !== up || !t.loaded)) this._removeTile(key)
      }
    }
    // Leaflet waits for good on a load whose last tiles were dropped.
    if (this._loading && this._noTilesToLoad()) {
      this._loading = false
      this.fire('load')
    }
  },
})
