import { useId, useState } from 'react'
import { HourTip } from './HourTip'
import { SkyBand } from './SkyBand'
import { smoothPath, useMeasure } from './chartUtils'
import { buildHours, describeHour } from './hoursData'
import { hourLabel } from './webData'
import { tempInk, toTemp } from '../../utils/weatherCodes'
import { formatWind } from '../../utils/units'

const HOURS = 25          // the same hour tomorrow closes the chart
const H = 168
const TOP = 40            // room over the line for its numbers
const BOTTOM = 136
const LABEL_ROOM = 62     // the least room between two numbers
const FREEZING = 32
const SMALL_CHANCE = 10   // under this, a chance of rain gets no bar
const MIN_SPAN = { temp: 12, feels: 12, wind: 12 } // so a steady day stays a flat line

const METRICS = [
  { id: 'temp', label: 'Temperature' },
  { id: 'feels', label: 'Feels like' },
  { id: 'pop', label: 'Precipitation' },
  { id: 'wind', label: 'Wind' },
]

const text = (id, v, unit, units) => (id === 'pop' ? `${Math.round(v)}%` : id === 'wind' ? formatWind(v, units) : `${toTemp(v, unit)}°`)

// Which hours get a number: evenly spaced, from the start that catches the highest and lowest.
function labelledHours(values, step) {
  const every = [1, 2, 3, 4, 6].find((n) => n * step >= LABEL_ROOM) ?? 6
  const hi = values.indexOf(Math.max(...values)), lo = values.indexOf(Math.min(...values))
  let best = [], score = -1
  for (let from = 1; from <= every; from++) {
    const set = []
    for (let k = from; k < values.length - 1; k += every) if (k * step >= LABEL_ROOM - 2) set.push(k)
    const s = set.includes(hi) + set.includes(lo)
    if (s > score) { best = set; score = s }
  }
  return best
}

/**
 * The next 24 hours: the weather as one bar, and under it a single line for the temperature,
 * what it feels like, the wind, or bars for the chance of rain. Pointing at an hour (or the
 * arrow keys, once it has focus) shows that hour in full.
 */
