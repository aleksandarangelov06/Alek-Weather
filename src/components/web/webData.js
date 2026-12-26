import { pressureHours } from '../../utils/conditions'

export function currentHourIndex(hourly, timezone) {
  const now = new Date()
  const hour = now.toLocaleString('en-CA', { hour: '2-digit', hour12: false, timeZone: timezone }).replace(/^24$/, '00')
  const day = now.toLocaleDateString('en-CA', { timeZone: timezone })
  const idx = hourly.time.findIndex((t) => t.startsWith(`${day}T${hour}`))
  return idx === -1 ? 0 : idx
}

export function sliceHourly(hourly, start, count) {
  const take = (arr) => (arr ? arr.slice(start, start + count) : new Array(count).fill(null))
  return {
    time: hourly.time.slice(start, start + count),
    temp: take(hourly.temperature_2m),
    feels: take(hourly.apparent_temperature),
    code: take(hourly.weather_code),
    precip: take(hourly.precipitation_probability),
    isDay: take(hourly.is_day),
    wind: take(hourly.wind_speed_10m),
    gust: take(hourly.wind_gusts_10m),
    windDir: take(hourly.wind_direction_10m),
    humidity: take(hourly.relative_humidity_2m),
    uv: take(hourly.uv_index),
    pressure: take(pressureHours(hourly)),
    visibility: take(hourly.visibility),
  }
}

// The indexes in `hourly` that fall on a given calendar date ("YYYY-MM-DD").
export function hourIndexesForDate(hourly, date) {
  const out = []
  for (let i = 0; i < hourly.time.length; i++) {
    if (hourly.time[i].startsWith(date)) out.push(i)
  }
  return out
}

export function averageAt(series, indexes) {
  if (!series) return null
  let sum = 0, n = 0
  for (const i of indexes) {
    const v = series[i]
    if (v != null && Number.isFinite(v)) { sum += v; n++ }
  }
  return n ? sum / n : null
}

// "Mon", "Tue" … for a daily entry, or "Today" for the current date.
export function weekdayLabel(dateStr, timezone) {
  const date = new Date(`${dateStr}T12:00:00`)
  const today = new Date().toLocaleDateString('en-CA', { timeZone: timezone })
  if (dateStr === today) return 'Today'
  return date.toLocaleDateString('en-US', { weekday: 'short' })
}

// "Jul 28" for the secondary line under a weekday.
export function shortDate(dateStr) {
  return new Date(`${dateStr}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// Daylight span as "13h 42m", from the daily sunrise/sunset pair.
export function daylightLength(sunrise, sunset) {
  const ms = new Date(sunset) - new Date(sunrise)
  if (!Number.isFinite(ms) || ms <= 0) return null
  const mins = Math.round(ms / 60000)
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`
}

// The forecast location's wall clock right now, as "YYYY-MM-DDTHH:MM".
export function localNow(timezone) {
  const parts = {}
  for (const p of new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date())) parts[p.type] = p.value
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
}

export const naiveMinutes = (iso) => Date.UTC(
  +iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10), +iso.slice(11, 13), +iso.slice(14, 16),
) / 60000

// "3 PM" from a naive local timestamp.
export function hourLabel(iso) {
  const h = +iso.slice(11, 13)
  return `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`
}

export const METERS_PER_MILE = 1609.34
export const HPA_PER_INHG = 33.8639

/** Day `i`'s low and high. Today's take in the reading now, so it's never outside them. */
export function dayRange({ daily, current }, i) {
  const lo = daily.temperature_2m_min?.[i]
  const hi = daily.temperature_2m_max?.[i]
  const now = i === 0 ? current?.temperature_2m : null
  if (!Number.isFinite(now) || lo == null || hi == null) return { lo, hi }
  return { lo: Math.min(lo, now), hi: Math.max(hi, now) }
}
