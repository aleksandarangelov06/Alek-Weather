import { describe, expect, it } from 'vitest'
import { waitWords } from './stormBrief'
import { laneWords, spanStatus, stormSpan } from './stormSpan'

// Hourly from midnight Monday December 21, 2026.
const iso = (i) => new Date(Date.UTC(2026, 11, 21, i)).toISOString().slice(0, 16)
const hour = (i, over = {}) => ({ i, time: iso(i), rain: 0, snow: 0, gust: 10, thunder: false, freezing: false, ...over })
const brief = (over, from = 30, to = 60, rest = {}) => ({
  onset: iso(34), open: false,
  hours: Array.from({ length: to - from + 1 }, (_, k) => hour(from + k, over(from + k))), ...rest,
})
const between = (i, a, b) => i >= a && i <= b
const words = (span, nowIso) => span.lanes.map((l) => [l.kind, laneWords(l, span, nowIso)])

describe('stormSpan', () => {
  // Rain from 10 AM Tuesday that turns to snow at 5 PM, with a windy stretch.
  const turning = brief((i) => ({ rain: between(i, 34, 40) ? 0.3 : 0, snow: between(i, 41, 48) ? 0.4 : 0, gust: between(i, 36, 39) ? 48 : 12 }))

  it('starts when the headline does and ends when the last of it does', () => {
    const span = stormSpan(turning)
    expect(span).toMatchObject({ from: iso(34), to: iso(48), open: false })
    expect(span.parts).toEqual([{ kind: 'rain', hours: 7 }, { kind: 'snow', hours: 7 }])
  })

  it('says what comes when, in the order it comes', () => {
    const span = stormSpan(turning)
    expect(words(span, iso(20))).toEqual([
      ['rain', ['10 AM to 4 PM Tue']],
      ['wind', ['12 PM to 4 PM Tue']],
      ['snow', ['5 PM Tue to 12 AM Wed']],
    ])
    expect(words(span, iso(38))).toEqual([['rain', ['Until 4 PM today']], ['wind', ['Until 4 PM today']], ['snow', ['5 PM today to 12 AM Wed']]])
    expect(words(span, iso(44))[0]).toEqual(['rain', ['Over']])
  })

  it('counts down to the start, then to the end', () => {
    const span = stormSpan(turning)
    expect(spanStatus(span, iso(2))).toEqual({ said: 'Starts in 1 day 8 hr', past: 0 })
    expect(spanStatus(span, iso(41))).toEqual({ said: 'Ends in 7 hr', past: 0.5 })
    expect(spanStatus(span, iso(49)).said).toBe('Winding down')
  })

  it('shows a short lull as part of the storm and a long one as a gap', () => {
    const wet = (a, b, c, d) => brief((i) => ({ rain: between(i, a, b) || between(i, c, d) ? 0.2 : 0 }))
    expect(stormSpan(wet(34, 38, 40, 44)).parts).toEqual([{ kind: 'rain', hours: 10 }])
    expect(stormSpan(wet(34, 38, 46, 50)).parts).toEqual([{ kind: 'rain', hours: 4 }, { kind: null, hours: 8 }, { kind: 'rain', hours: 4 }])
  })

  it('gives no end when the forecast runs out first', () => {
    const span = stormSpan(brief((i) => ({ rain: i >= 34 ? 0.2 : 0 }), 30, 60, { open: true }))
    expect(span.open).toBe(true)
    expect(spanStatus(span, iso(40)).said).toBe('Under way')
    expect(words(span, iso(20))).toEqual([['rain', ['From 10 AM Tue']]])
    expect(words(span, iso(40))).toEqual([['rain', ['Now']]])
  })

  it('takes an alert\'s own hours when the forecast has nothing to time', () => {
    const b = brief(() => ({}), 30, 60, { onset: null, alertFrom: iso(30), alertTo: iso(40) })
    expect(stormSpan(b)).toMatchObject({ from: iso(30), to: iso(40), lanes: [] })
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
