import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { getWeatherInfo, liveWeatherCode, nowcastHourlyCode, tempStyle } from '../utils/weatherCodes'
import { unitSuffix } from '../utils/units'
import { METRIC_CHIP, hourText, metricName, metricText, skyRuns, timelineRows } from '../utils/hourTimeline'

const SMALL_MQ = '(max-width: 767px)'
function subscribeSmall(onChange) {
  const mq = window.matchMedia(SMALL_MQ)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}
const isSmall = () => window.matchMedia(SMALL_MQ).matches

// The pill tint for the readings that aren't temperatures (none for wind: it stays plain).
const METRIC_INK = { precip: '#4f9cf7', humidity: '#38b6c9', uv: '#e3a008' }

/** Picks the reading the timeline shows. */
export function HourMetricChips({ metrics, metric, onPick, unit, units, className = '' }) {
  return (
    <div className={`hourly-tl-metrics ${className}`} role="group" aria-label="Reading shown">
      {metrics.map(m => (
        <button
          key={m.id}
          type="button"
          className={`hourly-tl-chip${m.id === metric.id ? ' is-on' : ''}`}
          aria-pressed={m.id === metric.id}
          aria-label={metricName(m.id, unit, units)}
          onClick={() => onPick(m.id)}
        >
          {METRIC_CHIP[m.id]}
        </button>
      ))}
    </div>
  )
}

/**
 * `count` hours of the forecast from index `start`, a row every `step` hours: the sky in
 * bands down the side, and one reading in a pill that sits further along the higher it is.
 * With `live`, the first hour is the current one.
 */
export function HourTimeline({ hourly, start, count, step, live, metric, unit, units, colorCoding = true, glow = true, frost = true, current, minutely, radarClear = null }) {
  const small = useSyncExternalStore(subscribeSmall, isSmall, () => false)
  const slice = (arr) => (arr ?? []).slice(start, start + count)
  const hours = slice(hourly.time)
  const codes = slice(hourly.weather_code)
  const isDay = slice(hourly.is_day)
  const n = hours.length

  const infos = hours.map((time, i) => {
    const code = live && i === 0 && current
      ? (liveWeatherCode(current, minutely, radarClear) ?? codes[i])
      : nowcastHourlyCode(codes[i], minutely, time, current)
    return { code, ...getWeatherInfo(code, isDay[i] === 0) }
  })
  const runs = skyRuns(infos, isDay)
  // A band is named once it's at least a row tall.
  const named = (r) => r.end - r.start >= step

  // The bands are as wide as their longest name, measured as drawn so it never wraps or
  // cuts off. With no named band, just a strip.
  const tlRef = useRef(null)
  const [runsW, setRunsW] = useState(null)
  const namesKey = runs.filter(named).map(r => r.label).join('|')
  useLayoutEffect(() => {
    const el = tlRef.current
    if (!el) return
    let alive = true
    const measure = () => {
      if (!alive) return
      let w = 0
      el.querySelectorAll('.hourly-tl-run-label').forEach(l => { w = Math.max(w, l.scrollWidth) })
      const next = w ? Math.ceil(w) + 1 : 14
      setRunsW(prev => (prev === next ? prev : next))
    }
    measure()
    // Again once the web fonts are in: they draw the names at another width.
    document.fonts?.ready.then(measure)
    return () => { alive = false }
  }, [namesKey])

  const rowIdx = timelineRows(n, step)
  const values = rowIdx.map(i => hourly[metric.key]?.[start + i])
  const finite = values.filter(Number.isFinite)
  const [lo, hi] = (small && metric.scale?.(Math.max(...finite))) || [Math.min(...finite), Math.max(...finite)]
  const posOf = (v) => !Number.isFinite(v) || hi === lo ? 0.5 : Math.min(1, Math.max(0, (v - lo) / (hi - lo)))

  return (
    <div className="hourly-tl" ref={tlRef} style={runsW ? { '--hrl-runs-w': `${runsW}px` } : undefined}>
      {/* The sky hour by hour, one band per stretch of the same weather, named once. */}
      <span
        className="hourly-tl-runs"
        style={{ height: `${(n / (rowIdx.length * step)) * 100}%` }}
        aria-hidden="true"
      >
        {runs.map(r => (
          <span
            key={r.start}
            className={`hourly-tl-run hourly-tl-run--${r.tone}`}
            style={{ top: `${(r.start / n) * 100}%`, height: `${((r.end - r.start) / n) * 100}%` }}
          >
            {named(r) && <span className="hourly-tl-run-label">{r.label}</span>}
          </span>
        ))}
      </span>
      <ol className="hourly-tl-rows">
        {rowIdx.map((i, r) => {
          const label = live && i === 0 ? 'Now' : hourText(hours[i])
          const { label: cond } = infos[i]
          const v = values[r]
          const text = metricText(metric.id, v, unit, units)
          // Wind is the one reading whose number doesn't carry its unit.
          const suffix = metric.id === 'wind' && Number.isFinite(v) ? unitSuffix('wind', units) : null
          // The pill takes the reading's color as its tint; the number keeps the text ink.
          const ts = metric.temp && Number.isFinite(v) ? tempStyle(v, colorCoding, 0.4, glow, frost) : null
          const ink = ts?.color ?? (Number.isFinite(v) && v > 0 ? METRIC_INK[metric.id] : null)
          const pillStyle = ink
            ? { '--pill-ink': ink, textShadow: ts?.textShadow?.replaceAll('currentColor', ink) }
            : undefined
          return (
            <li key={hours[i]} className="hourly-tl-row" aria-label={`${label}, ${cond}, ${text}${suffix ? ` ${suffix}` : ''}`}>
              <span className="hourly-tl-time" aria-hidden="true">{label}</span>
              <span className="hourly-tl-track" aria-hidden="true">
                <span className="hourly-tl-lead" style={{ '--p': posOf(v) }}>
                  <span className="hourly-tl-line" />
                </span>
                <span className={`hourly-tl-pill${ink ? ' hourly-tl-pill--ink' : ''}`} style={pillStyle}>
                  {text}
                  {suffix && <span className="hourly-tl-pill-unit">{suffix}</span>}
                </span>
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
