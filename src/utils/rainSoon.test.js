import { describe, it, expect } from 'vitest'
import { rainSoon, waitSentence } from './rainSoon'

// Each amount is stamped at the end of its 15 minutes, so the first is for 8:00 to 8:15.
const times = ['08:15', '08:30', '08:45', '09:00', '09:15', '09:30', '09:45', '10:00', '10:15'].map(h => `2026-12-19T${h}`)
const NOW = '2026-12-19T08:00'
const run = (precipitation, code = 3) => rainSoon({
  minutely: { time: times, precipitation },
  current: { time: NOW, weather_code: code, temperature_2m: 56 },
  liveCode: code,
})

describe('rainSoon', () => {
  it('says when rain starts, peaks and eases', () => {
    const r = run([0, 0.015, 0.04, 0.09, 0.1, 0.07, 0.03, 0, 0])
    expect(r.sentence).toBe('Rain starts around 8:15 AM, heaviest near 9 AM, easing by 9:45 AM.')
    expect(r.wet).toBe(true)
    expect(r.bars).toHaveLength(8)
    expect(r.bars[0].label).toBe('Now')
    expect(r.bars[2].label).toBe('8:30 AM')
  })
  it('is dry when nothing is due', () => {
    const r = run([0, 0, 0, 0, 0, 0, 0, 0, 0])
    expect(r.sentence).toBe('No rain for the next 2 hours.')
    expect(r.wet).toBe(false)
  })
  it('says when rain falling now ends', () => {
    expect(run([0.03, 0.03, 0.02, 0, 0, 0, 0, 0, 0], 61).sentence).toBe('Rain now, ending around 8:45 AM.')
  })
  it('never says it ends while the bars show more', () => {
    expect(run([0.05, 0, 0, 0.02, 0, 0.02, 0.05, 0.04, 0], 61).sentence).toBe('Rain on and off for 2 hours.')
    expect(run([0.03, 0, 0.03, 0, 0.03, 0, 0, 0, 0], 61).sentence).toBe('Rain on and off until 9:15 AM.')
    // A later, heavier spell doesn't bring the end back.
    expect(run([0.02, 0, 0.02, 0.1, 0, 0.02, 0, 0, 0], 61).sentence).toBe('Rain on and off until 9:30 AM.')
    expect(run([0.03, 0, 0, 0, 0, 0.03, 0.03, 0, 0], 61).sentence).toBe('Rain now, stopping around 8:15 AM, more around 9:15 AM.')
    // Still on its way: no "easing by" with more behind it.
    expect(run([0, 0.04, 0, 0.03, 0, 0, 0, 0, 0]).sentence).toBe('Rain starts around 8:15 AM.')
  })
  it('says when it comes back, as the radar sees it letting up', () => {
    const r = rainSoon({
      minutely: { time: times, precipitation: [0.03, 0, 0, 0.03, 0, 0, 0, 0, 0] },
      current: { time: NOW, temperature_2m: 56 }, liveCode: 61, radarTrend: 'ending',
    })
    expect(r.sentence).toBe('Rain letting up, more around 8:45 AM.')
  })
  it('names it by the weather, not the temperature', () => {
    const kind = (liveCode, temperature_2m, due) => rainSoon({
      minutely: { time: times, precipitation: Array(9).fill(0.03) },
      hourly: due && { time: ['2026-12-19T08:00', '2026-12-19T09:00'], weather_code: [due, due] },
      current: { time: NOW, temperature_2m }, liveCode,
    }).sentence.split(' ')[0]
    expect(kind(63, 24)).toBe('Rain')
    expect(kind(66, 30)).toBe('Rain')
    expect(kind(73, 35)).toBe('Snow')
    // Dry now: the hour it's due in, then the temperature.
    expect(kind(3, 30, 61)).toBe('Rain')
    expect(kind(3, 35, 71)).toBe('Snow')
    expect(kind(3, 30)).toBe('Snow')
  })
  it('counts down to the start, never promising more time than there is', () => {
    const at = (r, hm) => waitSentence(r, `2026-12-19T${hm}`)
    const soon = run([0, 0, 0.02, 0.04, 0, 0, 0, 0, 0])
    expect(soon.starts).toBe('2026-12-19T08:30')
    expect(at(soon, '08:01')).toBe('Rain in about 25 min, easing by 9 AM.')
    expect(at(soon, '08:26')).toBe('Rain any minute now, easing by 9 AM.')
    expect(at(soon, '08:40')).toBe('Rain any minute now, easing by 9 AM.')
    // Long overdue without a newer forecast.
    expect(at(soon, '08:50')).toBe('Rain starts around 8:30 AM, easing by 9 AM.')
    const later = run([0, 0, 0, 0, 0, 0.04, 0.04, 0.04, 0.04])
    expect(at(later, '08:00')).toBe('Rain in about 1 hr 15 min.')
    expect(at(later, '08:10')).toBe('Rain in about 1 hr.')
  })
  it('has no countdown for rain falling now, or none', () => {
    for (const r of [run(Array(9).fill(0.03), 61), run(Array(9).fill(0))]) {
      expect(r.starts).toBeNull()
      expect(waitSentence(r, NOW)).toBe(r.sentence)
    }
  })
  it('warns of rain only the hourly forecast has', () => {
    const r = rainSoon({
      minutely: { time: times, precipitation: Array(9).fill(0) },
      hourly: { time: ['2026-12-19T08:00', '2026-12-19T09:00'], weather_code: [3, 61], precipitation_probability: [20, 80] },
      current: { time: NOW, temperature_2m: 56 }, liveCode: 3,
    })
    expect(r).toMatchObject({ wet: false, snow: false, likely: { at: '2026-12-19T09:00', noun: 'rain' }, sentence: 'Dry for now, rain likely around 9 AM.' })
  })
  it('expects rain due this very step, without saying it is here', () => {
    expect(run([0.03, 0.03, 0, 0, 0, 0, 0, 0, 0]).sentence).toBe('Rain any minute now, easing by 8:30 AM.')
  })
  it('notes a later peak in rain falling now', () => {
    expect(run([0.03, 0.05, 0.1, 0.06, 0.04, 0.03, 0.03, 0.02, 0.02], 61).sentence).toBe('Rain now, heaviest near 8:30 AM.')
  })
  it('says when rain turns to snow, and snow to rain', () => {
    const at = (precipitation, liveCode, codes) => rainSoon({
      minutely: { time: times, precipitation },
      hourly: { time: ['2026-12-19T08:00', '2026-12-19T09:00', '2026-12-19T10:00'], weather_code: codes },
      current: { time: NOW, temperature_2m: 34 }, liveCode,
    })
    const all = Array(9).fill(0.03)
    const r = at(all, 61, [61, 73, 73])
    expect(r.sentence).toBe('Rain now, turning to snow around 9 AM.')
    expect(r.snow).toBe(false)
    expect(r.bars.map(b => b.snow)).toEqual([false, false, false, false, true, true, true, true])
    expect(at(all, 73, [73, 61, 61]).sentence).toBe('Snow now, turning to rain around 9 AM.')
    // What's falling now outranks the forecast for this hour, but not for the next.
    expect(at(all, 61, [73, 73, 73]).sentence).toBe('Rain now, turning to snow around 9 AM.')
    expect(at(all, 61, [61, 61, 61]).sentence).toBe('Rain for the next 2 hours.')
    expect(at([0.03, 0.03, 0.03, 0.03, 0.05, 0.03, 0, 0, 0], 61, [61, 73, 73]).sentence).toBe('Rain now, turning to snow around 9 AM, ending around 9:30 AM.')
    // Over before the colder hour: no change to speak of.
    expect(at([0.03, 0.03, 0, 0, 0, 0, 0, 0, 0], 61, [61, 73, 73]).sentence).toBe('Rain now, ending around 8:30 AM.')
    expect(at([0.03, 0, 0, 0, 0, 0.03, 0.03, 0, 0], 61, [61, 73, 73]).sentence).toBe('Rain now, stopping around 8:15 AM, snow around 9:15 AM.')
    expect(at([0, 0, 0.03, 0.03, 0.03, 0.03, 0, 0, 0], 3, [61, 73, 73]).sentence).toBe('Rain starts around 8:30 AM, turning to snow around 9 AM, easing by 9:30 AM.')
  })
})
