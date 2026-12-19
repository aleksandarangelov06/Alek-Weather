import { describe, it, expect } from 'vitest'
import { rainSoon } from './rainSoon'

const times = ['08:00', '08:15', '08:30', '08:45', '09:00', '09:15', '09:30', '09:45', '10:00'].map(h => `2026-12-19T${h}`)
const run = (precipitation, code = 3) => rainSoon({
  minutely: { time: times, precipitation },
  current: { time: times[0], weather_code: code, temperature_2m: 56 },
  liveCode: code,
})

describe('rainSoon', () => {
  it('says when rain starts, peaks and eases', () => {
    const r = run([0, 0.015, 0.04, 0.09, 0.1, 0.07, 0.03, 0, 0])
    expect(r.sentence).toBe('Rain starts around 8:15, heaviest near 9, easing by 9:45.')
    expect(r.wet).toBe(true)
    expect(r.bars).toHaveLength(8)
    expect(r.bars[0].label).toBe('Now')
    expect(r.bars[2].label).toBe('8:30')
  })
  it('is dry when nothing is due', () => {
    const r = run([0, 0, 0, 0, 0, 0, 0, 0, 0])
    expect(r.sentence).toBe('No rain for the next 2 hours.')
    expect(r.wet).toBe(false)
  })
  it('says when rain falling now ends', () => {
    expect(run([0.03, 0.03, 0.02, 0, 0, 0, 0, 0, 0], 61).sentence).toBe('Rain now, ending around 8:45.')
  })
  it('notes a later peak in rain falling now', () => {
    expect(run([0.03, 0.05, 0.1, 0.06, 0.04, 0.03, 0.03, 0.02, 0.02], 61).sentence).toBe('Rain now, heaviest near 8:30.')
  })
})
