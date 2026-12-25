import { describe, expect, it } from 'vitest'
import { weekInWords } from './weekInWords'

// Thursday to Wednesday. `wet` gives the weather code of each wet day, by its place in the week.
const week = (wet = {}, highs = [60, 60, 61, 60, 61, 60, 60], chance = 80) => ({
  time: ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30'],
  weather_code: highs.map((_, i) => wet[i] ?? 2),
  precipitation_probability_max: highs.map((_, i) => (wet[i] ? chance : 5)),
  temperature_2m_max: highs,
})
const say = (...args) => weekInWords(week(...args), 7, (f) => `${Math.round(f)}°`)

describe('weekInWords', () => {
  it('says when it is dry', () => {
    expect(say()).toBe('Dry all week. Highs from 60° to 61°.')
    expect(say({ 0: 63 })).toMatch(/^Dry from Friday on\./)
    expect(say({ 3: 63 }, undefined, 20)).toMatch(/^Dry all week\./)
  })
  it('names the wet days', () => {
    expect(say({ 3: 63 })).toMatch(/^Dry except for rain on Sunday\./)
    expect(say({ 0: 63, 3: 63 })).toMatch(/^Rain again on Sunday\./)
    expect(say({ 2: 63, 5: 63 })).toMatch(/^Rain on Saturday and Tuesday\./)
    expect(say({ 1: 63, 2: 63 })).toMatch(/^Rain from Friday to Saturday\./)
    expect(say({ 4: 63, 5: 63, 6: 63 })).toMatch(/^Dry until Monday, then rain\./)
    expect(say({ 1: 63, 3: 63, 5: 63 })).toMatch(/^Rain on and off from Friday to Tuesday\./)
    expect(say({ 1: 63, 2: 63, 3: 63, 4: 63, 5: 63 })).toMatch(/^Rain most days\./)
  })
  it('tells snow and storms from rain', () => {
    expect(say({ 3: 73 })).toMatch(/snow on Sunday/)
    expect(say({ 3: 95 })).toMatch(/storms on Sunday/)
    expect(say({ 2: 63, 3: 73 })).toMatch(/^Rain and snow from Saturday to Sunday\./)
  })
  it('says where the highs are heading', () => {
    expect(say({}, [74, 47, 49, 57, 63, 62, 58])).toMatch(/Warming to 63° by Monday\.$/)
    expect(say({}, [74, 70, 66, 57, 50, 52, 55])).toMatch(/Cooling to 50° by Monday\.$/)
  })
  it('needs a few days', () => expect(weekInWords({ time: ['2026-12-24'] }, 7, String)).toBe(''))
})
