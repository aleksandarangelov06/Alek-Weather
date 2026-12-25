// The next 48 hours as the Web style's hour graphs read them, and the helpers
// those graphs share (HomeHours.jsx, HoursExplorer.jsx).
import { getWeatherInfo, liveWeatherCode, nowcastHourlyCode, toTemp } from '../../utils/weatherCodes'
import { formatWind } from '../../utils/units'
import { currentHourIndex, hourLabel, weekdayLabel } from './webData'

const HOURS = 48
// The graphs' side margins, the same in each so their hours line up.
export const PAD_L = 34
export const PAD_R = 14

// "7:20 AM" from a local time.
export function formatClock(iso) {
  const h = +iso.slice(11, 13)
  return `${h % 12 || 12}:${iso.slice(14, 16)} ${h < 12 ? 'AM' : 'PM'}`
}

// The next 48 hours from the current one, with what each graph and the tip read.
export function buildHours(weather, radarClear) {
  const { hourly, current, timezone } = weather
  const minutely = weather.minutely_15
  const start = currentHourIndex(hourly, timezone)
  const n = Math.max(0, Math.min(HOURS, hourly.time.length - start))
  const hours = []
  for (let k = 0; k < n; k++) {
    const i = start + k
    const time = hourly.time[i]
    const code = k === 0
      ? (liveWeatherCode(current, minutely, radarClear) ?? hourly.weather_code[i])
      : nowcastHourlyCode(hourly.weather_code[i], minutely, time, current)
    hours.push({
      k,
      time,
      code,
      night: hourly.is_day?.[i] === 0,
      temp: k === 0 && Number.isFinite(current.temperature_2m) ? current.temperature_2m : hourly.temperature_2m[i],
      feels: k === 0 && Number.isFinite(current.apparent_temperature) ? current.apparent_temperature : hourly.apparent_temperature?.[i],
      pop: hourly.precipitation_probability?.[i] ?? 0,
      // Stamped at the end of the hour they fell in.
      amount: hourly.precipitation?.[i + 1] ?? 0,
      wind: k === 0 && Number.isFinite(current.wind_speed_10m) ? current.wind_speed_10m : hourly.wind_speed_10m?.[i],
      gust: hourly.wind_gusts_10m?.[i],
      dir: hourly.wind_direction_10m?.[i],
      uv: hourly.uv_index?.[i],
      snow: hourly.snowfall?.[i + 1] ?? 0,
      humidity: hourly.relative_humidity_2m?.[i],
    })
  }
  return hours
}

// Hours from the first hour to a local time ("2026-12-17T07:20"), fractional.
export function hoursFrom(first, iso) {
  return (Date.parse(`${iso}Z`) - Date.parse(`${first}Z`)) / 3600000
}

// When an hour is, as the graphs and highlights say it.
export function whenLabel(h, timezone) {
  return h.k === 0 ? 'Now' : `${weekdayLabel(h.time.slice(0, 10), timezone)} ${hourLabel(h.time)}`
}

/** An hour in words, for a screen reader on the graphs. */
export function describeHour(h, unit, units, timezone) {
  return [
    `${whenLabel(h, timezone)}: ${getWeatherInfo(h.code, h.night).label}, ${toTemp(h.temp, unit)}°`,
    h.feels != null && `feels like ${toTemp(h.feels, unit)}°`,
    `${h.pop}% chance of precipitation`,
    h.wind != null && `wind ${formatWind(h.wind, units)}`,
  ].filter(Boolean).join(', ')
}
