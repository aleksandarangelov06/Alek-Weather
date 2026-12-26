import { describe, it, expect } from 'vitest'
import { dayEvent, dayNote, kindAmount, spellEvent, wetAmount, wetLine, wetSpan, wetWhen } from './dayPage'
import { METRICS, freshChances, hourText, pillPlaces, rowChances, rowHeights, rowRuns, settledCode, skyRuns, threadPaths, timelineRows } from './hourTimeline'
import { WEATHER_LABELS } from './weatherCodes'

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

describe('dayEvent', () => {
  it('names the main weather, short enough for a column', () => {
    expect(dayEvent(95)).toBe('Thunderstorm')
    expect(dayEvent(63)).toBe('Rain')
    for (const code of Object.keys(WEATHER_LABELS)) expect(dayEvent(Number(code)).length).toBeLessThanOrEqual(16)
  })
})

describe('spellEvent', () => {
  const day = (code) => makeHourly((h, i) => (code(i) ? { pop: 80, code: code(i) } : {}))
  it('says heavy at times unless most of the hours are', () => {
    const snow = day((i) => (i === 6 || i === 16 ? 75 : i >= 3 && i < 19 ? 85 : 0))
    expect(spellEvent(snow, DAY, 75, 3, 19)).toBe('Snow, heavy at times')
    expect(spellEvent(day((i) => (i < 5 ? 75 : i < 8 ? 71 : 0)), DAY, 75)).toBe('Heavy Snow')
    expect(spellEvent(snow, DAY, 71)).toBe('Light Snow')
  })
  it('counts only the rain before it turns to snow', () => {
    const mixed = (heavy) => day((i) => (i < heavy ? 65 : i < 4 ? 63 : i < 13 ? 71 : 0))
    expect(spellEvent(mixed(2), DAY, 65, null, 4)).toBe('Rain, heavy at times')
    expect(spellEvent(mixed(3), DAY, 65, null, 4)).toBe('Heavy Rain')
  })
  it('counts past midnight tonight, but not the hours gone by', () => {
    const night = day((i) => (i < 20 ? 65 : i < 22 ? 65 : i < 28 ? 61 : 0))
    expect(spellEvent(night, DAY, 65, 20, 28)).toBe('Rain, heavy at times')
  })
})

describe('wetWhen', () => {
  const wet = { pop: 60, code: 61 }
  // Wet at the given [from, to) hours, counted from the first day's midnight.
  const at = (...spans) => makeHourly((h, i) => (spans.some(([a, b]) => i >= a && i < b) ? wet : {}))

  it('says how long rain that is falling now goes on', () => {
    expect(wetWhen(at([10, 20]), DAY, 14, true)).toBe('Until 8 PM')
    expect(wetWhen(at([10, 24]), DAY, 14, true)).toBe('Until 12 AM')
    expect(wetWhen(at([10, 27]), DAY, 22, true)).toBe('Until 3 AM')
    expect(wetWhen(at([0, 40]), DAY, 9, true)).toBe('All day')
    expect(wetWhen(at([0, 40]), DAY, 21, true)).toBe('All night')
    expect(wetWhen(at([14, 15], [20, 22]), DAY, 14, true)).toBe('On and off')
  })
  it('says when rain turns to snow on a day to come', () => {
    const turns = (from, at, end) => makeHourly((h, i) => (i >= from && i < end ? { pop: 77, code: i < at ? 65 : 71 } : {}))
    expect(wetSpan(turns(0, 4, 13), DAY)).toEqual({ when: 'Until 4 AM, then snow', to: 4, turn: 'snow' })
    expect(wetSpan(turns(15, 20, 24), DAY)).toEqual({ when: 'From 3 PM, snow from 8 PM', to: 20, turn: 'snow' })
  })
  it('says when rain turns to snow, tonight or after midnight', () => {
    const turns = (at, end) => makeHourly((h, i) => (i >= 10 && i < end ? { pop: 90, code: i < at ? 61 : 71 } : {}))
    expect(wetSpan(turns(26, 29), DAY, 15, true)).toEqual({ when: 'Until 2 AM, then snow', to: 26, turn: 'snow' })
    expect(wetWhen(turns(20, 22), DAY, 15, true)).toBe('Until 8 PM, then snow')
    // All rain: over when it stops, past midnight too.
    expect(wetSpan(at([10, 29]), DAY, 15, true)).toEqual({ when: 'Until 5 AM', to: 29, turn: null })
  })
  it('puts the amount beside what it counts', () => {
    expect(wetLine({ event: 'Light Rain', when: 'Until 2 AM, then snow', amount: '14 mm', turn: 'snow' })).toBe('Light Rain, 14 mm until 2 AM, then snow')
    expect(wetLine({ event: 'Light Snow', when: 'Early', amount: '5 to 8 cm' })).toBe('Light Snow, early, 5 to 8 cm')
    expect(wetLine({ event: 'Overcast', when: null, amount: null })).toBe('Overcast')
  })
  it('goes by what is really falling this hour', () => {
    expect(wetWhen(at(), DAY, 14, true)).toBe('Now')
    expect(wetWhen(at([15, 18]), DAY, 14, true)).toBe('Until 6 PM')
    expect(wetWhen(at([14, 15]), DAY, 14, true)).toBe('Until 3 PM')
    expect(wetWhen(at([14, 18]), DAY, 14, false)).toBe('From 3 PM')
    expect(wetWhen(at([14, 18]), DAY, 14, null)).toBe('Until 6 PM')
  })
  it('says when it starts later today, or that it has been and gone', () => {
    expect(wetWhen(at([17, 21]), DAY, 9, false)).toBe('From 5 PM')
    expect(wetWhen(at([6, 10]), DAY, 14, false)).toBe('Earlier')
    expect(wetWhen(at([30, 34]), DAY, 14, false)).toBe(null)
  })
  it('names the part of another day it falls in', () => {
    const on = (...spans) => wetWhen(at(...spans.map(([a, b]) => [a + 24, b + 24])), NEXT)
    expect(on([1, 5])).toBe('Early')
    expect(on([7, 12])).toBe('Morning')
    expect(on([12, 17])).toBe('Afternoon')
    expect(on([18, 22])).toBe('Evening')
    expect(on([22, 24])).toBe('Night')
    expect(on([5, 23])).toBe('All day')
    expect(on([3, 10])).toBe('Until 10 AM')
    expect(on([10, 20])).toBe('From 10 AM')
    expect(on([7, 9], [16, 18])).toBe('On and off')
    expect(on()).toBe(null)
  })
  it('counts possible hours only on a day with no likely ones', () => {
    const maybe = { pop: 30, code: 61 }
    const day = (likely) => makeHourly((h, i) => (i >= 32 && i < 36 ? maybe : likely && i >= 42 && i < 46 ? wet : {}))
    expect(wetWhen(day(false), NEXT)).toBe('Morning')
    expect(wetWhen(day(true), NEXT)).toBe('Evening')
  })
  it('has nothing to say without the hours', () => {
    expect(wetWhen(null, DAY)).toBe(null)
    expect(wetWhen(at([1, 5]), '2026-12-30')).toBe(null)
  })
})

