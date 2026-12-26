import { afterEach, describe, expect, it, vi } from 'vitest'
import { windowSized } from './basemap'

vi.mock('./zoomGlide', () => ({ glideZoom() {} }))
afterEach(() => vi.unstubAllGlobals())

const pt = (x, y) => ({
  x, y,
  subtract: (o) => pt(x - o.x, y - o.y),
  divideBy: (n) => pt(x / n, y / n),
  multiplyBy: (n) => pt(x * n, y * n),
  round: () => pt(Math.round(x), Math.round(y)),
  equals: (o) => o.x === x && o.y === y,
  distanceTo: (o) => Math.hypot(x - o.x, y - o.y),
})

describe('windowSized', () => {
  it('keeps the drawing centered on the card when the map moves', () => {
    vi.stubGlobal('window', { innerWidth: 400, innerHeight: 900 })
    let at = null
    const L = {
      point: pt,
      DomUtil: { setPosition: (_, p) => { at = p } },
      Util: { throttle: (fn, _, self) => (...args) => fn.apply(self, args) },
    }
    // As the plugin is once made: already holding on to its own _update.
    const own = () => { at = pt(-36, -22) }
    const layer = windowSized(L, {
      options: { updateInterval: 16 },
      _container: { style: {} },
      _map: { getSize: () => pt(360, 220), containerPointToLayerPoint: () => pt(0, 0) },
      _initContainer() {}, _transformGL() {}, _resize() {},
      _update: own, _throttledUpdate: own,
    })
    layer._throttledUpdate()
    // The drawing is 480 by 1080: half of what's beyond the card goes on each side.
    expect([at.x, at.y]).toEqual([-60, -430])
  })

  it('slides the drawing on a short drag, and draws again on a long one', () => {
    vi.stubGlobal('window', { innerWidth: 400, innerHeight: 900 })
    let x = 0
    let drawn = 0
    const L = {
      point: pt, DomUtil: { setPosition() {} },
      Util: { throttle: (fn, _, self) => (...args) => fn.apply(self, args) },
    }
    const layer = windowSized(L, {
      options: { updateInterval: 16 }, _container: { style: {} },
      _map: {
        getSize: () => pt(400, 900), getZoom: () => 8, getCenter: () => pt(x, 0), project: (p) => p,
        containerPointToLayerPoint: () => pt(x, 0),
      },
      _initContainer() {}, _transformGL() { drawn++ }, _resize() {},
      _update() { this._transformGL() },
    })
    const drag = (to) => { x = to; layer._throttledUpdate({ type: 'move' }) }
    drag(0)
    drag(10)
    drag(19)
    expect(drawn).toBe(1)
    drag(25)
    expect(drawn).toBe(2)
    drag(40)
    expect(drawn).toBe(2)
  })
})
