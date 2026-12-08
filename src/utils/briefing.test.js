import { describe, it, expect } from 'vitest'
import { briefingDay, afterSunset, buildBriefing, outfitFor, changeSentence, placeNow } from './briefing'

const TODAY = '2026-11-07'
const TOMORROW = '2026-11-08'

function makeHourly(over = {}, days = [TODAY, TOMORROW]) {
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
    wind_speed_10m: fill(5),
    wind_gusts_10m: fill(8),
  }
  for (const [k, fn] of Object.entries(over)) base[k] = time.map((t, i) => fn(t, i, base[k][i]))
  return base
}

const hourOf = (t) => Number(t.slice(11, 13))
const on = (date, from, to, value) => (t, i, prev) => (t.startsWith(date) && hourOf(t) >= from && hourOf(t) < to ? value : prev)

function makeDaily({ highs = [68, 68], lows = [50, 50] } = {}) {
  return {
    time: [TODAY, TOMORROW],
    temperature_2m_max: highs,
    temperature_2m_min: lows,
    sunset: [`${TODAY}T16:50`, `${TOMORROW}T16:49`],
  }
}

const tomorrowBrief = (hourly, daily = makeDaily(), extra = {}) =>
  buildBriefing({ hourly, daily, todayStr: TODAY, nowHour: 19, day: 'tomorrow', ...extra })

describe('briefingDay', () => {
  const daily = makeDaily()

  it('covers today until sunset', () => {
    expect(briefingDay({ daily, todayStr: TODAY, nowIso: `${TODAY}T06:00` })).toBe('today')
    expect(briefingDay({ daily, todayStr: TODAY, nowIso: `${TODAY}T16:49` })).toBe('today')
  })

  it('turns to tomorrow at sunset', () => {
    expect(briefingDay({ daily, todayStr: TODAY, nowIso: `${TODAY}T16:50` })).toBe('tomorrow')
    expect(afterSunset({ daily, todayStr: TODAY, nowIso: `${TODAY}T21:00` })).toBe(true)
  })

  it('stays on today without a forecast for tomorrow', () => {
    const oneDay = { ...daily, time: [TODAY] }
    expect(briefingDay({ daily: oneDay, todayStr: TODAY, nowIso: `${TODAY}T20:00` })).toBe('today')
  })
})

describe('placeNow', () => {
  it('gives the place\'s date, hour and minute in the forecast\'s format', () => {
    expect(placeNow('UTC', new Date('2026-11-07T05:07:00Z'))).toEqual({
      todayStr: TODAY, hourStr: '05', nowIso: `${TODAY}T05:07`,
    })
  })
})

describe('outfitFor', () => {
  it('picks the band for the feels-like temperature', () => {
    expect(outfitFor(92).text).toBe('T-shirt and shorts')
    expect(outfitFor(45).text).toBe('Warm jacket')
    expect(outfitFor(40).text).toBe('Warm jacket')
    expect(outfitFor(39).text).toBe('Coat and layers')
    expect(outfitFor(-5).item).toBe('mitten')
    expect(outfitFor(null)).toBeNull()
  })
})

describe('changeSentence', () => {
  it('says how much warmer or colder, or that it\'s about the same', () => {
    expect(changeSentence(-20, 'today')).toBe('Much colder than today.')
    expect(changeSentence(9, 'yesterday')).toBe('Warmer than yesterday.')
    expect(changeSentence(-5, 'today')).toBe('A bit colder than today.')
    expect(changeSentence(2, 'today')).toBe('About like today.')
    expect(changeSentence(null, 'today')).toBeNull()
  })
})

