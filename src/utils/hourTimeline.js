// The hour-by-hour timeline's readings, words and sky bands. Pure, so it can be tested
// (dayPage.test.js); HourTimeline.jsx draws it on the home screen and on a day's page.
import { toTemp, WEATHER_LABELS } from './weatherCodes'
import { unitText, unitSuffix } from './units'

export const METRICS = [
  { id: 'temp',     key: 'temperature_2m',            temp: true },
  { id: 'feels',    key: 'apparent_temperature',      temp: true },
  { id: 'precip',   key: 'precipitation_probability', scale: () => [0, 100] },
  { id: 'wind',     key: 'wind_speed_10m',            scale: (peak) => [0, Math.max(peak, 25)] },
  { id: 'humidity', key: 'relative_humidity_2m',      scale: () => [0, 100] },
  { id: 'uv',       key: 'uv_index',                  scale: () => [0, 11] },
]

export const METRIC_CHIP = { temp: 'Temp', feels: 'Feels', precip: 'Precip', wind: 'Wind', humidity: 'Humidity', uv: 'UV' }

export function metricName(id, unit, units) {
  switch (id) {
    case 'temp':     return `Temperature (°${unit})`
    case 'feels':    return `Feels like (°${unit})`
    case 'precip':   return 'Chance of precipitation (%)'
    case 'wind':     return `Wind (${unitSuffix('wind', units)})`
    case 'humidity': return 'Humidity (%)'
    default:         return 'UV index'
  }
}

export function metricText(id, v, unit, units) {
  if (v == null || !Number.isFinite(v)) return '-'
  switch (id) {
    case 'temp':
    case 'feels':    return `${toTemp(v, unit)}°`
    case 'wind':     return unitText('wind', v, units)
    case 'uv':       return String(Math.round(v))
    default:         return `${Math.round(v)}%`
  }
}

// Fewer degrees than this between coldest and warmest don't fill the row, so a flat day looks flat.
const TEMP_SPAN = 8

/**
 * Where each reading sits along its row, 0 to 1, by the number shown rather than the one behind
 * it: two hours that both say 18° line up. `scale` is the reading's fixed ends, if it has any.
 */
export function pillPlaces(metric, values, unit, units, scale = null) {
  const shown = (v) => Number.parseFloat(metricText(metric.id, v, unit, units))
  const all = values.map(shown)
  const ends = scale ? scale.map(shown) : all.filter(Number.isFinite)
  let lo = Math.min(...ends)
  let hi = Math.max(...ends)
  const slack = metric.temp ? (TEMP_SPAN - (hi - lo)) / 2 : 0
  if (slack > 0) { lo -= slack; hi += slack }
  return all.map((v) => (!Number.isFinite(v) || !(hi > lo) ? 0.5 : Math.min(1, Math.max(0, (v - lo) / (hi - lo)))))
}

/**
 * Each row's piece of the one line that runs down through the pills, in a 100 by 100 box. Rows
 * meet halfway between their pills, so the pieces join into a smooth curve whatever their heights.
 */
export function threadPaths(places) {
  const x = places.map((p) => Math.round(p * 1000) / 10)
  const meet = (a, b) => Math.round((x[a] + x[b]) * 5) / 10
  return x.map((at, i) => {
    const from = i > 0 ? `${meet(i - 1, i)} 0` : `${at} 50`
    const to = i < x.length - 1 ? `${meet(i, i + 1)} 100` : `${at} 50`
    return `M ${from} Q ${at} 50 ${to}`
  })
}

const CHANCE_FROM = 20 // as in the daily list

const LIGHT_RAIN = new Set([51, 61, 80])

/** Cloud for an hour of light rain whose chance is too low to mention, as in the daily list:
    a rain band there would start before the rain the day's page says is coming. */
export const settledCode = (code, chance) => (LIGHT_RAIN.has(code) && Number.isFinite(chance) && chance < CHANCE_FROM ? 3 : code)

/** The chances with repeats left out: one is given again only when it changes, or beside a new
    band (`runs`, from rowRuns). */
export const freshChances = (chances, runs) =>
  chances.map((c, r) => (r > 0 && c === chances[r - 1] && !runs.some((b) => b.start === r) ? null : c))

/** Each row's chance of rain or snow, the highest in its hours, or null when it's too low to
    mention. With `live` the first row is now: what's falling is known, so it has none. */
export function rowChances(chances, count, step, live = false) {
  return timelineRows(count, step, live).map((hour, row) => {
    if (live && row === 0) return null
    const top = Math.max(0, ...chances.slice(hour, Math.min(count, hour + step)).filter(Number.isFinite))
    return top >= CHANCE_FROM ? Math.round(top) : null
  })
}

/** The hours drawn as rows: every `step`th of `count`. With `live` the first is now, on its own,
    and the steps begin at the next hour, so what's about to start isn't skipped over. */
export function timelineRows(count, step, live = false) {
  const rows = live && count > 0 ? [0] : []
  for (let i = rows.length; i < count; i += step) rows.push(i)
  return rows
}

/** The readings on offer: only those this forecast carries for these hours. */
export function hourMetrics(hourly, start, count, step) {
  const rows = timelineRows(count, step)
  return METRICS.filter(m => m.id === 'temp' || rows.some(i => Number.isFinite(hourly[m.key]?.[start + i])))
}

/**
 * "3 PM" from the forecast's own local time ("2026-12-22T15:00"). Read from the text: a
 * Date would take it as the phone's time zone, which is wrong for a place in another one.
 */
export function hourText(iso) {
  const h = Number(iso.slice(11, 13))
  return `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`
}

