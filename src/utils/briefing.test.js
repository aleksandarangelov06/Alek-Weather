import { describe, it, expect } from 'vitest'
import { nightAhead, unsaidWatch, afterSunset, buildBriefing, outfitFor, highPhrase, placeNow, warmerDressed } from './briefing'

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

// Times hold together with a no-break space; the tests read them with a plain one.
const text = (b) => b.headline.replace(/\u00a0/g, ' ')

const tomorrowBrief = (hourly, daily = makeDaily(), extra = {}) =>
  buildBriefing({ hourly, daily, todayStr: TODAY, nowHour: 19, day: 'tomorrow', ...extra })

describe('rain and snow on one day', () => {
  const wet = (...spans) => makeHourly({
    weather_code: (t, i, prev) => spans.reduce((v, [from, to, code]) => on(TODAY, from, to, code)(t, i, v), prev),
    precipitation_probability: (t, i, prev) => spans.reduce((v, [from, to]) => on(TODAY, from, to, 80)(t, i, v), prev),
  })
  const at = (nowHour, ...spans) => text(buildBriefing({ hourly: wet(...spans), daily: makeDaily(), todayStr: TODAY, nowHour, day: 'today' }))
  it('gives each its own hours, from the one falling now', () => {
    expect(at(1, [0, 7, 61], [13, 14, 71], [17, 18, 71])).toMatch(/^Rain until 7 AM, then snow from 1 to 6 PM\./)
  })
  it('joins them when one turns into the other', () => {
    expect(at(1, [0, 10, 61], [10, 15, 73])).toMatch(/^Rain until 10 AM, then snow until 3 PM\./)
    expect(at(1, [9, 14, 61], [14, 24, 73])).toMatch(/^Rain from 9 AM to 2 PM, then snow\./)
  })
  it('names both when they trade places all day', () => {
    expect(at(1, [8, 10, 61], [10, 12, 73], [12, 15, 61])).toMatch(/^Rain and snow from 8 AM to 3 PM\./)
  })
})

describe('boots or an umbrella', () => {
  const bring = (nowHour, ...spans) => buildBriefing({
    hourly: makeHourly({
      weather_code: (t, i, prev) => spans.reduce((v, [from, to, code]) => on(TODAY, from, to, code)(t, i, v), prev),
      precipitation_probability: (t, i, prev) => spans.reduce((v, [from, to]) => on(TODAY, from, to, 80)(t, i, v), prev),
    }),
    daily: makeDaily(), todayStr: TODAY, nowHour, day: 'today',
  }).outfit.accessory
  it('goes by what is falling now, not the snow after it', () => {
    expect(bring(16, [14, 18, 61], [18, 24, 71])).toBe('umbrella')
    expect(bring(18, [14, 18, 61], [18, 24, 71])).toBe('boots')
  })
  it('looks a few hours ahead when it is dry', () => {
    expect(bring(12, [14, 18, 71])).toBe('boots')
    expect(bring(12, [20, 24, 71])).toBeNull()
    expect(bring(12, [20, 24, 61])).toBe('umbrella')
  })
  it('leaves rain after midnight for the morning', () => {
    const hourly = makeHourly({ weather_code: on(TOMORROW, 2, 6, 61), precipitation_probability: on(TOMORROW, 2, 6, 80) })
    expect(buildBriefing({ hourly, daily: makeDaily(), todayStr: TODAY, nowHour: 22, day: 'today' }).outfit.accessory).toBeNull()
  })
})

describe('warmerDressed', () => {
  it('compares what is put on, not only the temperature', () => {
    expect(warmerDressed('coat', 'jacket')).toBe(true)
    expect(warmerDressed('jacket', 'coat')).toBe(false)
    expect(warmerDressed('mitten', 'beanie')).toBe(false)
  })
})

