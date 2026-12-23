// The hours and days behind a Briefing chip, for the page it opens (ChipDetails.jsx).
// Pure, so it can be tested (chipDetail.test.js).

/** Heads-up lines judged against the date's normals: their page is the Averages. */
const AVERAGES_IDS = new Set(['warm-normal', 'cold-normal', 'record-high', 'record-low'])
export const opensAverages = (id) => AVERAGES_IDS.has(id)

const METRIC = {
  // Hazards (dayHazards)
  storm: 'rain', ice: 'rain', rain: 'rain', snow: 'snow', wind: 'wind',
  heat: 'feels', cold: 'temp', fog: 'fog', uv: 'uv', air: 'air',
  // Heads-up lines (dayHeadsUp)
  'swing-day': 'temp', 'swing-range': 'temp', 'cold-week': 'temp', 'warm-week': 'temp',
  'wet-week': 'rain', 'snow-week': 'snow', 'wind-week': 'wind',
}

const WEEK = {
  'cold-week': ['high', 'temperature_2m_max'],
  'warm-week': ['high', 'temperature_2m_max'],
  'wet-week': ['rain', 'precipitation_sum'],
  'snow-week': ['snow', 'snowfall_sum'],
  'wind-week': ['wind', 'wind_speed_10m_max'],
}

/**
 * The hours a chip is about: a hazard's own window, or the whole day for a heads-up.
 * @returns { metric, rows: [{ key, time, now, on, value, sub }] }; `on` marks the hours
 *          the hazard was called for (every hour, for a heads-up)
 */
export function chipRows({ kind, item, hourly, win, dateStr, nowIso, aqHourly }) {
  const metric = METRIC[item.id] ?? 'temp'
  const times = hourly?.time ?? []
  const idx = []
  if (kind === 'hazard' && win) {
    // Rain and the like are watched for from midnight, the rest from the morning.
    const from = Math.min(win.start, item.hits?.[0] ?? win.start)
    for (let i = from; i < win.end; i++) idx.push(i)
  } else {
    times.forEach((t, i) => { if (t.startsWith(dateStr)) idx.push(i) })
  }
  const aqi = new Map()
  if (metric === 'air') aqHourly?.time?.forEach((t, j) => aqi.set(t.slice(0, 13), aqHourly.us_aqi?.[j]))

  // Amounts are stamped at the end of the hour they fell in.
  const read = {
    temp:  (i) => [hourly.temperature_2m?.[i], hourly.apparent_temperature?.[i]],
    feels: (i) => [hourly.apparent_temperature?.[i] ?? hourly.temperature_2m?.[i]],
    rain:  (i) => [hourly.precipitation_probability?.[i], hourly.precipitation?.[i + 1] || null],
    snow:  (i) => [hourly.precipitation_probability?.[i], hourly.snowfall?.[i + 1] || null],
    wind:  (i) => [hourly.wind_gusts_10m?.[i] ?? hourly.wind_speed_10m?.[i]],
    fog:   (i) => [hourly.visibility?.[i]],
    uv:    (i) => [hourly.is_day?.[i] === 0 ? 0 : hourly.uv_index?.[i]],
    air:   (i) => [aqi.get(times[i].slice(0, 13))],
  }[metric]
  const hits = item.hits ? new Set(item.hits) : null
  const rows = idx.map((i) => {
    const [value, sub] = read(i)
    return {
      key: times[i], time: times[i], now: times[i].slice(0, 13) === nowIso?.slice(0, 13),
      on: hits ? hits.has(i) : true, value: value ?? null, sub: sub ?? null,
    }
  })
  return { metric, rows }
}

/** The week a "coldest day of the week" and the like was judged by, or null. */
export function chipWeek({ item, daily, dateStr }) {
  const [metric, field] = WEEK[item.id] ?? []
  if (!metric || !daily?.time) return null
  const rows = daily.time.slice(0, 7).map((date, i) => ({
    key: date,
    when: new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short' }),
    on: date === dateStr,
    value: daily[field]?.[i] ?? null,
  }))
  return { metric, rows }
}