const BAR_TONE = {
  0: 'clear', 1: 'mainly', 2: 'partly', 3: 'overcast',
  4: 'haze', 5: 'haze', 6: 'haze',
  45: 'fog', 48: 'fog',
  51: 'rain-light', 53: 'rain-light', 55: 'rain',
  56: 'ice', 57: 'ice', 66: 'ice', 67: 'ice',
  61: 'rain-light', 63: 'rain', 65: 'rain-heavy',
  80: 'rain-light', 81: 'rain', 82: 'rain-heavy',
  68: 'snow-light', 76: 'snow-heavy',
  71: 'snow-light', 73: 'snow', 75: 'snow-heavy', 77: 'snow-light',
  85: 'snow-light', 86: 'snow-heavy',
  95: 'storm', 96: 'storm', 97: 'storm', 99: 'storm',
}
// Names a band shortens, so each fits a narrow band in two lines. Its color says how heavy it is.
const BAND_NAME = {
  56: 'Freezing Drizzle', 66: 'Freezing Rain', 85: 'Snow Showers', 86: 'Heavy Snow',
  95: 'Stormy', 96: 'Heavy Storms', 99: 'Severe Storms',
}
// Light and regular ice share a color, so a band tall enough for three lines says which it is.
const TALL_NAME = { 56: WEATHER_LABELS[56], 66: WEATHER_LABELS[66] }
/** Every word a band can show: the bands are as wide as the longest, whatever the forecast. */
export const BAND_WORDS = [...new Set(
  ['Sunny', ...Object.entries(WEATHER_LABELS).flatMap(([code, label]) => (BAND_NAME[code] ?? label).split(' '))],
)]

const DRY_TONES = new Set(['sunny', 'clear', 'mainly', 'partly', 'overcast', 'fog', 'haze'])

/** The sky in bands, one per stretch of the same weather: { tone, label, icon, start, end }, and
    `tall`, a fuller name for a band with room for three lines. An hour with `maybe` ("Maybe rain")
    is in a band of that name, whatever its code. */
export function skyRuns(infos, isDay) {
  const runs = []
  infos.forEach(({ code, label, icon, maybe }, i) => {
    if (maybe) {
      const prev = runs[runs.length - 1]
      if (prev?.tone === 'maybe' && prev.label === maybe) prev.end = i + 1
      else runs.push({ tone: 'maybe', label: maybe, icon, start: i, end: i + 1 })
      return
    }
    // Clear and mainly clear read as one stretch of sky: sunny by day, clear after dark.
    const sky = BAR_TONE[code] ?? 'clear'
    const isClear = sky === 'clear' || sky === 'mainly'
    const tone = !isClear ? sky : isDay[i] === 0 ? 'clear' : 'sunny'
    const last = runs[runs.length - 1]
    if (last && last.tone === tone) last.end = i + 1
    else runs.push({ tone, label: tone === 'sunny' ? 'Sunny' : tone === 'clear' ? 'Clear' : BAND_NAME[code] ?? label, icon: tone === 'sunny' ? 'sun' : tone === 'clear' ? 'moon' : icon, start: i, end: i + 1, ...(TALL_NAME[code] && { tall: TALL_NAME[code] }) })
  })
  // A one-hour blip of dry sky joins the band before it, so the strip reads in stretches.
  // Rain, snow, ice and storms always keep their own band, however short.
  for (let k = runs.length - 1; k > 0; k--) {
    const r = runs[k]
    if (r.end - r.start === 1 && DRY_TONES.has(r.tone) && DRY_TONES.has(runs[k - 1].tone)) {
      runs[k - 1].end = r.end
      runs.splice(k, 1)
    }
  }
  if (runs.length > 1 && runs[0].end - runs[0].start === 1 && DRY_TONES.has(runs[0].tone) && DRY_TONES.has(runs[1].tone)) {
    runs[1].start = 0
    runs.shift()
  }
  // Neighbours left with the same tone after that become one band.
  for (let k = runs.length - 1; k > 0; k--) {
    if (runs[k].tone === runs[k - 1].tone) { runs[k - 1].end = runs[k].end; runs.splice(k, 1) }
  }
  return runs
}

// Lightest to heaviest: which of two bands sharing a row gets it. Dry skies all count as 0.
const WET_RANK = ['rain-light', 'snow-light', 'rain', 'snow', 'ice', 'rain-heavy', 'snow-heavy', 'storm']
const wetRank = (run) => WET_RANK.indexOf(run.tone) + 1

/**
 * The bands fitted to rows of `step` hours, so none is a sliver: { ..., start, end } in rows.
 * A row takes the heaviest weather in its hours, else the sky at its own hour. With `live` the
 * first row is only the sky now (see timelineRows).
 */
export function rowRuns(runs, count, step, live = false) {
  const out = []
  timelineRows(count, step, live).forEach((hour, row) => {
    const to = live && row === 0 ? 1 : Math.min(count, hour + step)
    let pick = runs.find(r => r.start <= hour && hour < r.end)
    for (const r of runs) {
      if (r.start < to && r.end > hour && wetRank(r) > wetRank(pick)) pick = r
    }
    const last = out[out.length - 1]
    if (last?.tone === pick.tone) last.end = row + 1
    else out.push({ ...pick, start: row, end: row + 1 })
  })
  return out
}

// A band's height: its padding and gap, then its name at a line a word (px, as in
// 22-redesign.css).
const BAND_BASE = 20, BAND_LINE = 16

/** The least height of each row (px), so every band has room for its whole name. */
export function rowHeights(runs) {
  return runs.flatMap(({ start, end, label, tall }) => {
    const name = (end - start >= 2 && tall) || label
    const need = BAND_BASE + BAND_LINE * Math.min(3, name.split(' ').length)
    return Array(end - start).fill(Math.ceil(need / (end - start)))
  })
}
