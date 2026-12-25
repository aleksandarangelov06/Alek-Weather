// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const T = 256
const pt = (x, y) => ({
  x, y,
  subtract: (o) => pt(x - o.x, y - o.y),
  add: (o) => pt(x + o.x, y + o.y),
  divideBy: (n) => pt(x / n, y / n),
  multiplyBy: (n) => pt(x * n, y * n),
})
const bounds = (min, max) => ({
  min, max,
  contains: (c) => c.x >= min.x && c.x <= max.x && c.y >= min.y && c.y <= max.y,
})
// Leaflet's own bounds: the map's box about its centre.
function own(center) {
  const half = this._map.getSize().divideBy(2)
  return bounds(center.subtract(half), center.add(half))
}
vi.mock('leaflet', () => ({
  default: { point: pt, bounds, GridLayer: { prototype: { _getTiledPixelBounds: own } } },
}))
const { reachWindow, tilesOnMap, windowReach } = await import('./windowReach')

const CENTER = pt(18750, 25030)
let layer, gone
beforeEach(() => {
  vi.stubGlobal('window', { innerWidth: 412, innerHeight: 920 })
  gone = null
  layer = {
    ...windowReach,
    _tiles: {},
    _map: { getSize: () => pt(380, 220), getZoom: () => 8, getZoomScale: () => 1, getCenter: () => CENTER },
    _pxBoundsToTileRange: (b) => bounds(
      pt(Math.floor(b.min.x / T), Math.floor(b.min.y / T)),
      pt(Math.ceil(b.max.x / T) - 1, Math.ceil(b.max.y / T) - 1),
    ),
    once: (_, f) => { gone = f },
    _update() {
      const r = this._pxBoundsToTileRange(this._getTiledPixelBounds(CENTER))
      this._tiles = {}
      for (let x = r.min.x; x <= r.max.x; x++) {
        for (let y = r.min.y; y <= r.max.y; y++) this._tiles[`${x}:${y}`] = { current: true, coords: { x, y } }
      }
    },
  }
  layer._update()
})
afterEach(() => vi.unstubAllGlobals())

const held = () => Object.keys(layer._tiles).sort()

describe('loading the window ahead of the radar opening', () => {
  it('holds exactly the tiles the whole window will show', () => {
    reachWindow(layer)
    const ahead = held()
    layer._map.getSize = () => pt(412, 920)
    layer._update()
    expect(ahead).toEqual(held())
  })

  it('counts only the card’s own tiles as loading there', () => {
    const card = held()
    reachWindow(layer)
    expect(held().length).toBeGreaterThan(card.length)
    expect(tilesOnMap(layer).map((t) => `${t.coords.x}:${t.coords.y}`).sort()).toEqual(card)
  })

  it('asks for the whole view a glide out ends on', () => {
    Object.assign(layer._map, { _animatingZoom: true, _animateToZoom: 7 })
    const { min, max } = layer._getTiledPixelBounds(CENTER)
    expect([max.x - min.x, max.y - min.y]).toEqual([760, 440])
  })

  it('goes back to the card’s tiles once the layer has left the map', () => {
    const card = held()
    reachWindow(layer)
    gone()
    layer._update()
    expect(held()).toEqual(card)
  })
})
