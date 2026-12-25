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
 *          the hazard was called for (every hour, for a heads-up). `end` is { time, value }
 *          at the close of the last hour, for a chart to run up to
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
  const last = idx.at(-1)
  const end = last == null ? null : { time: times[last + 1] ?? times[last], value: (times[last + 1] && read(last + 1)[0]) ?? read(last)[0] ?? null }
  return { metric, rows, end }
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

const upper = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s)
// "Up to" to "up to", but "UV" and "AQI" as they are.
const lower = (s) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s)

/**
 * The page's opening: a sentence with when it comes and how much, then the advice.
 * "From 10 PM, up to 100% chance." and "Lightning, stay near shelter."
 */
export function chipLead({ kind, item, live }) {
  const parts = (item.detail ?? '').split(' · ').filter(Boolean)
  if (kind !== 'hazard') return { lead: `${item.detail}.`, note: null }
  const when = live ? item.when : `Tomorrow ${lower(item.when)}`
  const figure = /\d/.test(parts[0] ?? '') ? parts.shift() : null
  return {
    lead: `${[when, figure && lower(figure)].filter(Boolean).join(', ')}.`,
    note: parts.length ? `${upper(parts.join(', '))}.` : null,
  }
}

/**
 * The hours in stretches: those the hazard is on for, or not, or those at one level when
 * the rows have a `label` and `color`. Each is { on, label, color, start, count }.
 */
export function onRuns(rows) {
  const out = []
  rows.forEach((r, i) => {
    const last = out[out.length - 1]
    if (last && last.on === r.on && last.label === r.label && last.color === r.color) last.count++
    else out.push({ on: r.on, label: r.label, color: r.color, start: i, count: 1 })
  })
  return out
}

/**
 * The hours to label under a chart, evenly spaced from its start to its end: five where they
 * can be (6 AM, 10 AM, 2 PM, 6 PM, 10 PM). An odd number of hours rounds to the nearest whole one.
 */
export function barTicks({ hours, end }) {
  const all = [...hours, end]
  const n = hours.length
  const gaps = n < 4 ? n : [4, 5, 3].find(k => n % k === 0) ?? 4
  return Array.from({ length: gaps + 1 }, (_, i) => ({ ...all[Math.round((i / gaps) * n)], at: (i / gaps) * 100 }))
}

/** The parts of the day, with where each starts and ends along the hours. */
export function dayParts(hours) {
  const out = []
  hours.forEach((h, i) => {
    const hour = +h.time.slice(11, 13)
    const name = hour < 6 ? 'Overnight' : hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Evening'
    const last = out[out.length - 1]
    if (last?.name === name) last.end = i + 1
    else out.push({ name, start: i, end: i + 1 })
  })
  return out
}

// How high the curve gets under a label centered on `px`, so the label can sit clear of it.
export function topNear(pts, px, reach = 20) {
  const at = (x) => {
    const i = pts.findIndex(p => p[0] >= x)
    if (i <= 0) return pts[i === 0 ? 0 : pts.length - 1][1]
    const [a, b] = [pts[i - 1], pts[i]]
    return a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1])
  }
  return Math.min(at(px - reach), at(px), at(px + reach), ...pts.filter(p => Math.abs(p[0] - px) < reach).map(p => p[1]))
}
