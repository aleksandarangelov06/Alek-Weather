import { describe, it, expect } from 'vitest'
import { outlookWindow, tomorrowWindow, compareWithYesterday, compareTomorrowWithToday, rateActivities, dayHazards, activityWindow, bestTime } from './todayOutlook'

function makeHourly(over = {}, days = ['2026-11-07', '2026-11-08']) {
  const time = []
  for (const d of days) {
    for (let h = 0; h < 24; h++) time.push(`${d}T${String(h).padStart(2, '0')}:00`)
  }
  const fill = (v) => time.map(() => v)
  const base = {
    time,
    temperature_2m: fill(68),
    apparent_temperature: fill(68),
    precipitation_probability: fill(0),
    weather_code: fill(1),
    is_day: time.map(t => { const h = Number(t.slice(11, 13)); return h >= 7 && h < 18 ? 1 : 0 }),
    uv_index: fill(3),
    wind_speed_10m: fill(5),
    wind_gusts_10m: fill(8),
    relative_humidity_2m: fill(50),
    visibility: fill(20000),
    snowfall: fill(0),
  }
  for (const [k, fn] of Object.entries(over)) base[k] = time.map((t, i) => fn(t, i, base[k][i]))
  return base
}


describe('outlookWindow', () => {
  it('runs from now to the end of today', () => {
    const w = outlookWindow(makeHourly(), '2026-11-08', '09')
    expect(w.label).toBe('Rest of today')
    expect(w.end - w.start).toBe(15)
  })
  it('stretches to 12 hours late in the evening', () => {
    const hourly = makeHourly()
    // Only today's hours exist past 23:00 in this fixture, so it stops there.
    const w = outlookWindow(hourly, '2026-11-08', '19')
    expect(w.label).toBe('Next 12 hours')
  })
  it("turns to tomorrow's waking hours from 9pm", () => {
    const hourly = makeHourly({}, ['2026-11-07', '2026-11-08', '2026-11-09'])
    const w = outlookWindow(hourly, '2026-11-08', '21')
    expect(w.tomorrow).toBe(true)
    expect(w.label).toBe('Tomorrow')
    expect(hourly.time[w.start]).toBe('2026-11-09T06:00')
    expect(hourly.time[w.end]).toBe('2026-11-09T22:00')
  })
  it('stays on tonight when tomorrow has no hours', () => {
    const w = outlookWindow(makeHourly(), '2026-11-08', '22')
    expect(w.tomorrow).toBeUndefined()
    expect(w.label).toBe('Next 12 hours')
  })
})

describe('compareTomorrowWithToday', () => {
  it("compares tomorrow's high with today's", () => {
    const c = compareTomorrowWithToday({ temperature_2m_max: [50, 58], temperature_2m_min: [35, 40] })
    expect(c.direction).toBe('warmer')
    expect(c.diffF).toBe(8)
    expect(c.low.diffF).toBe(5)
  })
  it('returns null without tomorrow', () => {
    expect(compareTomorrowWithToday({ temperature_2m_max: [50] })).toBeNull()
  })
})

describe('compareWithYesterday', () => {
  it('leads with right now against the same hour yesterday', () => {
    const hourly = makeHourly({ temperature_2m: (t, _, v) => (t.startsWith('2026-11-07T09') ? 50 : v) })
    const c = compareWithYesterday({
      hourly, daily: { temperature_2m_max: [60] }, yesterday: { max: 57 },
      current: { temperature_2m: 45 }, todayStr: '2026-11-08', hourStr: '09',
    })
    expect(c.basis).toBe('now')
    expect(c.direction).toBe('colder')
    expect(c.diffF).toBe(-5)
    expect(c.high.diffF).toBe(3)
  })
  it('falls back to the high when the same hour yesterday is missing', () => {
    const c = compareWithYesterday({
      hourly: null, daily: { temperature_2m_max: [60] }, yesterday: { max: 52 },
      current: { temperature_2m: 45 }, todayStr: '2026-11-08', hourStr: '09',
    })
    expect(c.basis).toBe('high')
    expect(c.direction).toBe('warmer')
  })
  it('calls a small difference the same', () => {
    const c = compareWithYesterday({
      hourly: null, daily: { temperature_2m_max: [60] }, yesterday: { max: 59 },
      current: null, todayStr: '2026-11-08', hourStr: '09',
    })
    expect(c.direction).toBe('same')
  })
  it('returns null with nothing to compare', () => {
    expect(compareWithYesterday({ hourly: null, daily: null, yesterday: null, current: null, todayStr: '2026-11-08', hourStr: '09' })).toBeNull()
  })
})

describe('bestTime', () => {
  const DAY = '2026-11-07'
  const h = (t) => Number(t.slice(11, 13))
  const best = (over, nowHour = 8) => {
    const hourly = makeHourly(over)
    const win = activityWindow(hourly, { todayStr: DAY, nowHour })
    const b = bestTime(rateActivities(hourly, win))
    return { ...b, from: h(hourly.time[b.start]), to: h(hourly.time[b.end]) }
  }
  it('finds the dry hours of a wet day', () => {
    const wet = (t) => h(t) < 14 || h(t) >= 17
    expect(best({ weather_code: (t) => (wet(t) ? 63 : 1), precipitation_probability: (t) => (wet(t) ? 90 : 0) }))
      .toMatchObject({ from: 14, to: 17, steady: false })
  })
  it('says when every hour is much the same', () => {
    expect(best({ is_day: () => 1 })).toMatchObject({ from: 8, to: 22, steady: true })
  })
  it('has nothing for today once the day is over', () => {
    const hourly = makeHourly()
    expect(activityWindow(hourly, { todayStr: DAY, nowHour: 21 })).toBeNull()
    expect(activityWindow(hourly, { todayStr: DAY, nowHour: 21, tomorrow: true })).toMatchObject({ start: 30, end: 46 })
  })
})

