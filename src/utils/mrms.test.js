import { describe, it, expect } from 'vitest'
import { liveMrmsFrames, mrmsImageUrl, parseLiveTimes, precipTypeUrl } from './mrms'

const at = (hm) => Date.parse(`2026-12-23T${hm}:00Z`)

describe('live MRMS', () => {
  it('reads the sweep times out of the listing', () => {
    const xml = '<Dimension name="time" default="x" units="ISO8601">2026-12-23T17:52:00.000Z,2026-12-23T17:54:00.000Z\n</Dimension>'
    expect(parseLiveTimes(xml)).toEqual([at('17:52'), at('17:54')])
    expect(parseLiveTimes('<ServiceException/>')).toEqual([])
  })

  it('keeps the newest sweep and one for every 6 minutes before it', () => {
    const times = ['17:40', '17:42', '17:44', '17:46', '17:48', '17:50'].map(at)
    expect(liveMrmsFrames(times, at('17:52')).map((f) => f.time * 1000)).toEqual([at('17:40'), at('17:46'), at('17:50')])
  })

  it('leaves a stalled server to the fallback', () => {
    expect(liveMrmsFrames([at('17:00')], at('17:30'))).toEqual([])
    expect(liveMrmsFrames([], at('17:30'))).toEqual([])
  })

  it('asks the server a frame came from', () => {
    const bbox = [0, 1, 2, 3]
    expect(mrmsImageUrl({ bbox, size: 256, range: `live,${at('17:54')}` })).toMatch(/opengeo.*TIME=2026-12-23T17%3A54/)
    expect(mrmsImageUrl({ bbox, size: 256, range: '5,9' })).toMatch(/mapservices.*time=5%2C9/)
  })
})

describe('type map', () => {
  it('covers the tile, ten minutes at a time, and only the lower 48', () => {
    const at = Date.UTC(2026, 11, 26, 3, 36)
    const url = new URL(precipTypeUrl(6, 18, 24, at))
    expect(url.searchParams.get('TIME')).toBe('2026-12-26T03:30:00.000Z')
    const [w, s, e, n] = url.searchParams.get('BBOX').split(',').map(Number)
    expect(e - w).toBeCloseTo(n - s, 3)
    expect(precipTypeUrl(6, 18, 24, at + 60000)).toBe(url.href)
    expect(precipTypeUrl(6, 33, 21, at)).toBe(null)
  })
})
