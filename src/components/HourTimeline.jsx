import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { getWeatherInfo, liveWeatherCode, nowcastHourlyCode, tempOnInk, tempStyle } from '../utils/weatherCodes'
import { unitSuffix } from '../utils/units'
import { LINE_ICON_FOR_ID } from '../utils/iconSet'
import { BAND_WORDS, METRIC_CHIP, hourText, metricName, metricText, rowHeights, rowRuns, skyRuns, timelineRows } from '../utils/hourTimeline'

const SMALL_MQ = '(max-width: 767px)'
function subscribeSmall(onChange) {
  const mq = window.matchMedia(SMALL_MQ)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}
const isSmall = () => window.matchMedia(SMALL_MQ).matches

// The pill tint for the readings that aren't temperatures (none for wind: it stays plain).
const METRIC_INK = { precip: '#4f9cf7', humidity: '#38b6c9', uv: '#e3a008' }

// A band's weather in one line glyph: the color icons would be lost on the band's own color.
function BandIcon({ id }) {
  const Icon = LINE_ICON_FOR_ID[id]
  return Icon ? <span className="hourly-tl-run-icon"><Icon strokeWidth={2.2} /></span> : null
}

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
 * With `live`, the first hour is the current one, and the steps begin after it.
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
  const runs = rowRuns(skyRuns(infos, isDay), n, step, live)
  // The bands and the hours are two grids on the same rows, so a row made taller for a short
  // band's icon and name moves both.
  const heights = rowHeights(runs).map(h => `max(var(--row-lo), ${h}px)`)
  const gridTemplateRows = heights.map(h => `minmax(${h}, var(--row-hi))`).join(' ')
  // From two rows a band has room for a three-line name.
  const tallName = (r) => (r.end - r.start >= 2 ? r.tall : null)

  // The bands are always one width: the longest word any of them can show, measured as
  // drawn. Longer names wrap between words.
  const sizerRef = useRef(null)
  const [runsW, setRunsW] = useState(null)
  useLayoutEffect(() => {
    let alive = true
    const measure = () => {
      const w = alive && sizerRef.current?.getBoundingClientRect().width
      if (w) setRunsW(Math.ceil(w) + 1)
    }
    measure()
    // Again once the web fonts are in: they draw the words at another width.
    document.fonts?.ready.then(measure)
    return () => { alive = false }
  }, [])

  const rowIdx = timelineRows(n, step, live)
  const values = rowIdx.map(i => hourly[metric.key]?.[start + i])
  const finite = values.filter(Number.isFinite)
  const [lo, hi] = (small && metric.scale?.(Math.max(...finite))) || [Math.min(...finite), Math.max(...finite)]
  const posOf = (v) => !Number.isFinite(v) || hi === lo ? 0.5 : Math.min(1, Math.max(0, (v - lo) / (hi - lo)))

  return (
    <div className="hourly-tl" style={{ '--rows': rowIdx.length, ...(runsW && { '--hrl-runs-w': `${runsW}px` }) }}>
      {/* The sky hour by hour, one band per stretch of the same weather, named once. */}
      <span className="hourly-tl-runs" style={{ gridTemplateRows }} aria-hidden="true">
        <span className="hourly-tl-run-label hourly-tl-run-sizer" ref={sizerRef}>
          {BAND_WORDS.map(w => <span key={w}>{w}</span>)}
        </span>
        {runs.map(r => (
          <span
            key={r.start}
            className={`hourly-tl-run hourly-tl-run--${r.tone}`}
            style={{ gridRow: `${r.start + 1} / ${r.end + 1}` }}
          >
            <BandIcon id={r.icon} />
            <span className={`hourly-tl-run-label${tallName(r) ? ' hourly-tl-run-label--tall' : ''}`}>{tallName(r) ?? r.label}</span>
          </span>
        ))}
      </span>
      <ol className="hourly-tl-rows" style={{ gridTemplateRows, '--least': `calc(${heights.join(' + ')})` }}>
        {rowIdx.map((i, r) => {
          const label = live && i === 0 ? 'Now' : hourText(hours[i])
          const { label: cond } = infos[i]
          const v = values[r]
          const text = metricText(metric.id, v, unit, units)
          // Wind is the one reading whose number doesn't carry its unit.
          const suffix = metric.id === 'wind' && Number.isFinite(v) ? unitSuffix('wind', units) : null
          // A temperature fills its pill with the color the daily list gives it, and any glow
          // goes round the pill. The other readings only tint theirs.
          const ts = metric.temp && Number.isFinite(v) ? tempStyle(v, colorCoding, 0.4, glow, frost) : null
          const ink = ts?.color ?? (Number.isFinite(v) && v > 0 ? METRIC_INK[metric.id] : null)
          const pillStyle = ink
            ? {
                '--pill-ink': ink,
                '--pill-on': ts ? tempOnInk(v) : undefined,
                '--pill-lift': ts?.textShadow?.replaceAll('currentColor', ink),
              }
            : undefined
          return (
            <li key={hours[i]} className="hourly-tl-row" aria-label={`${label}, ${cond}, ${text}${suffix ? ` ${suffix}` : ''}`}>
              <span className={`hourly-tl-time${live && i === 0 ? ' hourly-tl-time--now' : ''}`} aria-hidden="true">{label}</span>
              <span className="hourly-tl-track" aria-hidden="true">
                <span className="hourly-tl-lead" style={{ '--p': posOf(v) }}>
                  <span className="hourly-tl-line" />
                </span>
                <span className={`hourly-tl-pill${ts ? ' hourly-tl-pill--temp' : ink ? ' hourly-tl-pill--ink' : ''}`} style={pillStyle}>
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
