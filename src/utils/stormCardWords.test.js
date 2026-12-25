import { describe, expect, it } from 'vitest'
import { stormCardWords } from './stormCardWords'
import { stormSpan } from './stormSpan'

// Hourly from midnight Monday December 21, 2026.
const iso = (i) => new Date(Date.UTC(2026, 11, 21, i)).toISOString().slice(0, 16)
// Rain from 8 PM to 3 AM, at its worst from 10 PM for `long` hours.
const storm = (over = {}, long = 2) => ({
  phase: 'now', kind: 'thunder', severity: 70, event: '', open: false,
  onset: iso(20), end: iso(27), ease: iso(25), worst: { from: iso(22), to: iso(22 + long) },
  hours: Array.from({ length: 15 }, (_, k) => ({
    time: iso(18 + k), rain: k >= 2 && k <= 9 ? 0.2 : 0, snow: 0, gust: 10, thunder: false, freezing: false,
  })),
  ...over,
})
const said = (b, at) => {
  const { say, more } = stormCardWords(b, stormSpan(b), iso(at))
  return [say, more].map((s) => s.replace(/\u00a0/g, ' '))
}

describe('stormCardWords', () => {
  it('says when it starts and when it is worst before it gets here', () => {
    expect(said(storm({ phase: 'ahead' }), 15)).toEqual(['Thunderstorms start around 8 PM', 'Worst around 11 PM'])
  })

  it('follows the storm through its worst to its end', () => {
    expect(said(storm(), 21)).toEqual(['Thunderstorms worst around 11 PM', 'Easing by 12 AM'])
    expect(said(storm(), 23)).toEqual(['Thunderstorms at their worst now', 'Easing by 12 AM'])
    expect(said(storm(), 25)).toEqual(['Thunderstorms easing now', 'Over by 3 AM'])
    expect(said(storm(), 28)).toEqual(['Thunderstorms winding down', ''])
  })

  it('gives both ends of a long peak', () => {
    expect(said(storm({}, 4), 21)[0]).toBe('Thunderstorms worst 10 PM to 2 AM')
  })

  it('names the hardest hour when the worst of it goes on and on', () => {
    // Rain from 5 PM to 4 AM two days on, "worst" for a whole day, hardest from 4 PM.
    const wet = Array.from({ length: 40 }, (_, k) => ({
      time: iso(15 + k), rain: k < 2 || k > 37 ? 0 : k === 26 ? 0.6 : 0.2, snow: 0, gust: 10, thunder: false, freezing: false,
    }))
    const b = storm({ phase: 'ahead', kind: 'rain', onset: iso(17), end: iso(52), ease: iso(48), worst: { from: iso(22), to: iso(46) }, hours: wet, peak: wet[26] })
    expect(said(b, 11)).toEqual(['Heavy rain starts around 5 PM', 'Heaviest around 4 PM Tue'])
    const now = { ...b, phase: 'now' }
    expect(said(now, 40)[0]).toBe('Heavy rain at its heaviest now')
    // Past the hardest hour, with hours of it still to come.
    expect(said(now, 43)[0]).toBe('Heavy rain until about midnight')
  })

  it('never says a storm is easing under a warning for right here', () => {
    expect(said(storm({ phase: 'act', event: 'Tornado Warning' }), 25)).toEqual(['Dangerous storm now', 'Over by 3 AM'])
  })

  it('goes by the alert when the forecast has no storm to time', () => {
    const watch = { phase: 'alert', onset: null, worst: null, event: 'Tornado Watch', alertFrom: iso(18), alertTo: iso(26) }
    expect(said(storm(watch), 20)).toEqual(['Thunderstorms possible until 2 AM', ''])
    expect(said(storm(watch), 16)[0]).toBe('Thunderstorms possible from 6 PM')
  })
})
