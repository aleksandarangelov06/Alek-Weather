import { describe, it, expect } from 'vitest'
import { chipRows, chipWeek, opensAverages } from './chipDetail'
import { outfitChipText, outfitPlan } from './briefing'
import { dayHazards, tomorrowWindow } from './todayOutlook'

const TODAY = '2026-12-21'
const TOMORROW = '2026-12-22'
const time = [TODAY, TOMORROW].flatMap(d => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, '0')}:00`))
const hourly = (feels, over = {}) => ({
  time,
  temperature_2m: time.map((t) => feels(Number(t.slice(11, 13)))),
  apparent_temperature: time.map((t) => feels(Number(t.slice(11, 13)))),
  precipitation_probability: time.map(() => 0),
  weather_code: time.map(() => 1),
  is_day: time.map(() => 1),
  ...over,
})

describe('outfitPlan', () => {
  it('covers the day in stretches with no gaps', () => {
    const plan = outfitPlan({ hourly: hourly(h => (h < 11 ? 35 : h < 17 ? 62 : 45)), dateStr: TOMORROW, fromHour: 0, live: false })
    expect(plan.stretches.map(s => s.pieces)).toEqual([['longsleeve', 'coat'], ['longsleeve'], ['jacket']])
    expect(plan.stretches.map(s => [s.start.slice(11, 13), s.to])).toEqual([['06', '11 AM'], ['11', '5 PM'], ['17', '10 PM']])
    expect(plan.stretches.map(s => s.count)).toEqual([5, 6, 5])
    expect(plan.wet).toBe(null)
    expect(plan.end).toEqual({ time: `${TOMORROW}T22:00`, now: false, feels: 45 })
  })

  it('folds a single odd hour into the colder side', () => {
    const plan = outfitPlan({ hourly: hourly(h => (h < 12 ? 35 : h === 12 ? 42 : 55)), dateStr: TOMORROW, fromHour: 0, live: false })
    expect(plan.stretches.map(s => [s.start.slice(11, 13), s.to])).toEqual([['06', '1 PM'], ['13', '10 PM']])
    expect(plan.stretches[0].pieces).toEqual(['longsleeve', 'coat'])
  })

  it('starts from now, and says when rain begins', () => {
    const wet = time.map((t) => (t >= `${TODAY}T18` && t < `${TODAY}T22` ? 80 : 0))
    const code = wet.map((p) => (p ? 61 : 1))
    const plan = outfitPlan({
      hourly: hourly(h => (h < 18 ? 65 : 52), { precipitation_probability: wet, weather_code: code }),
      dateStr: TODAY, fromHour: 14, live: true,
    })
    expect(plan.stretches.map(s => [s.start.slice(11, 13), s.to])).toEqual([['14', '6 PM'], ['18', '10 PM']])
    expect(plan.hours[0].now).toBe(true)
    expect(plan.wet).toEqual({ noun: 'Rain', sure: true, from: '6 PM', to: null, accessory: 'umbrella' })
  })
})

describe('outfitChipText', () => {
  it('names every piece of a small outfit, and only the main ones of a big one', () => {
    expect(outfitChipText('coat')).toBe('Long sleeves and coat')
    expect(outfitChipText('coat', 'boots')).toBe('Coat and boots')
    expect(outfitChipText('parka', 'boots')).toBe('Coat, hat and boots')
    expect(outfitChipText('shorts', 'umbrella')).toBe('Shorts and umbrella')
    expect(outfitChipText('mitten', 'boots')).toBe('Bundle up')
  })
})

describe('chipRows', () => {
  it('marks the hours a hazard was called for', () => {
    const h = hourly(hr => (hr < 9 ? 28 : 45))
    const win = tomorrowWindow(h, TODAY)
    const item = dayHazards(h, win).find(x => x.id === 'cold')
    const { metric, rows } = chipRows({ kind: 'hazard', item, hourly: h, win, dateStr: TOMORROW, nowIso: `${TODAY}T20:15` })
    expect(metric).toBe('temp')
    expect(rows.filter(r => r.on).map(r => r.time.slice(11, 13))).toEqual(['06', '07', '08'])
    expect(rows.some(r => r.now)).toBe(false)
  })

  it('gives a heads-up the whole day and its week', () => {
    const item = { id: 'cold-week' }
    const { rows } = chipRows({ kind: 'heads', item, hourly: hourly(() => 40), dateStr: TODAY, nowIso: `${TODAY}T10:30` })
    expect(rows).toHaveLength(24)
    expect(rows.find(r => r.now).time).toBe(`${TODAY}T10:00`)
    const week = chipWeek({ item, dateStr: TODAY, daily: { time: [TODAY, TOMORROW], temperature_2m_max: [30, 50] } })
    expect(week.rows.map(r => [r.when, r.on, r.value])).toEqual([['Mon', true, 30], ['Tue', false, 50]])
  })
})

it('sends only the lines about normals to the averages', () => {
  expect(opensAverages('warm-normal')).toBe(true)
  expect(opensAverages('swing-day')).toBe(false)
})
