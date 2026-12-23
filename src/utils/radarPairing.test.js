import { describe, expect, it } from 'vitest'
import { drawnSrc, drawnTime, pairAutoFrames } from './radarPairing'

const min = (m) => 1_800_000_000 + m * 60
const scan = (m) => ({ key: `n${m}`, src: 'nexrad', site: 'DOX', time: min(m) })
const mosaic = (m) => ({ key: `m${m}`, src: 'mrms', time: min(m), range: `r${m}` })

describe('pairAutoFrames', () => {
  it('pairs each scan with the nearest mosaic', () => {
    const out = pairAutoFrames([scan(0), scan(9)], [mosaic(1), mosaic(7), mosaic(13)])
    expect(out.map(f => f.range)).toEqual(['r1', 'r7'])
  })

  it('gives scans newer than every mosaic the latest one', () => {
    const [f] = pairAutoFrames([scan(17)], [mosaic(-6), mosaic(0)])
    expect(f.range).toBe('r0')
    expect(drawnSrc(f, false)).toBe('mrms')
    expect(drawnTime(f, false)).toBe(min(0))
    expect(drawnTime(f, true)).toBe(min(17))
  })

  it('keeps the shorter reach across a gap in the mosaics, and drops a stale latest', () => {
    expect(pairAutoFrames([scan(15)], [mosaic(0), mosaic(30)])[0].range).toBeNull()
    expect(pairAutoFrames([scan(40)], [mosaic(0)])[0].range).toBeNull()
  })

  it('falls back to the station with no mosaics', () => {
    const [f] = pairAutoFrames([scan(0)], [])
    expect(drawnSrc(f, false)).toBe('nexrad')
    expect(drawnTime(f, false)).toBe(min(0))
  })
})
