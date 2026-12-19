import { memo, useState, useSyncExternalStore } from 'react'
import { getWeatherInfo, formatHour, liveWeatherCode, nowcastHourlyCode, toTemp, tempStyle } from '../utils/weatherCodes'
import { unitText, unitSuffix, formatPrecip } from '../utils/units'

const HOURS = 24
const STEP = 2
const METRIC_KEY = 'alek-weather-hourly-metric'

const BAR_TONE = {
  0: 'clear', 1: 'mainly', 2: 'partly', 3: 'overcast',
  45: 'fog', 48: 'fog',
  51: 'rain-light', 53: 'rain-light', 55: 'rain',
  56: 'ice', 57: 'ice', 66: 'ice', 67: 'ice',
  61: 'rain-light', 63: 'rain', 65: 'rain-heavy',
  80: 'rain-light', 81: 'rain', 82: 'rain-heavy',
  71: 'snow-light', 73: 'snow', 75: 'snow-heavy', 77: 'snow-light',
  85: 'snow-light', 86: 'snow-heavy',
  95: 'storm', 96: 'storm', 99: 'storm',
}

const DRY_TONES = new Set(['clear', 'mainly', 'partly', 'overcast', 'fog'])
const CLEAR_LABEL = (isDay) => (isDay === 0 ? 'Clear' : 'Sunny')

const METRICS = [
  { id: 'temp',     key: 'temperature_2m',            temp: true },
  { id: 'feels',    key: 'apparent_temperature',      temp: true },
  { id: 'precip',   key: 'precipitation_probability', scale: () => [0, 100] },
  { id: 'wind',     key: 'wind_speed_10m',            scale: (peak) => [0, Math.max(peak, 25)] },
  { id: 'humidity', key: 'relative_humidity_2m',      scale: () => [0, 100] },
  { id: 'uv',       key: 'uv_index',                  scale: () => [0, 11] },
]

const SMALL_MQ = '(max-width: 767px)'
function subscribeSmall(onChange) {
  const mq = window.matchMedia(SMALL_MQ)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}
const isSmall = () => window.matchMedia(SMALL_MQ).matches

const METRIC_CHIP = { temp: 'Temp', feels: 'Feels', precip: 'Precip', wind: 'Wind', humidity: 'Humidity', uv: 'UV' }

function metricName(id, unit, units) {
  switch (id) {
    case 'temp':     return `Temperature (°${unit})`
    case 'feels':    return `Feels like (°${unit})`
    case 'precip':   return 'Chance of precipitation (%)'
    case 'wind':     return `Wind (${unitSuffix('wind', units)})`
    case 'humidity': return 'Humidity (%)'
    default:         return 'UV index'
  }
}

function metricText(id, v, unit, units) {
  if (v == null || !Number.isFinite(v)) return '-'
  switch (id) {
    case 'temp':
    case 'feels':    return `${toTemp(v, unit)}°`
    case 'wind':     return unitText('wind', v, units)
    case 'uv':       return String(Math.round(v))
    default:         return `${Math.round(v)}%`
  }
}

