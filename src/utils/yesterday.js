// Yesterday's high and low as a station measured them. They never change once the day is
// over, so each place asks once a day.
const KEY = 'alek-weather-yesterday'
const MAX_ENTRIES = 10
// Fewer hours than this with a reading could have missed the high or the low.
const MIN_HOURS = 20

function readAll() {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return Array.isArray(all) ? all : []
  } catch {
    return []
  }
}

export function measuredYesterday(place, date) {
  const hit = readAll().find((e) => e?.place === place && e.date === date)
  return hit ? { date, max: hit.max, min: hit.min } : null
}

export function rememberYesterday(place, { date, max, min }) {
  const rest = readAll().filter((e) => e?.place !== place)
  try {
    localStorage.setItem(KEY, JSON.stringify([{ place, date, max, min }, ...rest].slice(0, MAX_ENTRIES)))
  } catch { /* storage off: asked again next load */ }
}

// The moment a local date begins in a time zone.
export function dayStart(date, timezone) {
  const wall = Date.parse(`${date}T00:00:00Z`)
  const offset = (at) => Date.parse(`${new Date(at).toLocaleString('sv', { timeZone: timezone }).replace(' ', 'T')}Z`) - at
  // Twice: the first guess can sit on the other side of a clock change.
  return new Date(wall - offset(wall - offset(wall)))
}

// The high and low (°F) of a day's [{ at, tempC }], or null when too much of it is missing.
export function dayRange(date, readings) {
  const good = readings.filter((r) => Number.isFinite(r.tempC) && r.at)
  if (new Set(good.map((r) => r.at.slice(0, 13))).size < MIN_HOURS) return null
  const temps = good.map((r) => r.tempC * 9 / 5 + 32)
  return { date, max: Math.max(...temps), min: Math.min(...temps) }
}
