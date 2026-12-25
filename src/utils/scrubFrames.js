import { tilesOnMap } from './windowReach'

// Scrubbing the radar's timeline. A frame normally takes over as a layer of its own, painted out
// of sight first (frameSwap.js), which takes longer than a finger does to reach the next one. So
// under the finger the layer on screen draws the other frames' pictures on its own tiles instead,
// from memory (warmAs), all in one go. The frame's own layer takes over once the finger rests.
//
// A layer brings `_picture(coords)`, its picture for a tile or undefined if that isn't in memory,
// `_warmTile(coords)`, which gets one there, `_paint(tile, picture)`, and `_kind`, as only layers
// with the same tiles can stand in for each other.
export const scrubFrames = {
  /** Draws another frame's pictures on this layer's tiles, or its own again if given itself.
      False, with nothing changed, if any in view aren't in memory yet. */
  showAs(other) {
    if (other === this) {
      if (!this._as) return true
      this._as = null
      for (const { el } of Object.values(this._tiles ?? {})) {
        if (!el._lent) continue
        el._lent = false
        this._paint(el, el._own ?? null)
      }
      return true
    }
    if (!other || other._kind !== this._kind || !this._map || this._upZoom !== this._tileZoom) return false
    const tiles = tilesOnMap(this)
    if (!tiles.length) return false
    const pictures = tiles.map((t) => other._picture(this._wrapCoords(t.coords)))
    if (pictures.includes(undefined)) return false
    this._as = other
    tiles.forEach(({ el }, i) => {
      el._lent = true
      this._paint(el, pictures[i])
    })
    return true
  },

  /** Gets this frame's pictures into memory for the tiles `shown`, the layer on screen, has. */
  warmAs(shown) {
    if (shown._kind !== this._kind || !shown._map) return Promise.resolve()
    return Promise.allSettled(tilesOnMap(shown).map((t) => this._warmTile(shown._wrapCoords(t.coords))))
  },

  // A tile's own picture has come. While another frame is being shown, it waits its turn.
  _put(tile, coords, picture) {
    tile._own = picture
    const lent = this._as?._picture(coords)
    tile._lent = lent !== undefined
    this._paint(tile, tile._lent ? lent : picture)
  },
}

/** Which of the frames still to load comes next: the closest to the one showing. */
export function nearestLeft(left, idx) {
  let best = null
  for (const i of left) if (best === null || Math.abs(i - idx) < Math.abs(best - idx)) best = i
  return best
}