export function HourStrip({ weather, unit, units, colorCoding, radarClear, onOpenAll }) {
  const { hourly, timezone } = weather
  const [ref, width] = useMeasure()
  const [metric, setMetric] = useState('temp')
  const [cursor, setCursor] = useState(null)
  const [keyed, setKeyed] = useState(false)
  const inkId = useId().replace(/:/g, '')

  const hours = buildHours(weather, radarClear).slice(0, HOURS)
  const n = hours.length
  if (n < 2) return null
  const tabs = METRICS.filter((m) => m.id === 'temp' || hours.every((h) => Number.isFinite(h[m.id])))
  const id = tabs.some((m) => m.id === metric) ? metric : 'temp'
  const warmth = id === 'temp' || id === 'feels'
  const tinted = warmth && colorCoding.hourly

  const values = hours.map((h) => h[id])
  const step = width / (n - 1)
  const x = (k) => k * step
  let lo = warmth ? Math.min(...values) : 0
  let hi = id === 'pop' ? 100 : Math.max(...values)
  const spare = (MIN_SPAN[id] ?? 0) - (hi - lo)
  if (spare > 0) { hi += warmth ? spare / 2 : spare; lo -= warmth ? spare / 2 : 0 }
  const y = (v) => BOTTOM - ((v - lo) / (hi - lo)) * (BOTTOM - TOP)

  const line = width > 0 ? smoothPath(values.map((v, k) => [x(k), y(v)])) : ''
  const area = `${line} L ${width} ${H} L 0 ${H} Z`
  const freezes = id === 'temp' && Math.min(...values) <= FREEZING && Math.max(...values) > FREEZING
  const marks = width > 0 ? labelledHours(values, step) : []
  const barW = Math.min(26, step * 0.6)
  const at = cursor != null && cursor < n ? hours[cursor] : null

  const pick = (k) => setCursor(Math.max(0, Math.min(n - 1, k)))
  const onPointerMove = (e) => {
    setKeyed(false)
    pick(Math.round((e.clientX - e.currentTarget.getBoundingClientRect().left) / step))
  }
  const onKeyDown = (e) => {
    const k = cursor ?? 0
    const moves = { ArrowRight: k + 1, ArrowLeft: k - 1, PageDown: k + 6, PageUp: k - 6, Home: 0, End: n - 1 }
    if (!(e.key in moves)) return
    e.preventDefault()
    setKeyed(true)
    pick(moves[e.key])
  }

  // The bar covers the hours between the line's two ends. Now is what's observed.
  const start = hourly.time.indexOf(hours[0].time)
  const band = hours.slice(0, n - 1).map((h, k) => ({ ...h, live: k === 0 || h.code !== hourly.weather_code[start + k] }))
  const ink = id === 'pop' ? 'var(--web-precip)' : 'var(--graph-line)'

  return (
    <section className="fh-sec" aria-labelledby="fh-hours-title">
      <div className="fh-head">
        <h2 id="fh-hours-title" className="fh-title">Next 24 hours</h2>
        <button type="button" className="wh-link" onClick={onOpenAll}>48 hours</button>
        <div className="fh-tabs" role="group" aria-label="What the chart shows">
          {tabs.map((m) => (
            <button key={m.id} type="button" className="fh-tab" aria-pressed={m.id === id} onClick={() => setMetric(m.id)}>{m.label}</button>
          ))}
        </div>
      </div>

      <SkyBand hours={band} />

      <div
        ref={ref}
        className="fh-line-chart"
        tabIndex={0}
        role="group"
        aria-label={`${tabs.find((m) => m.id === id).label} over the next 24 hours, from ${text(id, Math.min(...values), unit, units)} to ${text(id, Math.max(...values), unit, units)}. Use the left and right arrow keys to read each hour.`}
        onPointerMove={onPointerMove}
        onPointerLeave={() => { if (!keyed) setCursor(null) }}
        onKeyDown={onKeyDown}
        onFocus={(e) => { if (cursor == null && e.currentTarget.matches(':focus-visible')) { setKeyed(true); setCursor(0) } }}
        onBlur={() => { setCursor(null); setKeyed(false) }}
      >
        {width > 0 && (
          <svg width={width} height={H + 26} aria-hidden="true">
            {tinted && (
              <defs>
                <linearGradient id={inkId} gradientUnits="userSpaceOnUse" x1="0" x2={width} y1="0" y2="0">
                  {hours.map((h, k) => <stop key={h.time} offset={k / (n - 1)} style={{ stopColor: tempInk(values[k]) }} />)}
                </linearGradient>
              </defs>
            )}
            {id === 'pop' ? (
              <>
                <line className="fh-base" x1="0" x2={width} y1={H - 0.5} y2={H - 0.5} />
                {Math.max(...values) < SMALL_CHANCE && <text className="fh-none" x={width / 2} y={(TOP + H) / 2} textAnchor="middle">Hardly any chance of rain or snow</text>}
                {hours.slice(0, n - 1).map((h) => {
                  const tall = (h.pop / 100) * (H - TOP)
                  return h.pop >= SMALL_CHANCE && <rect key={h.time} className="fh-pop-bar" x={Math.max(0, x(h.k) - barW / 2)} y={H - tall} width={barW - Math.max(0, barW / 2 - x(h.k))} height={tall} rx="4" />
                })}
              </>
            ) : (
              <>
                <path className="fh-area" d={area} style={{ fill: tinted ? `url(#${inkId})` : ink }} />
                {freezes && (
                  <>
                    <line className="fh-freeze" x1="0" x2={width} y1={y(FREEZING)} y2={y(FREEZING)} />
                    <text className="fh-freeze-label" x={width} y={y(FREEZING) + 18} textAnchor="end">Freezing</text>
                  </>
                )}
                <path className="fh-curve" d={line} style={{ stroke: tinted ? `url(#${inkId})` : ink }} />
              </>
            )}

            {marks.filter((k) => id !== 'pop' || values[k] >= SMALL_CHANCE).map((k) => (
              <text
                key={k} className="fh-value" textAnchor="middle" x={x(k)}
                y={(id === 'pop' ? H - (values[k] / 100) * (H - TOP) : y(values[k])) - 11}
                style={tinted ? { fill: tempInk(values[k]) } : undefined}
              >
                {text(id, values[k], unit, units)}
              </text>
            ))}
            <text className="fh-hour is-now" x="0" y={H + 20}>Now</text>
            {marks.map((k) => <text key={k} className="fh-hour" textAnchor="middle" x={x(k)} y={H + 20}>{hourLabel(hours[k].time)}</text>)}

            {at && (
              <>
                <line className="wh-graph-cursor" x1={x(at.k)} x2={x(at.k)} y1="0" y2={H} />
                {id !== 'pop' && <circle className="fh-dot" cx={x(at.k)} cy={y(values[at.k])} r="5.5" style={{ fill: tinted ? tempInk(values[at.k]) : ink }} />}
              </>
            )}
          </svg>
        )}
        {at && <HourTip hour={at} left={x(at.k)} flip={x(at.k) > width * 0.62} unit={unit} units={units} timezone={timezone} />}
        <span className="wh-sr" aria-live="polite">{keyed && at ? describeHour(at, unit, units, timezone) : ''}</span>
      </div>
    </section>
  )
}
