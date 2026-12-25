// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const pt = (x, y) => ({
  x, y,
  subtract: (o) => (Array.isArray(o) ? pt(x - o[0], y - o[1]) : pt(x - o.x, y - o.y)),
  add: (o) => pt(x + o.x, y + o.y),
  multiplyBy: (n) => pt(x * n, y * n),
})
vi.mock('leaflet', () => ({ default: { bounds: (min, max) => ({ min, max }) } }))
const { zoomLevels } = await import('./zoomLevels')

// The parts of Leaflet's tile layer the change of level runs on.
const Base = { prototype: {
  _updateLevels() {
    for (const z in this._levels) {
      if (Number(z) !== this._tileZoom && !Object.values(this._tiles).some((t) => t.coords.z === Number(z))) delete this._levels[z]
    }
    this._levels[this._tileZoom] ??= { el: { style: {} } }
  },
  _clampZoom: (z) => z,
  _update() { this.baseUpdate() },
  _setView(_, zoom, noPrune, noUpdate) {
    if (noUpdate) return
    this._tileZoom = Math.round(zoom)
    this._updateLevels()
    this._update()
    if (!noPrune) this._pruneTiles()
  },
  _tileReady(coords) { this._tiles[`${coords.x}:${coords.y}:${coords.z}`].loaded = 1; this._pruneTiles() },
  _pruneTiles() {
    for (const k in this._tiles) if (!this._tiles[k].current) this._removeTile(k)
  },
} }

let layer, zoom, frames
const at = (z) => { zoom = z }
const gesture = (z) => { at(z); layer._setView(0, z, true, true) }
const settle = (z) => { at(z); layer._setView(0, z) }
const load = () => Object.values(layer._tiles).filter((t) => !t.loaded).forEach((t) => layer._tileReady(t.coords, null, {}))
const paint = () => { while (frames.length) frames.shift()() }
const showing = () => Object.keys(layer._levels).filter((z) => layer._levels[z].el.style.opacity === '').map(Number)
const tilesAt = (z) => Object.values(layer._tiles).filter((t) => t.coords.z === z).length

beforeEach(() => {
  frames = []
  vi.stubGlobal('requestAnimationFrame', (f) => frames.push(f))
  layer = {
    ...Base.prototype, ...zoomLevels(Base),
    options: { opacity: 1 }, _tiles: {}, _levels: {}, fire: vi.fn(),
    getTileSize: () => pt(256, 256),
    _pxBoundsToTileRange: ({ min, max }) => ({
      min: pt(Math.floor(min.x / 256), Math.floor(min.y / 256)),
      max: pt(Math.ceil(max.x / 256) - 1, Math.ceil(max.y / 256) - 1),
    }),
    _map: {
      getSize: () => pt(412, 920), getZoom: () => zoom, getCenter: () => 0,
      getZoomScale: (a, b) => 2 ** (a - b),
      project: (_, z) => pt(0.29 * 256 * 2 ** z, 0.38 * 256 * 2 ** z),
    },
    _resetGrid() {}, _setZoomTransforms() {},
    _noTilesToLoad() { return Object.values(this._tiles).every((t) => t.loaded) },
    _removeTile(k) { delete this._tiles[k] },
    baseUpdate() {
      const z = this._tileZoom
      for (const t of Object.values(this._tiles)) t.current = false
      const half = this._map.getSize().multiplyBy((this._wide ? 2 : 1) * 2 ** (z - zoom) / 2)
      const c = this._map.project(0, z)
      const { min, max } = this._pxBoundsToTileRange({ min: c.subtract(half), max: c.add(half) })
      for (let x = min.x; x <= max.x; x++) {
        for (let y = min.y; y <= max.y; y++) (this._tiles[`${x}:${y}:${z}`] ??= { coords: { x, y, z } }).current = true
      }
    },
  }
  settle(8)
  load()
  paint()
})
afterEach(() => vi.unstubAllGlobals())

describe('changing zoom level', () => {
  it('never shows two levels at once, and keeps the old one whole until the new one is painted', () => {
    const old = tilesAt(8)
    settle(9)
    expect(showing()).toEqual([8])
    const [first, ...rest] = Object.values(layer._tiles).filter((t) => t.coords.z === 9)
    layer._tileReady(first.coords, null, {})
    expect(tilesAt(8)).toBe(old)
    rest.forEach((t) => layer._tileReady(t.coords, null, {}))
    expect(showing()).toEqual([8])
    paint()
    expect(showing()).toEqual([9])
    expect(tilesAt(8)).toBe(0)
  })

  it('fetches a wider level as soon as a pinch shows past its tiles', () => {
    gesture(7.9)
    gesture(7.3)
    expect(layer._tileZoom).toBe(7)
    load()
    paint()
    expect(showing()).toEqual([7])
    settle(7)
    expect(layer._wide).toBe(false)
  })

  it('keeps to the level a glide out asked for', () => {
    layer._setView(0, 7, true)
    gesture(7.8)
    gesture(7.1)
    expect(layer._tileZoom).toBe(7)
    expect(layer._wide).toBe(false)
  })

  it('stays on its level while pinching in', () => {
    gesture(8.2)
    gesture(9.4)
    expect(layer._tileZoom).toBe(8)
  })

  it('keeps to the level on screen when zoomed back before the other was in', () => {
    settle(9)
    settle(8)
    load()
    paint()
    expect(showing()).toEqual([8])
    expect(tilesAt(9)).toBe(0)
  })
})
