const UOM_TO_CANONICAL = {
  'wmoUnit:degC':   (v) => v * 9 / 5 + 32,  // → °F
  'wmoUnit:km_h-1': (v) => v * 0.621371,    // → mph
  'wmoUnit:mm':     (v) => v / 25.4,        // → inches
  'wmoUnit:Pa':     (v) => v / 100,         // → hPa
}

const DURATION_RE = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/

const MAX_SPAN_HOURS = 24 * 14

function durationHours(iso) {
  const m = DURATION_RE.exec(iso ?? '')
  if (!m) return 0
  const [, days, hours, minutes] = m
  return Number(days ?? 0) * 24 + Number(hours ?? 0) + Number(minutes ?? 0) / 60
}

// One forecast asks for the same few hundred hours thousands of times, and toLocaleString
// builds a formatter for each: enough to freeze the loading screen on a phone. So there's one
// formatter per time zone, and each answer is kept. UTC offsets and clock changes all fall on
// quarter hours, so every moment within one shares its answer.
const QUARTER_MS = 15 * 60000
const MAX_KEPT_KEYS = 4000
const zones = new Map() // timezone → { format, keys: quarter → key }

function zoneOf(timezone) {
  let zone = zones.get(timezone)
  if (!zone) {
    const format = new Intl.DateTimeFormat('sv', {
      timeZone: timezone, year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
    })
    zones.set(timezone, zone = { format, keys: new Map() })
  }
  return zone
}

/** The local hour a moment falls in, as "YYYY-MM-DDTHH:00". */
export function localHourKey(date, timezone) {
  const ms = date.getTime()
  if (Number.isNaN(ms)) return 'Invalid Date'
  const { format, keys } = zoneOf(timezone)
  const quarter = Math.floor(ms / QUARTER_MS)
  let key = keys.get(quarter)
  if (!key) {
    key = `${format.format(date).replace(' ', 'T').slice(0, 13)}:00`
    if (keys.size >= MAX_KEPT_KEYS) keys.clear()
    keys.set(quarter, key)
  }
  return key
}

/** A series as its blocks, converted: { from (ms), hours, value } each. */
export function gridBlocks(series) {
  const convert = UOM_TO_CANONICAL[series?.uom] ?? ((v) => v)
  return (series?.values ?? []).flatMap(({ validTime, value }) => {
    const [startIso, duration] = (validTime ?? '').split('/')
    const from = Date.parse(startIso)
    if (value == null || Number.isNaN(from)) return []
    return [{ from, hours: Math.min(MAX_SPAN_HOURS, Math.max(1, Math.round(durationHours(duration)))), value: convert(value) }]
  })
}

function eachHour(series, timezone, visit) {
  for (const entry of series?.values ?? []) {
    if (entry?.value == null) continue
    const [startIso, duration] = (entry.validTime ?? '').split('/')
    const start = new Date(startIso)
    if (Number.isNaN(start.getTime())) continue
    const span = Math.min(MAX_SPAN_HOURS, Math.max(1, Math.round(durationHours(duration))))
    for (let h = 0; h < span; h++) {
      visit(localHourKey(new Date(start.getTime() + h * 3600000), timezone), entry.value, span)
    }
  }
}

export function gridHourly(series, timezone) {
  const convert = UOM_TO_CANONICAL[series?.uom] ?? ((v) => v)
  const out = new Map()
  eachHour(series, timezone, (key, value) => out.set(key, convert(value)))
  return out
}

export function gridHourlySpans(series, timezone) {
  const out = new Map()
  eachHour(series, timezone, (key, value, span) => out.set(key, span))
  return out
}
