// The app's own reading, for the Android widgets, notifications and watch: the weather as the
// page shows it, with the radar's and the stations' say already in. While the app is closed the
// phone makes its own (WidgetData.kt).
import { liveWeatherCode, nowcastHourlyCode } from './weatherCodes'

// What WidgetSnapshot (WidgetModel.kt) and the notices (WeatherCheckWorker.kt) read.
const CURRENT = ['time', 'temperature_2m', 'apparent_temperature', 'is_day', 'relative_humidity_2m',
  'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'pressure_msl', 'severe_storm']
const HOURLY = ['time', 'temperature_2m', 'apparent_temperature', 'precipitation_probability', 'is_day', 'pressure_msl', 'dew_point_2m',
  'uv_index', 'relative_humidity_2m', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m']
const DAILY = ['time', 'weather_code', 'temperature_2m_max', 'temperature_2m_min', 'precipitation_probability_max',
  'precipitation_sum', 'snowfall_sum', 'wind_speed_10m_max', 'sunrise', 'sunset']
const HOURS = 48
// From the top of this hour: the three hours a notice of rain looks ahead, wherever in it now is.
const STEPS = 16
const SEVERITY = { Extreme: 4, Severe: 3, Moderate: 2, Minor: 1 }

const pick = (from, keys, cut = (v) => v) =>
  Object.fromEntries(keys.filter((k) => from[k] != null).map((k) => [k, cut(from[k])]))

/** The one alert a widget has room for: the most severe, then the soonest to end. */
export function widgetAlert(alerts, now = Date.now()) {
  const rows = (alerts ?? []).flatMap(({ id, properties: p = {} }) => {
    const until = p.ends ?? p.expires ?? null
    const ends = until ? Date.parse(until) : Infinity
    return p.event && !(ends <= now) ? [{ id, event: p.event, until, ends, rank: SEVERITY[p.severity] ?? 0 }] : []
  })
  rows.sort((a, b) => b.rank - a.rank || (a.ends < b.ends ? -1 : a.ends > b.ends ? 1 : 0))
  if (!rows.length) return null
  const { id, event, until } = rows[0]
  return { id: id ?? null, event, until }
}

/** Null until there is a whole forecast to give. */
export function widgetReading({ location, weather, airQuality, alerts, radarClear, source, updated }) {
  const { current, hourly, daily, minutely_15: minutely, timezone } = weather ?? {}
  if (!location || !updated || !current?.time || !hourly?.time || !daily?.time) return null
  const hour = `${current.time.slice(0, 13)}:00`
  const from = hourly.time.indexOf(hour)
  if (from === -1) return null
  const cut = (v) => v.slice(from, from + HOURS)
  const hours = pick(hourly, HOURLY, cut)
  hours.weather_code = cut(hourly.weather_code).map((code, i) => nowcastHourlyCode(code, minutely, hours.time[i], current))
  if (current.dew_point_2m != null && hours.dew_point_2m) hours.dew_point_2m[0] = current.dew_point_2m
  const step = minutely?.precipitation ? minutely.time.findIndex((t) => t >= hour) : -1
  return {
    lat: location.latitude,
    lon: location.longitude,
    fetchedAt: updated,
    source,
    forecast: {
      timezone,
      current: { ...pick(current, CURRENT), weather_code: liveWeatherCode(current, minutely, radarClear) },
      hourly: hours,
      daily: pick(daily, DAILY),
      ...(step >= 0 && { minutely_15: pick(minutely, ['time', 'precipitation'], (v) => v.slice(step, step + STEPS)) }),
    },
    aqi: airQuality?.us_aqi != null ? { us_aqi: airQuality.us_aqi } : null,
    alert: widgetAlert(alerts),
  }
}
