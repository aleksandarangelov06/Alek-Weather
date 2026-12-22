import { describe, it, expect } from 'vitest'
import { dayLine } from './briefing'
import { dayAdvice, dayNote, tempTrend } from './dayPage'
import { hourText, skyRuns } from './hourTimeline'

const DAY = '2026-12-22', NEXT = '2026-12-23'
const hourOf = (t) => Number(t.slice(11, 13))

function makeHourly(at = () => ({})) {
  const time = [DAY, NEXT].flatMap(d => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, '0')}:00`))
  const rows = time.map((t, i) => ({
    temp: 70, pop: 0, code: 1, gust: 8, day: hourOf(t) >= 7 && hourOf(t) < 18 ? 1 : 0, ...at(hourOf(t), i),
  }))
  return {
    time,
    temperature_2m: rows.map(r => r.temp),
    precipitation_probability: rows.map(r => r.pop),
    weather_code: rows.map(r => r.code),
    wind_gusts_10m: rows.map(r => r.gust),
    is_day: rows.map(r => r.day),
  }
}
const rain = (from, to, extra) => makeHourly(h => (h >= from && h < to ? { pop: 60, code: 61, ...extra } : { ...extra }))

describe('hourText', () => {
  it('reads the place\'s own hour, whatever the phone\'s time zone', () => {
    expect(hourText('2026-12-22T00:00')).toBe('12 AM')
    expect(hourText('2026-12-22T13:00')).toBe('1 PM')
  })
})

describe('dayLine', () => {
  it('says how warm it gets and when it rains', () => {
    expect(dayLine({ hourly: rain(17, 21, { temp: 104 }), from: 12, to: 24, live: true })).toBe('Hot, with rain from about 5 to 9 PM.')
  })
  it('names the sky on a dry day, by daylight', () => {
    const hourly = makeHourly(h => ({ code: h >= 7 && h < 18 ? 0 : 3, gust: 32 }))
    expect(dayLine({ hourly, from: 0, to: 24 })).toBe('Sunny, mild and windy.')
  })
  it('covers a wet night running past midnight', () => {
    const hourly = makeHourly(() => ({ temp: 45, pop: 80, code: 61 }))
    expect(dayLine({ hourly, from: 21, to: 33, live: true })).toBe('Chilly, with rain through the night.')
  })
  it('puts a small-hours chance overnight', () => {
    const hourly = makeHourly(h => (h === 2 ? { pop: 25, code: 61 } : {}))
    expect(dayLine({ hourly, from: 0, to: 24 })).toBe('Mild, with a chance of rain overnight.')
  })
  it('names snow alone only when hardly any of it is rain', () => {
    const wet = (snowFrom) => makeHourly(h => (h >= 8 ? { temp: 50, pop: 70, code: h >= snowFrom ? 71 : 61 } : { temp: 50 }))
    expect(dayLine({ hourly: wet(22), from: 0, to: 24 })).toBe('Chilly, with rain from about 8 AM.')
    expect(dayLine({ hourly: wet(16), from: 0, to: 24 })).toBe('Chilly, with rain and snow from about 8 AM.')
    expect(dayLine({ hourly: wet(9), from: 0, to: 24 })).toBe('Chilly, with snow from about 8 AM.')
  })
  it('has nothing to say without hours', () => {
    expect(dayLine({ hourly: makeHourly(), from: 60, to: 84 })).toBeNull()
  })
})

describe('dayAdvice', () => {
  const r = (outside, driving, exercise) => ({
    outside: { score: outside[0], reason: outside[1] }, driving: { score: driving[0], reason: driving[1] },
    exercise: { score: exercise[0], reason: exercise[1] },
  })
  it('picks the one thing that matters', () => {
    expect(dayAdvice(r([2, 'Hot'], [9, 'Rain at times'], [1, 'Hot']))).toBe('Too hot to be outside for long.')
    expect(dayAdvice(r([6, 'Hot'], [9, 'Clear roads'], [3, 'Hot']))).toBe('Too hot to exercise outside.')
    expect(dayAdvice(r([2, 'Freezing'], [3, 'Icy roads'], [2, 'Freezing']))).toBe('Icy roads likely.')
    expect(dayAdvice(r([4, 'Chilly'], [9, 'Clear roads'], [4, 'Cold']))).toBe('Dress warmly to go out.')
    expect(dayAdvice(r([10, 'Pleasant'], [10, 'Clear roads'], [9, 'Good conditions']))).toBe('Great weather to be outside.')
  })
  it('stays quiet on an ordinary day or when the rain already leads', () => {
    expect(dayAdvice(r([7, 'Pleasant'], [8, 'Clear roads'], [7, 'Good conditions']))).toBeNull()
    expect(dayAdvice(r([3, 'Rain'], [7, 'Rain at times'], [3, 'Rain']))).toBeNull()
    expect(dayAdvice(null)).toBeNull()
  })
})

describe('dayNote', () => {
  const units = { wind: 'km/h', precip: 'mm' }
  it('gives the figures behind each reading', () => {
    const day = { feelsHigh: 109.4, feelsLow: 89.6, pop: 58, precip: 5.4 / 25.4, snow: 0, uv: 10, humidity: 58, dew: 71 }
    expect(dayNote('feels', day, 'C', units)).toBe('Feels like 43° at the warmest, 32° at the coldest')
    expect(dayNote('precip', day, 'C', units)).toMatch(/^58% chance, 5\.\d+ mm in all$/)
    expect(dayNote('uv', day, 'C', units)).toBe('Peaks at 10, very high')
    expect(dayNote('humidity', day, 'C', units)).toBe('58% on average, oppressive at times')
  })
  it('handles a dry day and missing readings', () => {
    expect(dayNote('precip', { pop: 0, precip: 0, snow: 0 }, 'C', units)).toBe('No rain or snow expected')
    expect(dayNote('wind', { wind: null }, 'C', units)).toBeNull()
  })
})

describe('tempTrend', () => {
  const hours = (temps) => temps.map((temp, h) => ({ time: `${DAY}T${String(12 + h).padStart(2, '0')}:00`, temp }))
  it('follows the day up and down', () => {
    expect(tempTrend(hours([90, 104, 96, 82]), 'F')).toBe('Rising to 104° by 1 PM, then falling to 82°')
    expect(tempTrend(hours([70, 71, 70]), 'F')).toBe('Steady around 71°')
  })
  it('calls small ups and downs steady', () => {
    expect(tempTrend(hours([44, 46, 42.5, 44]), 'F')).toBe('Steady around 44°')
  })
})

describe('skyRuns', () => {
  it('folds a one-hour dry blip into its neighbour but keeps an hour of rain', () => {
    const infos = [0, 0, 2, 0, 0, 61, 3, 3].map(code => ({ code, label: String(code) }))
    expect(skyRuns(infos, infos.map(() => 1)).map(r => [r.tone, r.start, r.end])).toEqual([
      ['clear', 0, 5], ['rain-light', 5, 6], ['overcast', 6, 8],
    ])
  })
})
