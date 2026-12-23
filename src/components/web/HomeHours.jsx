import { useId, useState } from 'react'
import { Sunrise, Sunset } from 'lucide-react'
import { WeatherIcon } from '../WeatherIcon'
import { getWeatherInfo, getWindDirection, tempInk, toTemp } from '../../utils/weatherCodes'
import { formatPrecip, formatWind } from '../../utils/units'
import { niceBounds, smoothPath, useMeasure } from './chartUtils'
import { hourLabel, weekdayLabel } from './webData'
import { PAD_L, PAD_R, buildHours, formatClock, hoursFrom, whenLabel } from './hoursData'

const PLOT_TOP = 30     // room for the day names above the curve
const NOW_ROOM = 60      // kept clear beside "Now" for its own label and icon

// The next 48 hours (or `limit`) as one chart that fits the page: the temperature as a line,
// the chance of precipitation as bars under it, night shaded. Pointing at it (or
// arrow keys, once it has focus) picks an hour and shows that hour in full. `grow` makes it
// that much taller.
export function HourGraph({
  weather, unit, units, colorCoding, radarClear, limit = 48, icons = false, sun = false, cursor: heldCursor, onCursor, grow = 0,
}) {
  const TEMP_BOTTOM = 148 + Math.round(grow * 0.7)
  const BAR_TOP = TEMP_BOTTOM + 20
  const BAR_BOTTOM = 232 + grow
  const AXIS_Y = BAR_BOTTOM + 20
  const H = BAR_BOTTOM + 36
  const { timezone } = weather
  const [ref, width] = useMeasure()
  // The hour picked, here or (with onCursor) shared with a graph beside it.
  const [ownCursor, setOwnCursor] = useState(null)
  const cursor = onCursor ? heldCursor ?? null : ownCursor
  const setCursor = onCursor ?? setOwnCursor
  const [keyed, setKeyed] = useState(false)
  const gradId = useId().replace(/:/g, '')

  const hours = buildHours(weather, radarClear).slice(0, limit)
  const n = hours.length
  if (n < 2) return null

  const plotW = Math.max(1, width - PAD_L - PAD_R)
  const step = plotW / (n - 1)
  const x = (k) => PAD_L + k * step
  const display = hours.map((h) => toTemp(h.temp, unit))
  const { min, max } = niceBounds(display, unit === 'C' ? 5 : 10, 2)
  const y = (t) => PLOT_TOP + (1 - (t - min) / (max - min || 1)) * (TEMP_BOTTOM - PLOT_TOP)
  const ticks = []
  for (let v = min; v <= max; v += unit === 'C' ? 5 : 10) ticks.push(v)

  const pts = display.map((t, k) => [x(k), y(t)])
  const line = smoothPath(pts)
  const area = `${line} L ${x(n - 1)} ${TEMP_BOTTOM} L ${x(0)} ${TEMP_BOTTOM} Z`
  const tinted = colorCoding.hourly

  // Hour labels every 3 hours when there's room for them, every 6 when not.
  const every = step * 3 >= 46 ? 3 : 6
  const hourOf = (h) => +h.time.slice(11, 13)
  // A day's worth has room for a temperature at every hour label, and the chance under it.
  const roomy = n <= 25
  const labelEvery = roomy ? every : 6

  const clearOfNow = (h) => h.k * step >= NOW_ROOM

  // Night, as runs of hours.
  const nights = []
  hours.forEach((h) => {
    if (!h.night) return
    const last = nights[nights.length - 1]
    if (last && last.end === h.k) last.end = h.k + 1
    else nights.push({ start: h.k, end: h.k + 1 })
  })
  const edgeX = (k) => Math.min(PAD_L + plotW, Math.max(PAD_L, x(k) - step / 2))

  const barW = Math.max(2, Math.min(14, step * 0.62))
  // A bar's left (or right) edge. The first and last stop where the chart does.
  const barX = (k, right = 0) => Math.min(PAD_L + plotW, Math.max(PAD_L, x(k) + (right ? barW : -barW) / 2))
  const pick = (k) => setCursor(Math.max(0, Math.min(n - 1, k)))
  const at = cursor != null ? hours[cursor] : null

  const onPointerMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    setKeyed(false)
    pick(Math.round((e.clientX - rect.left - PAD_L) / step))
  }
  const onKeyDown = (e) => {
    const k = cursor ?? 0
    const moves = { ArrowRight: k + 1, ArrowLeft: k - 1, PageDown: k + 6, PageUp: k - 6, Home: 0, End: n - 1 }
    if (!(e.key in moves)) return
    e.preventDefault()
    setKeyed(true)
    pick(moves[e.key])
  }

  const when = (h) => whenLabel(h, timezone)

  // Sunrise and sunset inside the window, for the marks under the axis.
  const suns = []
  if (sun) {
    const { sunrise = [], sunset = [] } = weather.daily ?? {}
    for (const [list, kind] of [[sunrise, 'rise'], [sunset, 'set']]) {
      for (const iso of list) {
        const k = iso ? hoursFrom(hours[0].time, iso) : NaN
        if (k > 0.5 && k < n - 1.5) suns.push({ kind, k, label: formatClock(iso) })
      }
    }
  }
  const describe = (h) => {
    const info = getWeatherInfo(h.code, h.night)
    return [
      `${when(h)}: ${info.label}, ${toTemp(h.temp, unit)}°`,
      h.feels != null && `feels like ${toTemp(h.feels, unit)}°`,
      `${h.pop}% chance of precipitation`,
      h.wind != null && `wind ${formatWind(h.wind, units)}`,
    ].filter(Boolean).join(', ')
  }

  const tipLeft = at ? x(at.k) : 0
  const flip = at && tipLeft > width * 0.62

  return (
    <div
      ref={ref}
      className="wh-graph"
      tabIndex={0}
      role="group"
      aria-label="Temperature and chance of precipitation over the next hours. Use the left and right arrow keys to read each hour."
      onPointerMove={onPointerMove}
      onPointerLeave={() => { if (!keyed) setCursor(null) }}
      onKeyDown={onKeyDown}
      onFocus={() => { if (cursor == null) { setKeyed(true); setCursor(0) } }}
      onBlur={() => { setCursor(null); setKeyed(false) }}
    >
      {icons && width > 0 && (
        <div className="wh-graph-icons" aria-hidden="true">
          {hours.map((h) => (h.k === 0 || (hourOf(h) % every === 0 && clearOfNow(h)) ? (
            <span key={h.k} className={h.k === 0 ? 'is-now' : undefined} style={{ left: `${x(h.k)}px` }}>
              <WeatherIcon id={getWeatherInfo(h.code, h.night).icon} alt="" />
            </span>
          ) : null))}
        </div>
      )}
      {width > 0 && (
        <svg width={width} height={H} aria-hidden="true">
          <defs>
            <linearGradient id={`${gradId}-line`} gradientUnits="userSpaceOnUse" x1={PAD_L} x2={PAD_L + plotW} y1="0" y2="0">
              {hours.map((h, k) => (
                <stop key={k} offset={k / (n - 1)} style={{ stopColor: tinted ? tempInk(h.temp) : 'var(--graph-line)' }} />
              ))}
            </linearGradient>
            <linearGradient id={`${gradId}-fade`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#fff" stopOpacity="0.32" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <mask id={`${gradId}-mask`}>
              <rect x="0" y="0" width={width} height={TEMP_BOTTOM} fill={`url(#${gradId}-fade)`} />
            </mask>
          </defs>

          {nights.map((r) => (
            <rect
              key={r.start}
              className="wh-graph-night"
              x={edgeX(r.start)}
              y={PLOT_TOP - 8}
              width={Math.max(0, edgeX(r.end) - edgeX(r.start))}
              height={BAR_BOTTOM - PLOT_TOP + 8}
            />
          ))}

          {ticks.map((t) => (
            <g key={t}>
              <line className="wh-graph-grid" x1={PAD_L} x2={PAD_L + plotW} y1={y(t)} y2={y(t)} />
              <text className="wh-graph-tick" x={PAD_L - 8} y={y(t) + 4} textAnchor="end">{t}°</text>
            </g>
          ))}
          <line className="wh-graph-grid" x1={PAD_L} x2={PAD_L + plotW} y1={BAR_BOTTOM} y2={BAR_BOTTOM} />

          {/* A new day: a rule down the chart and the day's name at the top. */}
          {hours.map((h) => (h.k > 0 && hourOf(h) === 0 ? (
            <g key={`d${h.k}`}>
              <line className="wh-graph-day" x1={x(h.k)} x2={x(h.k)} y1={PLOT_TOP - 14} y2={BAR_BOTTOM} />
              <text className="wh-graph-dayname" x={x(h.k) + 6} y={PLOT_TOP - 16}>
                {weekdayLabel(h.time.slice(0, 10), timezone)}
              </text>
            </g>
          ) : null))}

          {hours.map((h) => (h.pop > 0 ? (
            <rect
              key={`p${h.k}`}
              className="wh-graph-bar"
              x={barX(h.k)}
              y={BAR_BOTTOM - (h.pop / 100) * (BAR_BOTTOM - BAR_TOP)}
              width={barX(h.k, 1) - barX(h.k)}
              height={(h.pop / 100) * (BAR_BOTTOM - BAR_TOP)}
              rx={Math.min(2, barW / 2)}
              style={{ opacity: 0.35 + 0.65 * (h.pop / 100) }}
            />
          ) : null))}

          {roomy && hours.map((h) => (hourOf(h) % every === 0 && clearOfNow(h) && h.pop >= 20 ? (
            <text key={`c${h.k}`} className="wh-graph-pop" x={x(h.k)} y={BAR_BOTTOM - (h.pop / 100) * (BAR_BOTTOM - BAR_TOP) - 4} textAnchor="middle">
              {h.pop}%
            </text>
          ) : null))}

          <path d={area} fill={`url(#${gradId}-line)`} mask={`url(#${gradId}-mask)`} />
          <path d={line} className="wh-graph-line" stroke={`url(#${gradId}-line)`} />

          {hours.map((h) => (hourOf(h) % labelEvery === 0 && clearOfNow(h) && h.k < n - 1 ? (
            <text key={`t${h.k}`} className="wh-graph-temp" x={x(h.k)} y={y(display[h.k]) - 9} textAnchor="middle">
              {display[h.k]}°
            </text>
          ) : null))}

          <circle className="wh-graph-now" cx={x(0)} cy={y(display[0])} r="4" />

          {hours.map((h) => (h.k === 0 || (hourOf(h) % every === 0 && clearOfNow(h)) ? (
            <text
              key={`x${h.k}`}
              className={`wh-graph-hour${h.k === 0 ? ' wh-graph-hour--now' : ''}`}
              x={x(h.k)}
              y={AXIS_Y}
              textAnchor={h.k === 0 ? 'start' : 'middle'}
            >
              {h.k === 0 ? 'Now' : hourLabel(h.time)}
            </text>
          ) : null))}

          {at && (
            <g>
              <line className="wh-graph-cursor" x1={x(at.k)} x2={x(at.k)} y1={PLOT_TOP - 8} y2={BAR_BOTTOM} />
              <circle
                className="wh-graph-dot"
                cx={x(at.k)}
                cy={y(display[at.k])}
                r="5"
                style={{ fill: tinted ? tempInk(at.temp) : 'var(--graph-line)' }}
              />
            </g>
          )}
        </svg>
      )}

      {suns.length > 0 && width > 0 && (
        <div className="wh-graph-suns" aria-hidden="true">
          {suns.map((m) => (
            <span key={`${m.kind}${m.k}`} style={{ left: `${PAD_L + m.k * step}px` }}>
              {m.kind === 'rise' ? <Sunrise size={13} /> : <Sunset size={13} />}
              {m.label}
            </span>
          ))}
        </div>
      )}

      {at && (
        <div
          className={`wh-tip${flip ? ' wh-tip--flip' : ''}`}
          style={{ left: `${tipLeft}px` }}
          aria-hidden="true"
        >
          <div className="wh-tip-when">{when(at)}</div>
          <div className="wh-tip-cond">
            <span className="wh-tip-icon"><WeatherIcon id={getWeatherInfo(at.code, at.night).icon} alt="" /></span>
            <span className="wh-tip-temp">{toTemp(at.temp, unit)}°</span>
            <span>{getWeatherInfo(at.code, at.night).label}</span>
          </div>
          <dl className="wh-tip-rows">
            {at.feels != null && (<><dt>Feels like</dt><dd>{toTemp(at.feels, unit)}°</dd></>)}
            <dt>Precipitation</dt>
            <dd>{at.pop}%{at.amount >= 0.01 ? ` · ${formatPrecip(at.amount, units)}` : ''}</dd>
            {at.snow >= 0.01 && (<><dt>Snow</dt><dd>{formatPrecip(at.snow, units)}</dd></>)}
            {at.wind != null && (
              <>
                <dt>Wind</dt>
                <dd>
                  {formatWind(at.wind, units)}
                  {at.dir != null ? ` ${getWindDirection(at.dir)}` : ''}
                  {at.gust != null && at.gust > at.wind + 3 ? `, gusts ${formatWind(at.gust, units)}` : ''}
                </dd>
              </>
            )}
            {at.humidity != null && (<><dt>Humidity</dt><dd>{Math.round(at.humidity)}%</dd></>)}
            {!at.night && at.uv != null && at.uv >= 1 && (<><dt>UV index</dt><dd>{Math.round(at.uv)}</dd></>)}
          </dl>
        </div>
      )}

      {/* What the arrow keys land on, read out. */}
      <span className="wh-sr" aria-live="polite">{keyed && at ? describe(at) : ''}</span>
    </div>
  )
}