export const HourlyForecast = memo(function HourlyForecast({ hourly, daily, timezone, unit, units, colorCoding = true, glow = true, frost = true, current, minutely, radarClear = null }) {
  const small = useSyncExternalStore(subscribeSmall, isSmall, () => false)
  const [picked, setPicked] = useState(() => {
    try { return localStorage.getItem(METRIC_KEY) ?? 'temp' } catch { return 'temp' }
  })
  const pick = (id) => {
    setPicked(id)
    try { localStorage.setItem(METRIC_KEY, id) } catch { /* kept for this visit only */ }
  }
  const now = new Date()
  const currentHourStr = now.toLocaleString('en-CA', {
    hour: '2-digit', hour12: false, timeZone: timezone,
  })
  const todayStr = now.toLocaleDateString('en-CA', { timeZone: timezone })
  const startIdx = hourly.time.findIndex((t) => t.startsWith(`${todayStr}T${currentHourStr}`))
  const start = startIdx === -1 ? 0 : startIdx
  const slice = (arr) => (arr ?? []).slice(start, start + HOURS)

  const hours = slice(hourly.time)
  const codes = slice(hourly.weather_code)
  const isDay = slice(hourly.is_day)

  const infos = hours.map((time, i) => {
    const code = i === 0 && current
      ? (liveWeatherCode(current, minutely, radarClear) ?? codes[i])
      : nowcastHourlyCode(codes[i], minutely, time, current)
    return { code, ...getWeatherInfo(code, isDay[i] === 0) }
  })

  const runs = []
  infos.forEach(({ code, label }, i) => {
    // Clear and mainly clear read as one stretch of sky.
    const tone = BAR_TONE[code] === 'mainly' ? 'clear' : (BAR_TONE[code] ?? 'clear')
    const last = runs[runs.length - 1]
    if (last && last.tone === tone) last.end = i + 1
    else runs.push({ tone, label: tone === 'clear' ? CLEAR_LABEL(isDay[i]) : label, start: i, end: i + 1 })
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
  const n = hours.length

  // The readings on offer: only those this forecast carries.
  const rowIdx = []
  for (let i = 0; i < n; i += STEP) rowIdx.push(i)
  const available = METRICS.filter(m => m.id === 'temp' || rowIdx.some(i => Number.isFinite(hourly[m.key]?.[start + i])))
  const metric = available.find(m => m.id === picked) ?? available[0]
  const values = rowIdx.map(i => hourly[metric.key]?.[start + i])
  const finite = values.filter(Number.isFinite)
  const [lo, hi] = (small && metric.scale?.(Math.max(...finite))) || [Math.min(...finite), Math.max(...finite)]
  const posOf = (v) => !Number.isFinite(v) || hi === lo ? 0.5 : Math.min(1, Math.max(0, (v - lo) / (hi - lo)))

  // Under the chips: today's precipitation total. (The next sunrise or sunset is on the
  // Sunrise row in Details, so it isn't repeated here.)
  const di = daily?.time?.indexOf(todayStr) ?? -1
  const precipToday = di >= 0 ? daily.precipitation_sum?.[di] : null
  const snowToday = di >= 0 ? daily.snowfall_sum?.[di] : null
  const precipLine = precipToday >= 0.01
    ? `${snowToday > 0 ? 'Precipitation' : 'Rain'} today: ${formatPrecip(precipToday, units)}`
    : null

  return (
    <div className="card">
      <div className="section-label">HOURLY FORECAST</div>
      <div className="hourly-tl">
        {/* The sky hour by hour, one band per stretch of the same weather, named once. */}
        <span
          className="hourly-tl-runs"
          style={{ height: `${(n / (rowIdx.length * STEP)) * 100}%` }}
          aria-hidden="true"
        >
          {runs.map(r => (
            <span
              key={r.start}
              className={`hourly-tl-run hourly-tl-run--${r.tone}`}
              style={{ top: `${(r.start / n) * 100}%`, height: `${((r.end - r.start) / n) * 100}%` }}
            >
              {r.end - r.start >= 2 && <span className="hourly-tl-run-label">{r.label}</span>}
            </span>
          ))}
        </span>
        <ol className="hourly-tl-rows">
          {rowIdx.map((i, r) => {
            const label = i === 0 ? 'Now' : formatHour(hours[i], timezone)
            const { label: cond } = infos[i]
            const v = values[r]
            const text = metricText(metric.id, v, unit, units)
            // Wind is the one reading whose number doesn't carry its unit.
            const suffix = metric.id === 'wind' && Number.isFinite(v) ? unitSuffix('wind', units) : null
            return (
              <li key={hours[i]} className="hourly-tl-row" aria-label={`${label}, ${cond}, ${text}${suffix ? ` ${suffix}` : ''}`}>
                <span className="hourly-tl-time" aria-hidden="true">{label}</span>
                <span className="hourly-tl-track" aria-hidden="true">
                  <span className="hourly-tl-lead" style={{ '--p': posOf(v) }}>
                    <span className="hourly-tl-line" />
                  </span>
                  <span
                    className="hourly-tl-val"
                    style={metric.temp && Number.isFinite(v) ? tempStyle(v, colorCoding, 0.4, glow, frost) : undefined}
                  >
                    {text}
                    {suffix && <span className="hourly-tl-val-unit">{suffix}</span>}
                  </span>
                </span>
              </li>
            )
          })}
        </ol>
      </div>
      {available.length > 1 && (
        <div className="hourly-tl-metrics" role="group" aria-label="Reading shown">
          {available.map(m => (
            <button
              key={m.id}
              type="button"
              className={`hourly-tl-chip${m.id === metric.id ? ' is-on' : ''}`}
              aria-pressed={m.id === metric.id}
              aria-label={metricName(m.id, unit, units)}
              onClick={() => pick(m.id)}
            >
              {METRIC_CHIP[m.id]}
            </button>
          ))}
        </div>
      )}
      {precipLine && (
        <div className="hourly-tl-summary">
          <p>{precipLine}</p>
        </div>
      )}
    </div>
  )
})
