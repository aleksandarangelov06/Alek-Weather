import { describe, it, expect } from 'vitest'
import { barTicks, chipLead, chipRows, chipWeek, extremes, levelRows, onRuns, opensAverages, rowKey } from './chipDetail'
import { outfitWords, outfitPlan } from './briefing'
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
    expect(plan.wet).toEqual([])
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
    expect(plan.wet).toEqual([{ noun: 'Rain', sure: true, from: '6 PM', to: null, accessory: 'umbrella' }])
  })

  it('keeps rain and the snow after it apart', () => {
    const plan = outfitPlan({
      hourly: hourly(() => 38, {
        precipitation_probability: time.map(() => 90),
        weather_code: time.map((t) => (t < `${TODAY}T20` ? 61 : 71)),
      }),
      dateStr: TODAY, fromHour: 16, live: true,
    })
    expect(plan.wet).toEqual([
      { noun: 'Rain', sure: true, from: null, to: '8 PM', accessory: 'umbrella' },
      { noun: 'Snow', sure: true, from: '8 PM', to: null, accessory: 'boots' },
    ])
  })
})

describe('outfitWords', () => {
  it('names every piece of a small outfit, and only the main ones of a big one', () => {
    expect(outfitWords('longsleeve', 'umbrella')).toBe('Long sleeves and umbrella')
    expect(outfitWords('coat')).toBe('Long sleeves and coat')
    expect(outfitWords('coat', 'boots')).toBe('Coat and boots')
    expect(outfitWords('parka', 'boots')).toBe('Coat, hat and boots')
    expect(outfitWords('shorts', 'umbrella')).toBe('Shorts and umbrella')
    expect(outfitWords('mitten', 'boots')).toBe('Bundle up')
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

describe('chipLead', () => {
  const lead = (item, live = true) => chipLead({ kind: 'hazard', item, live })

  it('puts when and how much in the sentence, and the advice under it', () => {
    expect(lead({ when: 'From 10 PM', detail: 'Up to 100% chance · Lightning, stay near shelter' }))
      .toEqual({ lead: 'From 10 PM, up to 100% chance.', note: 'Lightning, stay near shelter.' })
    expect(lead({ when: 'All day', detail: 'AQI 160 · limit time outdoors' }, false))
      .toEqual({ lead: 'Tomorrow all day, AQI 160.', note: 'Limit time outdoors.' })
  })

  it('does without a figure or advice', () => {
    expect(lead({ when: '6 to 9 AM', detail: 'Icy roads and walkways likely' }))
      .toEqual({ lead: '6 to 9 AM.', note: 'Icy roads and walkways likely.' })
    expect(lead({ when: 'Until 5 PM', detail: 'Gusts to 32 mph' })).toEqual({ lead: 'Until 5 PM, gusts to 32 mph.', note: null })
    expect(chipLead({ kind: 'heads', item: { detail: 'High only 30°' } })).toEqual({ lead: 'High only 30°.', note: null })
  })
})

describe('the hour chart', () => {
  it('runs up to the close of the last hour, in stretches on and off', () => {
    const h = hourly(hr => (hr < 9 ? 28 : 45))
    const win = tomorrowWindow(h, TODAY)
    const item = dayHazards(h, win).find(x => x.id === 'cold')
    const { rows, end } = chipRows({ kind: 'hazard', item, hourly: h, win, dateStr: TOMORROW, nowIso: `${TODAY}T20:15` })
    expect(onRuns(rows).map(r => [r.on, r.start, r.count])).toEqual([[true, 0, 3], [false, 3, rows.length - 3]])
    expect(end.value).toBe(45)
    expect(barTicks({ hours: rows, end }).at(-1).time).toBe(end.time)
  })

  it('colors each hour by its own strength, with a key from calm up', () => {
    const gusts = [22, 34, 47, 60, 41]
    const rows = levelRows('wind', gusts.map((value) => ({ on: value >= 30, value })))
    expect(rows.map(r => r.label)).toEqual(['Calmer', 'Windy', 'Very windy', 'Damaging', 'Windy'])
    expect(rows[0].color).toBeUndefined()
    expect(rowKey(rows).map(k => k.label)).toEqual(['Calmer', 'Windy', 'Very windy', 'Damaging'])
    expect(extremes(rows)).toEqual({ high: 3, low: 0 })
  })

  it('takes less as worse for fog, and cold by what it feels like', () => {
    expect(levelRows('fog', [{ on: true, value: 200 }, { on: true, value: 900 }]).map(r => r.label)).toEqual(['Dense fog', 'Fog'])
    expect(levelRows('cold', [{ on: true, value: 12, sub: -18 }, { on: true, value: 30, sub: 24 }]).map(r => r.label)).toEqual(['Dangerous', 'Cold'])
  })

  it('breaks where the level changes', () => {
    const at = (label) => ({ on: true, label, color: label })
    expect(onRuns([at('Low'), at('Low'), at('High'), at('Low')]).map(r => [r.label, r.start, r.count]))
      .toEqual([['Low', 0, 2], ['High', 2, 1], ['Low', 3, 1]])
  })

  it('still ends where the forecast does', () => {
    const { end } = chipRows({ kind: 'heads', item: { id: 'cold-week' }, hourly: hourly(() => 40), dateStr: TOMORROW })
    expect(end).toEqual({ time: `${TOMORROW}T23:00`, value: 40 })
  })
})
