/** The forecast with only its first `n` days, for a layout made for that many. */
export function firstDays(weather, n) {
  const last = weather?.daily?.time?.[n - 1]
  if (!last || weather.daily.time.length === n) return weather
  const cut = (table, end) => Object.fromEntries(
    Object.entries(table).map(([key, v]) => [key, Array.isArray(v) ? v.slice(0, end) : v]),
  )
  const after = weather.hourly?.time?.findIndex((t) => t.slice(0, 10) > last) ?? -1
  return { ...weather, daily: cut(weather.daily, n), hourly: after < 0 ? weather.hourly : cut(weather.hourly, after) }
}
