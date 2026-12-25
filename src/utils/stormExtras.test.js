import { describe, expect, it } from 'vitest'
import { nearStorm, nearWords } from './nearStorm'
import { outageRisk, outageWhy } from './outageRisk'
import { noteBefore, stormChange } from './stormChange'
import { stormReady } from './stormReady'

const H = 3600000
const iso = (i) => new Date(Date.UTC(2026, 11, 25, i)).toISOString().slice(0, 16)
const units = { precip: 'in', wind: 'mph', visibility: 'mi' }

function brief(kind, hour, more = {}) {
  const hours = Array.from({ length: 12 }, (_, k) => ({ i: k, time: iso(k + 10), rain: 0, snow: 0, gust: 10, thunder: false, freezing: false, ...hour }))
  return { kind, hours, phase: 'ahead', onset: iso(12), severity: 50, event: '', official: null, ...more }
}
const risk = (b, temp = 32, nowIso = iso(8)) => outageRisk({ brief: b, hourly: { temperature_2m: Array(12).fill(temp) }, latitude: 39, nowIso })

describe('outageRisk', () => {
  it('has nothing to say for a calm rain', () => expect(risk(brief('rain', { rain: 0.05, gust: 20 }))).toBeNull())
  it('goes up with the wind', () => {
    expect([38, 47, 60, 80].map((gust) => risk(brief('wind', { gust })).level)).toEqual([0, 1, 2, 3])
  })
  it('counts leaves on the trees', () => {
    const b = brief('wind', { gust: 41 })
    expect(risk(b).level).toBe(0)
    expect(risk(b, 70, '2026-07-01T08:00').level).toBe(1)
  })
  it('puts wet snow over dry', () => {
    const b = brief('snow', { snow: 0.8 })
    expect(risk(b, 32).level).toBeGreaterThan(risk(b, 15)?.level ?? -1)
  })
  it('adds wind to ice', () => {
    const still = risk(brief('ice', { rain: 0.04, freezing: true }))
    const windy = risk(brief('ice', { rain: 0.04, freezing: true, gust: 48 }))
    expect(windy.score).toBeGreaterThan(still.score)
    expect(outageWhy(windy, units)).toMatch(/^About 0\.34 in of ice and gusts to 48 mph$/)
  })
  it('takes the official ice over its own', () => {
    expect(risk(brief('ice', { rain: 0.01, freezing: true }, { official: { value: { lo: 0.25, hi: 0.75 } } })).level).toBe(3)
  })
  it('leaves out wind that has been and gone', () => {
    const b = brief('wind', { gust: 60 })
    expect(risk(b, 32, iso(30))).toBeNull()
  })
})

describe('stormReady', () => {
  it('is for a serious storm still to come', () => {
    const b = brief('snow', { snow: 1 }, { severity: 70 })
    expect(stormReady(b, null, iso(8))).toMatchObject({ by: iso(12), steps: { length: 2 } })
    expect(stormReady(b, { level: 1 }, iso(8)).steps[0][0]).toBe('Charge your phone')
    expect(stormReady({ ...b, phase: 'now' }, { level: 3 }, iso(13))).toBeNull()
    expect(stormReady({ ...b, severity: 40 }, { level: 0 }, iso(8))).toBeNull()
  })
})

describe('stormChange', () => {
  const note = (hour, more) => ({ at: hour * H, iso: iso(hour), source: 'auto', kind: 'snow', from: iso(30), to: iso(40), total: 2, range: null, gust: null, ...more })
  it('says what moved', () => {
    expect(stormChange(note(8), note(14, { total: 4, from: iso(33) }), units)).toEqual({ since: 'Since 8 AM', what: 'Up from 2.0 in, starts 3 hours later' })
    expect(stormChange(note(8), note(26, { total: 0.5 }), units)).toEqual({ since: 'Since yesterday', what: 'Down from 2.0 in' })
  })
  it('keeps quiet about little', () => expect(stormChange(note(8), note(14, { total: 2.4, from: iso(31) }), units)).toBeNull())
  it('never holds an official amount against a model’s', () => {
    expect(stormChange(note(8), note(14, { range: { lo: 6, hi: 10 } }), units)).toBeNull()
    expect(stormChange(note(8, { range: { lo: 3, hi: 5 } }), note(14, { range: { lo: 6, hi: 10 } }), units).what.replace(/\u00a0/g, ' ')).toBe('Up from 3 to 5 in')
  })
  it('only goes by the same storm and source, hours ago', () => {
    const is = note(14)
    expect(noteBefore([note(8)], is)).toBeTruthy()
    expect(noteBefore([note(13)], is)).toBeNull()
    expect(noteBefore([note(8, { source: 'gfs' }), note(8, { kind: 'rain' }), note(8, { from: iso(60) })], is)).toBeNull()
  })
})

describe('nearStorm', () => {
  const here = { latitude: 39, longitude: -77 }
  const west = (deg, more) => ({ lat: 39, lon: -77 - deg, toward: 90, kt: 30, time: 1000, ...more })
  it('says how far, which way and where to', () => {
    const s = nearStorm([west(0.3)], here, 1000)
    expect(nearWords(s, units)).toEqual({ where: '16 mi west', course: 'Heading toward you' })
    expect(nearWords(nearStorm([west(0.3, { toward: 270 })], here, 1000), { visibility: 'km' })).toEqual({ where: '26 km west', course: 'Moving away' })
  })
  it('puts one on its way here before a closer one that is leaving', () => {
    expect(nearStorm([west(0.2, { toward: 270 }), west(0.4)], here, 1000).course).toBe('coming')
  })
  it('moves a storm on from when the radar saw it', () => {
    expect(nearStorm([west(0.4)], here, 1600).km).toBeLessThan(nearStorm([west(0.4)], here, 1000).km)
  })
  it('drops old and far ones', () => {
    expect(nearStorm([west(0.3)], here, 1000 + 1500)).toBeNull()
    expect(nearStorm([west(3)], here, 1000)).toBeNull()
  })
})
