import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { getWeatherInfo, liveWeatherCode, nowcastEnd, nowcastHourlyCode, tempOnInk, tempStyle } from '../utils/weatherCodes'
import { unitSuffix } from '../utils/units'
import { BAND_WORDS, METRIC_CHIP, freshChances, hourText, metricName, metricText, pillPlaces, rowChances, rowHeights, rowRuns, settledCode, skyRuns, threadPaths, timelineRows } from '../utils/hourTimeline'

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

const DRY_TONES = new Set(['clear', 'mainly', 'partly', 'overcast', 'fog'])

/**
 * `count` hours of the forecast from index `start`, a row every `step` hours: the sky in
 * bands down the side, and one reading in a pill that sits further along the higher it is.
 * With `live`, the first hour is the current one, and the steps begin after it.
 */
export function HourTimeline({ hourly, start, count, step, live, metric, unit, units, colorCoding = true, skyColors = true, glow = true, frost = true, current, minutely, radarClear = null }) {
  const small = useSyncExternalStore(subscribeSmall, isSmall, () => false)
  const slice = (arr) => (arr ?? []).slice(start, start + count)
  const hours = slice(hourly.time)
  const codes = slice(hourly.weather_code)
  const isDay = slice(hourly.is_day)
  const n = hours.length

  const pops = slice(hourly.precipitation_probability)
  const infos = hours.map((time, i) => {
    let code = live && i === 0 && current
      ? (liveWeatherCode(current, minutely, radarClear) ?? codes[i])
      : nowcastHourlyCode(codes[i], minutely, time, current)
    // The next hours go by the radar and nowcast, whatever their chance.
    if (!(live && i === 0) && !(current?.time && time <= nowcastEnd(current.time))) code = settledCode(code, pops[i])
    return { code, ...getWeatherInfo(code, isDay[i] === 0) }
  })
  const runs = rowRuns(skyRuns(infos, isDay), n, step, live)
  // The bands and the hours are two grids on the same rows, so a row made taller for a short
  // band's name moves both.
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
      const w = alive && sizerRef.current?.offsetWidth // unlike its box, the same while the page is zoomed out
      if (w) setRunsW(Math.ceil(w) + 1)
    }
    measure()
    // Again once the web fonts are in: they draw the words at another width.
    document.fonts?.ready.then(measure)
    return () => { alive = false }
  }, [])

  const rowIdx = timelineRows(n, step, live)
  const values = rowIdx.map(i => hourly[metric.key]?.[start + i])
  const scale = small && metric.scale?.(Math.max(...values.filter(Number.isFinite)))
  const places = pillPlaces(metric, values, unit, units, scale || null)
  const thread = threadPaths(places)
  // How likely rain or snow is, under the hour. The Precip reading says it already.
  const chances = metric.id === 'precip' ? [] : rowChances(pops, n, step, live)
  const shownChances = freshChances(chances, runs)

  return (
    <div className={`hourly-tl${metric.id === 'wind' ? ' hourly-tl--wide' : ''}${skyColors ? ' hourly-tl--sky' : ''}`} style={{ '--rows': rowIdx.length, ...(runsW && { '--hrl-runs-w': `${runsW}px` }) }}>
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
          const chance = chances[r]
          // By the band beside it, so the two agree. Beside a dry sky, by the cold.
          const tone = runs.find(b => b.start <= r && r < b.end)?.tone ?? ''
          const snow = tone.startsWith('snow') || (DRY_TONES.has(tone) && hourly.temperature_2m?.[start + i] <= 32)
          const now = live && i === 0
          return (
            <li
              key={hours[i]}
              className={`hourly-tl-row${now ? ' hourly-tl-row--now' : ''}`}
              aria-label={`${label}, ${cond}, ${text}${suffix ? ` ${suffix}` : ''}${chance ? `, ${chance}% chance of precipitation` : ''}`}
            >
              <span className="hourly-tl-when" aria-hidden="true">
                <span className={`hourly-tl-time${now ? ' hourly-tl-time--now' : ''}`}>{label}</span>
                {shownChances[r] && <span className={`hourly-tl-chance${snow ? ' hourly-tl-chance--snow' : ''}`}>{chance}%</span>}
              </span>
              <span className="hourly-tl-track" aria-hidden="true">
                {/* As a style too: that one can move with the pills when the reading changes. */}
                <svg className="hourly-tl-thread" viewBox="0 0 100 100" preserveAspectRatio="none">
                  <path d={thread[r]} style={{ d: `path("${thread[r]}")` }} />
                </svg>
                <span className="hourly-tl-lead" style={{ '--p': places[r] }} />
                <span className="hourly-tl-spot">
                  <span className={`hourly-tl-pill${ts ? ' hourly-tl-pill--temp' : ink ? ' hourly-tl-pill--ink' : ''}`} style={pillStyle}>
                    {text}
                    {suffix && <span className="hourly-tl-pill-unit">{suffix}</span>}
                  </span>
                </span>
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
