// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

vi.mock('./windowReach', () => ({ tilesOnMap: (layer) => Object.values(layer._tiles) }))
const { nearestLeft, scrubFrames } = await import('./scrubFrames')

const layer = (pictures, kind = 'a') => ({
  ...scrubFrames,
  _kind: kind, _map: {}, _upZoom: 8, _tileZoom: 8,
  _tiles: Object.fromEntries([0, 1].map((x) => [x, { coords: { x }, el: { _own: `own${x}`, shows: `own${x}` } }])),
  _wrapCoords: (c) => c,
  _picture: ({ x }) => pictures[x],
  _paint(el, picture) { el.shows = picture },
})
const shows = (l) => Object.values(l._tiles).map((t) => t.el.shows)

describe('scrubbing radar frames', () => {
  it('draws another frame, then its own again', () => {
    const l = layer([])
    expect(l.showAs(layer(['b0', null]))).toBe(true)
    expect(shows(l)).toEqual(['b0', null])
    expect(l.showAs(l)).toBe(true)
    expect(shows(l)).toEqual(['own0', 'own1'])
  })

  it('never draws part of a frame, or one with other tiles', () => {
    const l = layer([])
    expect(l.showAs(layer(['b0', undefined]))).toBe(false)
    expect(l.showAs(layer(['b0', 'b1'], 'b'))).toBe(false)
    expect(shows(l)).toEqual(['own0', 'own1'])
  })

  it('keeps a tile that arrives meanwhile for later', () => {
    const l = layer([])
    l.showAs(layer(['b0', 'b1']))
    l._put(l._tiles[0].el, { x: 0 }, 'new0')
    expect(shows(l)).toEqual(['b0', 'b1'])
    l.showAs(l)
    expect(shows(l)).toEqual(['new0', 'own1'])
  })

  it('loads the frames nearest the finger first', () => {
    expect(nearestLeft(new Set([0, 4, 9]), 8)).toBe(9)
    expect(nearestLeft(new Set(), 8)).toBe(null)
  })
})
