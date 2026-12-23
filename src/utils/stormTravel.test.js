import { describe, expect, it } from 'vitest'
import { stormTravel, travelLead } from './stormTravel'
import { stormSteps } from './stormSteps'

// Hourly from midnight Tuesday December 22, 2026.
const iso = (i) => new Date(Date.UTC(2026, 11, 22, i)).toISOString().slice(0, 16)
function hourly({ snow = {}, rain = {}, gusts = {}, vis = {}, codes = {}, temp = 28, n = 60 }) {
  const row = (map, base) => Array.from({ length: n }, (_, i) => map[i] ?? base)
  return {
    time: Array.from({ length: n }, (_, i) => iso(i)),
    snowfall: row(snow, 0), precipitation: Array.from({ length: n }, (_, i) => rain[i] ?? (snow[i] ?? 0) / 10),
    wind_gusts_10m: row(gusts, 10), visibility: row(vis, 16000), weather_code: row(codes, 3), temperature_2m: row({}, temp),
  }
}
const read = (h, start = 12, end = 54) => stormTravel({ hourly: hourly(h), start, end })
const lead = (h, start = 12) => travelLead(read(h, start), iso(start))

describe('stormTravel', () => {
  const night = { snow: { 22: 0.1, 23: 6.3, 24: 1.6, 25: 1.4, 26: 0.9, 27: 0.7, 28: 0.4 }, vis: { 23: 965, 24: 1200, 25: 1300 } }

  it('says when to go and when not to', () => {
    const rows = read(night)
    expect(rows[0]).toEqual({ level: 0, from: iso(12), to: iso(22), hours: 10 })
    expect(rows[1].level).toBe(3)
    expect(lead(night)).toMatch(/^Avoid travel from 10 PM tonight to [23] AM Wednesday\.$/)
    expect(rows.reduce((sum, r) => sum + r.hours, 0)).toBe(42)
  })

  it('rates an hour the same however far off it is', () => {
    const at = (start) => read({ ...night, vis: { ...night.vis, 28: 1290 } }, start).find((r) => r.level === 3).to
    expect(at(12)).toBe(at(26))
  })

  it('counts very heavy snow as reason enough, whatever the visibility', () => {
    const worst = (vis) => read({ ...night, vis }).find((r) => r.level === 3)
    expect(worst({})).toMatchObject({ from: iso(22), to: iso(27) })
    expect(worst({ 26: 1500, 27: 1700 })).toMatchObject({ from: iso(22), to: iso(27) })
  })

  it('is empty when nothing gets in the way', () => {
    expect(read({ rain: { 20: 0.05 } })).toBeNull()
  })

  it('never smooths a bad hour into a good stretch', () => {
    const rows = read({ codes: { 20: 99 }, temp: 70 })
    expect(rows.map((r) => r.level)).toEqual([0, 3, 0])
    expect(rows[1]).toMatchObject({ from: iso(20), to: iso(21) })
  })

  it('keeps an hour on the way down as its own', () => {
    // Heavy for two hours, then an hour merely difficult.
    const rows = read({ snow: { 21: 0.8, 22: 0.8, 23: 0.35 } })
    expect(rows[1]).toMatchObject({ level: 3, from: iso(20), to: iso(22) })
    expect(rows[2]).toMatchObject({ level: 2, from: iso(22), to: iso(23) })
  })

  it('folds a short lull into the storm around it', () => {
    const rows = read({ codes: { 20: 95, 22: 95 }, temp: 70 })
    expect(rows.map((r) => r.level)).toEqual([0, 2, 0])
  })

  it('stays wary of ice after the freezing rain stops, until it warms', () => {
    const ice = { codes: { 20: 66 }, rain: { 21: 0.05 } }
    expect(read({ ...ice, temp: 28 })[2]).toMatchObject({ level: 2 })
    expect(read({ ...ice, temp: 40 })[2].level).toBe(0)
  })

  it('names the worst of it, wherever it falls', () => {
    const gusts = (from, to, v) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [from + i, v]))
    expect(lead({ gusts: gusts(12, 16, 50) })).toBe('Difficult until 5 PM today.')
    expect(lead({ gusts: gusts(40, 59, 50) })).toBe('Difficult from 3 PM Wednesday on.')
    expect(lead({ gusts: gusts(0, 59, 36) })).toBe('Take care all the way through.')
    expect(lead({ gusts: { ...gusts(20, 22, 50), ...gusts(34, 36, 50) } })).toBe('Difficult from 7 PM to 11 PM tonight, and again from 9 AM to 1 PM Wednesday.')
  })
})

describe('stormSteps', () => {
  it('fits the warning', () => {
    expect(stormSteps('Tornado Warning')[0][0]).toMatch(/lowest floor/)
    expect(stormSteps('Flash Flood Warning')[0][0]).toMatch(/higher ground/)
    expect(stormSteps('Severe Thunderstorm Warning')[0][0]).toBe('Stay inside')
  })
})