describe('hourText', () => {
  it('reads the place\'s own hour, whatever the phone\'s time zone', () => {
    expect(hourText('2026-12-22T00:00')).toBe('12 AM')
    expect(hourText('2026-12-22T13:00')).toBe('1 PM')
  })
})

describe('dayNote', () => {
  const units = { wind: 'km/h', precip: 'mm' }
  it('gives the figures behind each reading', () => {
    const day = { pop: 58, precip: 5.4 / 25.4, snow: 0, uv: 10 }
    expect(dayNote('precip', day, units)).toMatch(/^58% chance, 5\.\d+ mm in all$/)
    expect(dayNote('uv', day, units)).toBe('Peaks at 10, very high')
  })
  it('handles a dry day and missing readings', () => {
    expect(dayNote('precip', { pop: 0, precip: 0, snow: 0 }, units)).toBe('No rain or snow expected')
    expect(dayNote('wind', { wind: null }, units)).toBeNull()
  })
})

describe('skyRuns', () => {
  it('carries the full name of light ice for a tall band, and none for regular ice', () => {
    const run = (code, label) => skyRuns([{ code, label }], [1])[0]
    expect(run(66, 'Light Freezing Rain')).toMatchObject({ label: 'Freezing Rain', tall: 'Light Freezing Rain' })
    expect(run(56, 'Light Freezing Drizzle')).toMatchObject({ label: 'Freezing Drizzle', tall: 'Light Freezing Drizzle' })
    expect(run(67, 'Freezing Rain').tall).toBeUndefined()
  })

  it('folds a one-hour dry blip into its neighbour but keeps an hour of rain', () => {
    const infos = [0, 0, 2, 0, 0, 61, 3, 3].map(code => ({ code, label: String(code) }))
    expect(skyRuns(infos, infos.map(() => 1)).map(r => [r.tone, r.start, r.end])).toEqual([
      ['sunny', 0, 5], ['rain-light', 5, 6], ['overcast', 6, 8],
    ])
  })
  it('splits a clear sky at sunset', () => {
    const infos = [0, 1, 0, 1, 0].map(code => ({ code, label: String(code) }))
    expect(skyRuns(infos, [1, 1, 0, 0, 0]).map(r => [r.label, r.start, r.end])).toEqual([
      ['Sunny', 0, 2], ['Clear', 2, 5],
    ])
  })
})