describe('rateActivities', () => {
  it('rates a mild dry day highly', () => {
    const hourly = makeHourly()
    const r = rateActivities(hourly, outlookWindow(hourly, '2026-11-08', '09'))
    expect(r.outside.score).toBeGreaterThanOrEqual(8)
    expect(r.driving.score).toBeGreaterThanOrEqual(9)
    expect(r.driving.reason).toBe('Clear roads')
  })
  it('marks freezing rain as bad for driving', () => {
    const hourly = makeHourly({
      weather_code: () => 67, precipitation_probability: () => 90,
      temperature_2m: () => 30, apparent_temperature: () => 22,
    })
    const r = rateActivities(hourly, outlookWindow(hourly, '2026-11-08', '09'))
    expect(r.driving.score).toBeLessThanOrEqual(2)
    expect(r.driving.reason).toBe('Freezing rain')
    expect(r.outside.score).toBeLessThanOrEqual(2)
  })
  it('names the cold as the reason on a chilly dry day', () => {
    const hourly = makeHourly({ temperature_2m: () => 40, apparent_temperature: () => 36 })
    const r = rateActivities(hourly, outlookWindow(hourly, '2026-11-08', '09'))
    expect(r.outside.reason).toBe('Cold')
    expect(r.outside.score).toBeLessThan(r.driving.score)
  })
})


describe('tomorrowWindow', () => {
  it("covers tomorrow's waking hours at any time of day, looking from midnight", () => {
    const hourly = makeHourly({}, ['2026-11-07', '2026-11-08', '2026-11-09'])
    const w = tomorrowWindow(hourly, '2026-11-08')
    expect(hourly.time[w.start]).toBe('2026-11-09T06:00')
    expect(hourly.time[w.leadStart]).toBe('2026-11-09T00:00')
  })
})

describe('dayHazards', () => {
  const today = (hourly, hour = '06') => outlookWindow(hourly, '2026-11-08', hour)

  it('says there is nothing to plan around on a mild dry day', () => {
    const hourly = makeHourly()
    const list = dayHazards(hourly, today(hourly))
    expect(list).toHaveLength(1)
    expect(list[0].id).toBe('dry')
    expect(list[0].label).toBe('Nothing to plan around')
  })

  it('flags afternoon thunderstorms with their hours', () => {
    const hourly = makeHourly({
      weather_code: (t, i, v) => (t.startsWith('2026-11-08') && ['14', '15', '16', '17'].includes(t.slice(11, 13)) ? 95 : v),
      precipitation_probability: (t, i, v) => (t.startsWith('2026-11-08') && ['14', '15', '16', '17'].includes(t.slice(11, 13)) ? 60 : v),
    })
    const storm = dayHazards(hourly, today(hourly)).find(h => h.id === 'storm')
    expect(storm.label).toBe('Thunderstorms')
    expect(storm.when).toBe('2 to 6 PM')
    expect(storm.detail).toMatch(/60% chance/)
  })

  it('calls rain heavy at times when only some of its hours are', () => {
    const label = (heavy) => {
      const hourly = makeHourly({ weather_code: (t, i, v) => {
        const h = Number(t.slice(11, 13))
        return t.startsWith('2026-11-08') && h >= 12 && h < 16 ? (h < 12 + heavy ? 65 : 61) : v
      }, precipitation_probability: (t) => (t.startsWith('2026-11-08') && t.slice(11, 13) >= '12' && t.slice(11, 13) < '16' ? 80 : 0) })
      return dayHazards(hourly, today(hourly)).find(h => h.id === 'rain').label
    }
    expect(label(1)).toBe('Heavy rain at times')
    expect(label(3)).toBe('Heavy rain')
  })

  it('totals the snow and drops the dry line', () => {
    const hourly = makeHourly({
      weather_code: (t, i, v) => (t.startsWith('2026-11-08') && t.slice(11, 13) >= '18' ? 73 : v),
      snowfall: (t) => (t.startsWith('2026-11-08') && t.slice(11, 13) > '18' ? 0.4 : 0),
      temperature_2m: () => 28,
      apparent_temperature: () => 20,
    })
    const list = dayHazards(hourly, today(hourly))
    const snow = list.find(h => h.id === 'snow')
    expect(snow.label).toBe('Snow')
    expect(snow.when).toBe('From 6 PM')
    expect(snow.detail).toMatch(/About 2 in/)
    expect(list.some(h => h.id === 'dry')).toBe(false)
    expect(list.find(h => h.id === 'cold').label).toBe('Below freezing')
  })

  it('names strong gusts in the display unit', () => {
    const hourly = makeHourly({ wind_gusts_10m: () => 48 })
    const wind = dayHazards(hourly, today(hourly), { fmt: { wind: (mph) => `${Math.round(mph * 1.609)} km/h` } })
      .find(h => h.id === 'wind')
    expect(wind.label).toBe('Very windy')
    expect(wind.detail).toMatch(/Gusts to 77 km\/h/)
    expect(wind.when).toBe('Rest of the day')
  })
})
