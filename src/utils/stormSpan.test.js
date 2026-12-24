import { describe, expect, it } from 'vitest'
import { waitWords } from './stormBrief'
import { phaseAt, spanStatus, stormSpan } from './stormSpan'

// Hourly from midnight Monday December 21, 2026.
const iso = (i) => new Date(Date.UTC(2026, 11, 21, i)).toISOString().slice(0, 16)
const hour = (i, over = {}) => ({ i, time: iso(i), rain: 0, snow: 0, gust: 10, thunder: false, freezing: false, ...over })
const brief = (over, from = 30, to = 60, rest = {}) => ({
  onset: iso(34), open: false,
  hours: Array.from({ length: to - from + 1 }, (_, k) => hour(from + k, over(from + k))), ...rest,
})
const between = (i, a, b) => i >= a && i <= b
const mix = (kinds, from, to) => ({ kinds, from: iso(from), to: iso(to) })

describe('stormSpan', () => {
  // Rain from 10 AM Tuesday that turns to snow at 5 PM, with a windy stretch.
  const turning = brief((i) => ({ rain: between(i, 34, 40) ? 0.3 : 0, snow: between(i, 41, 48) ? 0.4 : 0, gust: between(i, 36, 39) ? 48 : 12 }))

  it('starts when the headline does and ends when the last of it does', () => {
    const span = stormSpan(turning)
    expect(span).toMatchObject({ from: iso(34), to: iso(48), open: false })
    expect(span.mixes).toEqual([mix(['rain'], 34, 40), mix(['snow'], 40, 48)])
  })

  it('keeps light snow to its end when the hours are labeled snow', () => {
    const span = stormSpan(brief((i) => ({ snow: between(i, 35, 37) ? 0.2 : between(i, 38, 44) ? 0.02 : 0, snowing: between(i, 35, 44) })))
    expect(span.mixes).toEqual([mix(['snow'], 34, 44)])
  })

  it('shows two kinds at once as both', () => {
    const span = stormSpan(brief((i) => ({ rain: between(i, 34, 44) ? 0.2 : 0, snow: between(i, 34, 40) ? 0.4 : 0 })))
    expect(span.mixes).toEqual([mix(['snow', 'rain'], 34, 40), mix(['rain'], 40, 44)])
  })

  it('gives each hour a height: tallest at the worst, faint but there for a trace, none in a lull', () => {
    // Amounts are stamped at the end of their hour, so 36's fell from 35.
    const fell = { 34: 0.02, 35: 0.05, 36: 0.6, 37: 0.2, 43: 0.4 }
    const span = stormSpan({ ...brief((i) => ({ rain: fell[i] ?? 0 })), kind: 'rain', worst: { from: iso(35), to: iso(36) } })
    const heights = span.levels.map((l) => l.height)
    expect(heights).toHaveLength(9)
    expect(heights[1]).toBe(1)
    expect(heights[0]).toBeGreaterThan(0.1)
    expect(heights[0]).toBeLessThan(heights[2])
    expect(heights[4]).toBe(0)
    // A lone wet hour is as tall as it is hard.
    expect(heights[8]).toBeGreaterThan(heights[2])
  })

  it('follows light rain to its end, but does not begin a spell with it', () => {
    const fell = (i) => (between(i, 35, 40) ? 0.2 : between(i, 41, 43) ? 0.008 : 0)
    expect(stormSpan(brief((i) => ({ rain: fell(i) }))).to).toBe(iso(43))
    expect(stormSpan(brief((i) => ({ rain: fell(i) || (i === 50 ? 0.008 : 0) }))).to).toBe(iso(43))
  })

  it('draws six-hour blocks without steps, with the hardest hour still the top', () => {
    const blocks = [0.03, 0.12, 0.18, 0.09, 0.03]
    const b = brief((i) => (between(i, 35, 64) ? { rain: blocks[Math.floor((i - 35) / 6)] + (i === 50 ? 0.03 : 0) } : {}), 30, 70)
    const { levels } = stormSpan({ ...b, kind: 'rain', peak: { time: iso(50) }, worst: { from: iso(46), to: iso(52) } })
    const drawn = levels.map((l) => l.drawn)
    const jump = (row) => Math.max(...row.slice(1).map((v, i) => Math.abs(v - row[i])))
    expect(drawn.indexOf(Math.max(...drawn))).toBe(15) // from 49 to 50
    expect(jump(drawn)).toBeLessThan(jump(levels.map((l) => l.height)) / 2)
  })

  it('splits an hour between rain and snow by the water in each', () => {
    // 0.7 in of snow is 0.1 in of water, against 0.3 in of rain.
    const span = stormSpan({ ...brief((i) => (between(i, 35, 37) ? { rain: 0.3, snow: 0.7 } : {})), kind: 'snow' })
    expect(span.levels[0].parts.rain).toBeCloseTo(0.75)
    expect(span.levels[0].parts.snow).toBeCloseTo(0.25)
    // Thunder has no water of its own.
    const storm = stormSpan({ ...brief((i) => (between(i, 34, 37) ? { rain: 0.3, thunder: true } : {})), kind: 'thunder' })
    expect(storm.levels[0].parts).toEqual({ thunder: 0.5, rain: 0.5 })
  })

  it('has its tallest hour in the heaviest phase, not after it', () => {
    // Raining already, with the heavy hour stamped 35.
    const span = stormSpan({ ...brief((i) => ({ rain: { 35: 0.4, 36: 0.03 }[i] ?? 0 })), kind: 'rain', worst: { from: iso(34), to: iso(35) } })
    expect(span.levels[0].height).toBe(1)
    expect(span.phases[0]).toMatchObject({ name: 'Heaviest', from: iso(34), to: iso(35) })
    expect(span.to).toBe(iso(36))
  })

  it('lets nothing after the worst stand taller than it', () => {
    const span = stormSpan({ ...turning, kind: 'snow', worst: { from: iso(41), to: iso(43) } })
    expect(Math.max(...span.levels.map((l) => l.height))).toBe(1)
    expect(span.levels[6].height).toBe(1)
  })

  it('gives wind the bar only when nothing falls', () => {
    expect(stormSpan(brief((i) => ({ gust: between(i, 34, 39) ? 48 : 12 }))).mixes).toEqual([mix(['wind'], 34, 40)])
  })

  it('splits into building, heaviest and easing, and knows which it is in', () => {
    const span = stormSpan({ ...turning, worst: { from: iso(38), to: iso(42) } })
    expect(span.phases.map((p) => [p.name, p.from, p.to])).toEqual([['Building', iso(34), iso(38)], ['Heaviest', iso(38), iso(42)], ['Easing', iso(42), iso(48)]])
    expect([30, 35, 38, 42, 48].map((i) => phaseAt(span, iso(i))?.name)).toEqual([undefined, 'Building', 'Heaviest', 'Easing', undefined])
  })

  it('drops a phase there is no time for, and gives a momentary peak an hour', () => {
    const names = (worst) => stormSpan({ ...turning, worst }).phases.map((p) => p.name)
    expect(names({ from: iso(30), to: iso(40) })).toEqual(['Heaviest', 'Easing'])
    expect(names({ from: iso(48), to: iso(48) })).toEqual(['Building', 'Heaviest'])
    expect(names({ from: iso(34), to: iso(48) })).toEqual([null])
    expect(names(null)).toEqual([null])
  })

  it('counts down to the start, then to the end', () => {
    const span = stormSpan(turning)
    expect(spanStatus(span, iso(2))).toEqual({ said: 'Starts in 1 day 8 hr', past: 0 })
    expect(spanStatus(span, iso(41))).toEqual({ said: 'Ends in 7 hr', past: 0.5 })
    expect(spanStatus(span, iso(49)).said).toBe('Winding down')
  })

  it('shows a short lull as part of the storm and a long one as a gap', () => {
    const wet = (a, b, c, d) => brief((i) => ({ rain: between(i, a, b) || between(i, c, d) ? 0.2 : 0 }))
    expect(stormSpan(wet(34, 38, 40, 44)).mixes).toEqual([mix(['rain'], 34, 44)])
    expect(stormSpan(wet(34, 38, 46, 50)).mixes).toEqual([mix(['rain'], 34, 38), mix([], 38, 45), mix(['rain'], 45, 50)])
  })

  it('gives no end when the forecast runs out first', () => {
    const span = stormSpan(brief((i) => ({ rain: i >= 34 ? 0.2 : 0 }), 30, 60, { open: true }))
    expect(span.open).toBe(true)
    expect(spanStatus(span, iso(40)).said).toBe('Under way')
  })

  it('takes an alert\'s own hours when the forecast has nothing to time', () => {
    const b = brief(() => ({}), 30, 60, { onset: null, alertFrom: iso(30), alertTo: iso(40) })
    expect(stormSpan(b)).toMatchObject({ from: iso(30), to: iso(40), mixes: [] })
    expect(stormSpan({ ...b, alertFrom: null })).toBeNull()
  })
})

describe('waitWords', () => {
  it('counts days and hours', () => {
    expect(waitWords(42)).toBe('40 min')
    expect(waitWords(14 * 60)).toBe('14 hr')
    expect(waitWords(38 * 60)).toBe('1 day 14 hr')
    expect(waitWords(48 * 60)).toBe('2 days')
  })
})