describe('rowRuns', () => {
  const rows = (codes, step, live) => rowRuns(
    skyRuns(codes.map(code => ({ code, label: '' })), codes.map(() => 1)), codes.length, step, live,
  ).map(r => [r.tone, r.start, r.end])

  it('gives the sky now a whole row, then the rain that follows', () => {
    expect(rows([3, 80, 80, 80, 95, 95], 2, true)).toEqual([['overcast', 0, 1], ['rain-light', 1, 2], ['storm', 2, 4]])
    expect(timelineRows(6, 2, true)).toEqual([0, 1, 3, 5])
    expect(timelineRows(6, 2)).toEqual([0, 2, 4])
  })
  it('never drops a one-hour shower', () => {
    expect(rows([3, 80, 3, 3, 3, 3], 2, true)).toEqual([['overcast', 0, 1], ['rain-light', 1, 2], ['overcast', 2, 4]])
    expect(rows([3, 3, 3, 80, 3, 3], 2, false)).toEqual([['overcast', 0, 1], ['rain-light', 1, 2], ['overcast', 2, 3]])
  })
  it('takes the heavier of two in one row, and joins equal neighbours', () => {
    expect(rows([61, 95, 95, 61, 61], 2, false)).toEqual([['storm', 0, 2], ['rain-light', 2, 3]])
  })
  it('leaves hourly rows as they are', () => {
    expect(rows([3, 80, 3, 3], 1, true)).toEqual([['overcast', 0, 1], ['rain-light', 1, 2], ['overcast', 2, 4]])
  })
})

describe('rowHeights', () => {
  it('gives a short band room for its name, and spreads it over a longer one', () => {
    expect(rowHeights([
      { start: 0, end: 1, label: 'Overcast' },
      { start: 1, end: 2, label: 'Light Showers' },
      { start: 2, end: 6, label: 'Stormy' },
    ])).toEqual([36, 52, 9, 9, 9, 9])
  })
})

describe('wetAmount', () => {
  it('gives snow as snow, rain as rain, and nothing for a trace', () => {
    const mm = { precip: 'mm' }
    expect(wetAmount({ precip: 0.3, snow: 2 }, mm)).toBe('5.1 cm')
    expect(wetAmount({ precip: 0.5, snow: 0 }, {})).toMatch(/^0\.50? in$/)
    expect(wetAmount({ precip: 0.004, snow: 0 }, mm)).toBeNull()
    expect(wetAmount({ precip: null, snow: null }, mm)).toBeNull()
  })
})

describe('kindAmount', () => {
  it('gives a rainy day its rain, not its little snow', () => {
    const day = { precip: 1, snow: 0.7 }
    expect(kindAmount(day, false, { precip: 'mm' })).toBe('22.9 mm')
    expect(kindAmount(day, true, { precip: 'mm' })).toBe('1.8 cm')
    expect(dayNote('precip', { ...day, pop: 80, rainy: true }, { precip: 'mm' })).toBe('80% chance, 22.9 mm of rain, 1.8 cm of snow')
  })
})

describe('pillPlaces', () => {
  const temp = METRICS.find((m) => m.id === 'temp')
  it('puts hours that show the same number in the same place', () => {
    const [warm, a, b, cool] = pillPlaces(temp, [68, 65.1, 63.6, 59], 'C')
    expect(a).toBe(b)
    expect(warm).toBeGreaterThan(a)
    expect(cool).toBeLessThan(a)
  })
  it('keeps numbers one apart from sharing a place, and a flat day from filling the row', () => {
    const [low, high] = pillPlaces(temp, [59, 61], 'C')
    expect(high).toBeGreaterThan(low)
    expect(high - low).toBeLessThan(0.2)
  })
  it('holds a reading with fixed ends to them', () => {
    expect(pillPlaces(METRICS.find((m) => m.id === 'humidity'), [0, 50, 100], 'C', {}, [0, 100])).toEqual([0, 0.5, 1])
  })
})

describe('threadPaths', () => {
  it('starts and ends at a pill, and each row picks up where the last left off', () => {
    expect(threadPaths([0, 0.5, 1])).toEqual(['M 0 50 Q 0 50 25 100', 'M 25 0 Q 50 50 75 100', 'M 75 0 Q 100 50 100 50'])
  })
})

describe('settledCode', () => {
  it('is cloud for light rain with a chance too low to show, and leaves the rest', () => {
    expect([settledCode(61, 18), settledCode(61, 20), settledCode(61, null), settledCode(63, 10), settledCode(71, 10)]).toEqual([3, 61, 61, 63, 71])
  })
})

describe('freshChances', () => {
  it('gives a chance once until it changes or a new band starts', () => {
    const runs = [{ start: 0, end: 4 }, { start: 4, end: 6 }]
    expect(freshChances([null, 92, 92, 60, 60, 60], runs)).toEqual([null, 92, null, 60, 60, null])
  })
})

describe('rowChances', () => {
  it('gives a row the highest chance in its hours, none for now or when low', () => {
    expect(rowChances([90, 40, 80, 10, 15], 5, 2, true)).toEqual([null, 80, null])
  })
})
