// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('leaflet', () => {
  const cls = { extend: () => cls, prototype: {} }
  const L = { GridLayer: cls, TileLayer: cls, Icon: { Default: { prototype: {}, mergeOptions() {} } }, DomUtil: {}, Util: {} }
  return { default: L, ...L }
})
afterEach(() => vi.unstubAllGlobals())

const el = (left, top, width, height) => ({
  offsetWidth: width, offsetHeight: height,
  getBoundingClientRect: () => ({ left, top, width, height, right: left + width, bottom: top + height }),
})
const move = (frame) => frame.transform.match(/-?[\d.]+(?=px)/g).map(Number)

describe('growFrames', () => {
  it('frames exactly the card when closed, and the whole layer when open', async () => {
    vi.stubGlobal('getComputedStyle', () => ({ borderTopLeftRadius: '16px' }))
    const { growFrames } = await import('./radarSources')
    const layer = el(0, 0, 432, 970)
    const card = el(25, 411, 382, 230)
    const shown = (opening, at) => {
      const g = growFrames({ frame: layer, layer, card, full: layer, opening })
      let [x, y] = [0, 0], box = [0, 0, 432, 970]
      for (const frames of g.clips) {
        const [dx, dy] = move(frames[at]); x += dx; y += dy
        box = [Math.max(box[0], x), Math.max(box[1], y), Math.min(box[2], x + 432), Math.min(box[3], y + 970)]
      }
      const [dx, dy] = move(g.slide[at])
      return { box, map: [x + dx, y + dy] }
    }
    const closed = { box: [25, 411, 407, 641], map: [0, 41] } // the map's middle on the card's
    const open = { box: [0, 0, 432, 970], map: [0, 0] }
    expect(shown(true, 0)).toEqual(closed)
    expect(shown(true, 1)).toEqual(open)
    expect(shown(false, 0)).toEqual(open)
    expect(shown(false, 1)).toEqual(closed)
  })

  it('lands in the same place when a back swipe has shrunk and shifted the map', async () => {
    const { growFrames } = await import('./radarSources')
    const card = el(25, 411, 382, 230)
    const still = el(0, 0, 432, 970)
    // 90% about the middle, then 24px over.
    const swiped = { ...still, getBoundingClientRect: el(45.6, 48.5, 388.8, 873).getBoundingClientRect }
    const ends = (map) => {
      const g = growFrames({ frame: map, layer: map, card, full: map, opening: false })
      return [...g.clips, g.slide].flatMap((frames) => move(frames[1]))
    }
    const rest = ends(still)
    ends(swiped).forEach((at, i) => expect(at).toBeCloseTo(rest[i]))
  })
})