describe('buildBriefing', () => {
  it('says so when tomorrow is an ordinary day', () => {
    const b = tomorrowBrief(makeHourly())
    expect(b.headline).toBe('Sunny and mild. About like today.')
    expect(b.notable).toBe(false)
    expect(b.parts.map(p => p.id)).toEqual(['morning', 'afternoon', 'evening'])
  })

  it('leads with when the rain stops, and packs an umbrella', () => {
    const b = tomorrowBrief(makeHourly({
      weather_code: on(TOMORROW, 6, 11, 63),
      precipitation_probability: on(TOMORROW, 6, 11, 80),
    }))
    expect(b.headline).toBe('Rain until about 11 AM, then drying out.')
    expect(b.outfit.when).toBe('Tomorrow morning')
    expect(b.outfit.text).toBe('Light layers, bring an umbrella')
    expect(b.outfit.then).toBeNull()
    expect(b.outfit.accessory).toBe('umbrella')
    expect(b.parts.find(p => p.id === 'morning').word).toBe('Rain')
    expect(b.notable).toBe(true)
    expect(b.tone).toBe('wet')
  })

  it('says when rain arrives later in the day', () => {
    const b = tomorrowBrief(makeHourly({
      weather_code: on(TOMORROW, 14, 17, 63),
      precipitation_probability: on(TOMORROW, 14, 17, 70),
    }))
    expect(b.headline).toBe('Rain from about 2 to 5 PM.')
  })

  it('treats a small chance as a maybe', () => {
    const b = tomorrowBrief(makeHourly({
      weather_code: on(TOMORROW, 13, 16, 61),
      precipitation_probability: on(TOMORROW, 13, 16, 30),
    }))
    expect(b.headline).toBe('A chance of rain in the afternoon.')
    expect(b.outfit.text).toBe('Light layers, an umbrella just in case')
    expect(b.notable).toBe(false)
  })

  it('dresses for a cold morning and says it warms up', () => {
    const b = tomorrowBrief(makeHourly({
      apparent_temperature: (t) => (!t.startsWith(TOMORROW) ? 68 : hourOf(t) < 12 ? 35 : hourOf(t) < 18 ? 60 : 50),
    }))
    expect(b.headline).toBe('Cold start, cool afternoon. About like today.')
    expect(b.outfit.text).toBe('Coat and layers')
    expect(b.outfit.then).toBe('Then light layers by the afternoon')
    expect(b.outfit.item).toBe('coat')
  })

  it('in the small hours, dresses for this morning first and the evening second', () => {
    const b = buildBriefing({
      hourly: makeHourly({
        apparent_temperature: (t) => (!t.startsWith(TODAY) ? 68 : hourOf(t) >= 18 ? 35 : 64),
      }),
      daily: makeDaily(), yesterday: { max: 68 }, todayStr: TODAY, nowHour: 1, day: 'today',
    })
    expect(b.outfit.when).toBe('This morning')
    expect(b.outfit.text).toBe('Light layers')
    expect(b.outfit.then).toBe('Then coat and layers by the evening')
    expect(b.parts.map(p => p.id)).toEqual(['morning', 'afternoon', 'evening'])
  })

  it('calls out a big change from today', () => {
    const b = tomorrowBrief(makeHourly(), makeDaily({ highs: [70, 50] }))
    expect(b.headline).toContain('Much colder than today.')
    expect(b.notable).toBe(true)
  })

  it('covers only what\'s left of today', () => {
    const b = buildBriefing({
      hourly: makeHourly(), daily: makeDaily(), yesterday: { max: 67 },
      todayStr: TODAY, nowHour: 15, day: 'today',
    })
    expect(b.parts.map(p => p.id)).toEqual(['afternoon', 'evening'])
    expect(b.headline).toBe('Sunny and mild right now.')
  })

  it('once the day is under way, says what it is like outside now, not the passed high', () => {
    const today = (fn) => (t, i, prev) => (t.startsWith(TODAY) ? fn(hourOf(t)) : prev)
    const b = buildBriefing({
      hourly: makeHourly({
        temperature_2m: today(h => (h < 12 ? 66 : h < 18 ? 48 : 34)),
        apparent_temperature: today(h => (h < 12 ? 64 : h < 18 ? 35 : 22)),
        wind_gusts_10m: today(h => (h >= 12 && h < 18 ? 35 : 15)),
      }),
      daily: makeDaily({ highs: [66, 50] }), yesterday: { max: 55 },
      todayStr: TODAY, nowHour: 15, day: 'today',
    })
    expect(b.headline).toBe('Cold and windy right now, feels like 35°. Even colder by 6 PM.')
    expect(b.toneF).toBe(48)
  })

  it('says when the wind eases, and uses the current reading when there is one', () => {
    const b = buildBriefing({
      hourly: makeHourly({ wind_gusts_10m: (t, i, prev) => (t.startsWith(TODAY) && hourOf(t) < 17 ? 40 : prev) }),
      daily: makeDaily(), yesterday: { max: 68 },
      current: { temperature_2m: 68, apparent_temperature: 68, wind_gusts_10m: 40 },
      todayStr: TODAY, nowHour: 13, day: 'today',
    })
    expect(b.headline).toBe('Mild and windy right now. Wind easing by 5 PM.')
  })

  it('compares with this time yesterday when nothing else changes', () => {
    const YESTERDAY = '2026-11-06'
    const b = buildBriefing({
      hourly: makeHourly({ temperature_2m: (t, i, prev) => (t.startsWith(YESTERDAY) ? 52 : prev) }, [YESTERDAY, TODAY, TOMORROW]),
      daily: makeDaily(), yesterday: { max: 55 },
      todayStr: TODAY, nowHour: 15, day: 'today',
    })
    expect(b.headline).toBe('Sunny and mild right now. Much warmer than this time yesterday.')
  })

  it('puts rain later today after the conditions now', () => {
    const b = buildBriefing({
      hourly: makeHourly({
        weather_code: on(TODAY, 17, 20, 63),
        precipitation_probability: on(TODAY, 17, 20, 80),
      }),
      daily: makeDaily(), yesterday: { max: 68 },
      todayStr: TODAY, nowHour: 13, day: 'today',
    })
    expect(b.headline).toBe('Sunny and mild right now. Rain from about 5 to 8 PM.')
  })

  it('keeps rain and the all-clear out of the watch-out lines', () => {
    const hazards = [
      { id: 'uv', level: 'warning', label: 'Very high UV' },
      { id: 'rain', level: 'caution', label: 'Rain' },
      { id: 'wind', level: 'caution', label: 'Windy' },
      { id: 'cold', level: 'info', label: 'Below freezing' },
      { id: 'dry', level: 'good', label: 'Dry' },
    ]
    const b = tomorrowBrief(makeHourly(), makeDaily(), { hazards })
    expect(b.watch.map(h => h.id)).toEqual(['uv', 'wind'])
    expect(b.tone).toBe('warning')
  })
})