describe('afterSunset', () => {
  it('turns true at today\'s sunset', () => {
    const daily = makeDaily()
    expect(afterSunset({ daily, todayStr: TODAY, nowIso: `${TODAY}T16:49` })).toBe(false)
    expect(afterSunset({ daily, todayStr: TODAY, nowIso: `${TODAY}T16:50` })).toBe(true)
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

describe('highPhrase', () => {
  const say = (high, ref) => highPhrase({ high, ref, refWord: 'today', fmt: (f) => `${f}°` })
  it('gives the high, and the one before only when it differs enough', () => {
    expect(say(57, 48)).toBe('high of 57°, up from 48° today')
    expect(say(40, 60)).toBe('high of 40°, down from 60° today')
    expect(say(57, 55)).toBe('high of 57°')
    expect(say(57, null)).toBe('high of 57°')
    expect(say(null, 48)).toBeNull()
  })
})

describe('buildBriefing', () => {
  it('says so when tomorrow is an ordinary day', () => {
    const b = tomorrowBrief(makeHourly())
    expect(text(b)).toBe('Sunny, high of 68°.')
    expect(b.notable).toBe(false)
    expect(b.parts.map(p => p.id)).toEqual(['morning', 'afternoon', 'evening'])
  })

  it('leads with when the rain stops, and packs an umbrella', () => {
    const b = tomorrowBrief(makeHourly({
      weather_code: on(TOMORROW, 6, 11, 63),
      precipitation_probability: on(TOMORROW, 6, 11, 80),
    }))
    expect(text(b)).toBe('Rain until 11 AM, then dry. High of 68°.')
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
    expect(text(b)).toBe('Rain from 2 to 5 PM. High of 68°.')
  })

  it('says when a wet day starts while it is still dry', () => {
    const say = (extra = {}, sky = 3) => text(buildBriefing({
      hourly: makeHourly({
        weather_code: on(TODAY, 2, 24, 63),
        precipitation_probability: (t, i, prev) => on(TODAY, 3, 24, 80)(t, i, on(TODAY, 2, 3, 50)(t, i, prev)),
      }),
      daily: makeDaily(), todayStr: TODAY, nowHour: 1, day: 'today', liveCode: sky, ...extra,
    }))
    expect(say()).toBe('Rain likely around 3 AM, then most of the day. High of 68°.')
    // The rain card above has the start, or it's here already.
    expect(say({ startSaid: true })).toBe('Rain most of the day. High of 68°.')
    expect(say({}, 63)).toBe('Rain most of the day. High of 68°.')
  })

  it('treats a small chance as a maybe', () => {
    const b = tomorrowBrief(makeHourly({
      weather_code: on(TOMORROW, 13, 16, 61),
      precipitation_probability: on(TOMORROW, 13, 16, 30),
    }))
    expect(text(b)).toBe('A chance of rain in the afternoon. High of 68°.')
    expect(b.outfit.text).toBe('Light layers, an umbrella just in case')
    expect(b.notable).toBe(false)
  })

  it('dresses for a cold morning and says it warms up', () => {
    const b = tomorrowBrief(makeHourly({
      apparent_temperature: (t) => (!t.startsWith(TOMORROW) ? 68 : hourOf(t) < 12 ? 35 : hourOf(t) < 18 ? 60 : 50),
    }))
    expect(text(b)).toBe('Sunny, feels like 35° in the morning and 60° by afternoon.')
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
    expect(text(b)).toBe('Sunny, high of 50°, down from 70° today.')
    expect(b.notable).toBe(true)
  })

  it('covers only what\'s left of today', () => {
    const b = buildBriefing({
      hourly: makeHourly(), daily: makeDaily(), yesterday: { max: 67 },
      todayStr: TODAY, nowHour: 15, day: 'today',
    })
    expect(b.parts.map(p => p.id)).toEqual(['afternoon', 'evening'])
    expect(text(b)).toBe('Sunny and mild.')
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
    expect(text(b)).toBe('Cold and windy, feels like 35°, down to 22° by 6 PM.')
    expect(b.toneF).toBe(48)
  })

  it('says when the wind eases, and uses the current reading when there is one', () => {
    const b = buildBriefing({
      hourly: makeHourly({ wind_gusts_10m: (t, i, prev) => (t.startsWith(TODAY) && hourOf(t) < 17 ? 40 : prev) }),
      daily: makeDaily(), yesterday: { max: 68 },
      current: { temperature_2m: 68, apparent_temperature: 68, wind_gusts_10m: 40 },
      todayStr: TODAY, nowHour: 13, day: 'today',
    })
    expect(text(b)).toBe('Mild and windy. Calmer by 5 PM.')
  })

  it('compares with this time yesterday when nothing else changes', () => {
    const YESTERDAY = '2026-11-06'
    const b = buildBriefing({
      hourly: makeHourly({ temperature_2m: (t, i, prev) => (t.startsWith(YESTERDAY) ? 52 : prev) }, [YESTERDAY, TODAY, TOMORROW]),
      daily: makeDaily(), yesterday: { max: 55 },
      todayStr: TODAY, nowHour: 15, day: 'today',
    })
    expect(text(b)).toBe('Sunny and mild. 16° warmer than this time yesterday.')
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
    expect(text(b)).toBe('Rain from 5 to 8 PM. Sunny and mild for now.')
  })

  it('names the dry start when rain comes later and stays', () => {
    const b = tomorrowBrief(makeHourly({
      weather_code: on(TOMORROW, 13, 24, 80), precipitation_probability: on(TOMORROW, 13, 24, 70),
    }), makeDaily({ highs: [48, 57] }))
    expect(text(b)).toBe('Dry until 1 PM, then showers. High of 57°, up from 48° today.')
    expect(b.headline).toContain('1\u00a0PM')
  })

  it('leaves the comparison to a chip that says how unusual the day is', () => {
    const b = tomorrowBrief(makeHourly(), makeDaily({ highs: [48, 68] }), { heads: [{ id: 'record-high', tone: 'hot' }] })
    expect(text(b)).toBe('Sunny, high of 68°.')
  })

  it('on a quiet day, says where the temperature is heading', () => {
    const cold = makeHourly({
      temperature_2m: (t) => { const h = hourOf(t); return h < 7 ? 34 : h < 12 ? 40 : h < 17 ? 46 : h < 21 ? 42 : 37 },
      apparent_temperature: (t) => { const h = hourOf(t); return h < 12 ? 36 : h < 17 ? 42 : 37 },
    })
    const at = (nowHour) => text(buildBriefing({ hourly: cold, daily: makeDaily(), todayStr: TODAY, nowHour, day: 'today' }))
    expect(at(9)).toBe('Sunny but cold, 46° at best today.')
    expect(at(19)).toBe('Clear and cold tonight, down to 34°.')
  })

  it('leads with rain that is already falling', () => {
    const b = buildBriefing({
      hourly: makeHourly({ weather_code: on(TODAY, 0, 16, 63), precipitation_probability: on(TODAY, 0, 16, 90) }),
      daily: makeDaily(), todayStr: TODAY, nowHour: 13, day: 'today',
    })
    expect(text(b)).toBe('Rain until 4 PM, then dry.')
  })

  it('calls an evening of rain tonight', () => {
    const b = buildBriefing({
      hourly: makeHourly({ weather_code: () => 63, precipitation_probability: () => 90 }),
      daily: makeDaily(), todayStr: TODAY, nowHour: 19, day: 'today',
    })
    expect(text(b)).toBe('Rain tonight.')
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

describe('unsaidWatch', () => {
  const ids = (o) => unsaidWatch(o).map(w => (w.h ?? w.x).id)
  const heads = [{ id: 'record-high', tone: 'hot' }, { id: 'swing-day', tone: 'hot' }]
  it('leaves out what the headline says', () => {
    expect(ids({ headline: 'Dry until 1 PM, then showers. High of 57°, up from 48° today.', heads, hazards: [{ id: 'rain', level: 'info' }, { id: 'wind', level: 'caution' }] }))
      .toEqual(['record-high', 'wind'])
  })
  it('always keeps a serious hazard', () => {
    expect(ids({ headline: 'Heavy rain most of the day.', hazards: [{ id: 'rain', level: 'warning' }] })).toEqual(['rain'])
  })
  it('keeps a big change the headline leaves out', () => {
    expect(ids({ headline: 'Sunny and mild.', heads: heads.slice(1) })).toEqual(['swing-day'])
  })
})

describe('nightAhead', () => {
  const time = [TODAY, '2026-11-08'].flatMap(d => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, '0')}:00`))
  const temps = time.map((_, i) => 40 + Math.abs(i - 30)) // coldest at 6 AM
  const hourly = { time, temperature_2m: temps, weather_code: time.map(() => 3), is_day: time.map(() => 0) }
  const at = (nowHour) => nightAhead({ hourly, todayStr: TODAY, nowHour })

  it('waits for the evening', () => expect(at(17)).toBeNull())
  it('runs to tomorrow morning, with the low still to come', () => {
    expect(at(18).parts.map(p => p.id)).toEqual(['evening', 'overnight', 'morning'])
    expect(at(18)).toMatchObject({ from: 18, to: 34, low: 40, lowAt: '6 AM' })
  })
  it('folds the last hour of the evening into the night', () => {
    expect(at(21).spans.map(p => [p.id, p.from, p.to])).toEqual([['overnight', 21, 30], ['morning', 30, 34]])
    expect(at(23).parts.map(p => p.id)).toEqual(['overnight', 'morning'])
  })
  it('names no hour when it only warms from here', () => {
    const warming = { ...hourly, temperature_2m: time.map((_, i) => i) }
    expect(nightAhead({ hourly: warming, todayStr: TODAY, nowHour: 20 })).toMatchObject({ low: 20, lowAt: null })
  })
  it('needs the hours to be there', () => {
    expect(nightAhead({ hourly: { ...hourly, time: time.slice(0, 24) }, todayStr: TODAY, nowHour: 21 })).toBeNull()
  })
})

describe('a chance of rain late in the evening', () => {
  const time = [TODAY, '2026-11-08'].flatMap(d => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, '0')}:00`))
  const say = (...wetAt) => buildBriefing({
    hourly: {
      time, temperature_2m: time.map(() => 50), apparent_temperature: time.map(() => 50), is_day: time.map(() => 0),
      weather_code: time.map((_, i) => (wetAt.includes(i) ? 80 : 3)),
      precipitation_probability: time.map((_, i) => (wetAt.includes(i) ? 30 : 0)),
    },
    daily: makeDaily(), todayStr: TODAY, nowHour: 21, day: 'today',
  }).headline
  it('is before midnight when it ends by then', () => expect(say(22, 23)).toMatch(/^A chance of showers before midnight\./))
  it('is overnight when it goes on past it', () => expect(say(23, 24, 25)).toMatch(/^A chance of showers overnight\./))
})
