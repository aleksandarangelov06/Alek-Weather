import L from 'leaflet'

// The phone's radar card opens to the whole window about the same spot. The frame on it loads
// the tiles for all of that ahead of time, out of sight around the card: left until it opened,
// the map grew with squares of rain missing.

const ownBounds = (layer, center) => L.GridLayer.prototype._getTiledPixelBounds.call(layer, center)

/** For a radar tile layer: reaches past the map's edges once reachWindow is called. */
export const windowReach = {
  _getTiledPixelBounds(center) {
    const own = ownBounds(this, center)
    // Pinched out past its tiles, a layer fetches twice the map across (zoomLevels.js). For a
    // glide out, Leaflet asks only for what shows at its start: the rest is added here.
    const { _animatingZoom: gliding, _animateToZoom: to } = this._map
    const times = this._wide ? 2 : gliding ? Math.max(1, 2 ** (this._map.getZoom() - to)) : 1
    if (times > 1) {
      const more = own.max.subtract(own.min).multiplyBy((times - 1) / 2)
      return L.bounds(own.min.subtract(more), own.max.add(more))
    }
    if (!this._reaching) return own
    const size = this._map.getSize()
    const scale = this._map.getZoomScale(this._map.getZoom(), this._tileZoom)
    const spare = L.point(
      Math.max(0, window.innerWidth - size.x),
      Math.max(0, window.innerHeight - size.y),
    ).divideBy(scale * 2)
    return L.bounds(own.min.subtract(spare), own.max.add(spare))
  },
}

/** Loads the rest of the window's tiles for a layer already showing. Not before: its first
    showing would wait for them. Ends when the layer leaves the map. */
export function reachWindow(layer) {
  if (layer._reaching || !layer._map) return
  layer._reaching = true
  layer.once('remove', () => { layer._reaching = false })
  layer._update()
}

/** The layer's tiles that are on the map itself, without the ones beyond its edges. */
export function tilesOnMap(layer) {
  const tiles = Object.values(layer._tiles ?? {}).filter((t) => t.current)
  if (!layer._reaching || !layer._map) return tiles
  const range = layer._pxBoundsToTileRange(ownBounds(layer, layer._map.getCenter()))
  return tiles.filter((t) => range.contains(t.coords))
}
