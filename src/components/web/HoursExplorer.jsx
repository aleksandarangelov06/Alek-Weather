import { useState } from 'react'
import { createPortal } from 'react-dom'
import { CloudRain, Snowflake, Sun, Thermometer, ThermometerSnowflake, Wind } from 'lucide-react'
import { getUVLabel, getWindDirection, precipTier, SNOW_CODES, toTemp } from '../../utils/weatherCodes'
import { formatPrecip, formatWind, unitSuffix, unitValue } from '../../utils/units'
import { niceBounds, smoothPath, useMeasure } from './chartUtils'
import { HourGraph } from './HomeHours'
import { PAD_L, PAD_R, buildHours, whenLabel } from './hoursData'
import { useSpareHeight } from './useSpareHeight'

const M_TOP = 18

const METRICS = [
  { id: 'precip', label: 'Precipitation' },
  { id: 'wind', label: 'Wind' },
  { id: 'feels', label: 'Feels like' },
  { id: 'uv', label: 'UV index' },
]

// An hour is what it's named; one with no rain or snow in its name goes by what falls.
const isSnowy = (h) => (precipTier(h.code) > 0 ? SNOW_CODES.has(h.code) : h.snow > 0 || (h.amount < 0.005 && h.temp <= 32))

// The 48-hour view: the temperature graph with the sky above it and the sun's
// times under it, a second graph you switch between precipitation, wind, feels
// like and UV, and the hours worth knowing. Both graphs share one picked hour, and take up
// what height there is. The first graph's key goes in the overlay's header (`headSlot`).
export function HoursExplorer({ weather, unit, units, colorCoding, radarClear, headSlot }) {
  const [pageRef, spare] = useSpareHeight()
  const [cursor, setCursor] = useState(null)
  const [metric, setMetric] = useState('precip')
  const hours = buildHours(weather, radarClear)
  if (hours.length < 2) return null

  return (
    <div className="wh wm-stack wm-hours" ref={pageRef}>
      <section className="card wh-panel wh-hours" aria-label="Next 48 hours">
        {headSlot && createPortal(
          <div className="wh-legend wm-head-key" aria-hidden="true">
            <span><i className="wh-legend-line" />Temperature</span>
            <span><i className="wh-legend-bar" />Chance of precipitation</span>
            <span className="wh-legend-night"><i />Night</span>
          </div>,
          headSlot,
        )}
        <HourGraph
          weather={weather}
          unit={unit}
          units={units}
          colorCoding={colorCoding}
          radarClear={radarClear}
          icons
          sun
          grow={Math.round(spare * 0.65)}
          cursor={cursor}
          onCursor={setCursor}
        />

        <div className="wm-hours-metric">
          <div className="wm-seg" role="group" aria-label="Second graph">
            {METRICS.map((m) => (
              <button
                key={m.id}
                type="button"
                className={metric === m.id ? 'is-on' : ''}
                aria-pressed={metric === m.id}
                onClick={() => setMetric(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
          <MetricKey metric={metric} />
        </div>
        <MetricGraph
          grow={spare - Math.round(spare * 0.65)}
          metric={metric}
          hours={hours}
          unit={unit}
          units={units}
          cursor={cursor}
          onCursor={setCursor}
        />
      </section>

      <Highlights hours={hours} weather={weather} unit={unit} units={units} onPick={setCursor} />
    </div>
  )
}

function MetricKey({ metric }) {
  const items = {
    precip: [['bar', 'Amount'], ['dash', 'Chance']],
    wind: [['line', 'Wind'], ['dash', 'Gusts'], ['arrow', 'Direction']],
    feels: [['line', 'Feels like'], ['dash', 'Temperature']],
    uv: [['bar', 'UV index by hour']],
  }[metric]
  return (
    <div className="wh-legend wm-hours-key" aria-hidden="true">
      {items.map(([kind, label]) => (
        <span key={label}><i className={`wm-key-${kind}`} />{label}</span>
      ))}
    </div>
  )
}

// One reading across the same 48 hours, lined up with the graph above it.
function MetricGraph({ metric, hours, unit, units, cursor, onCursor, grow }) {
  const M_BOTTOM = 112 + grow
  const MH = M_BOTTOM + 16
  const [ref, width] = useMeasure()
  const n = hours.length
  const plotW = Math.max(1, width - PAD_L - PAD_R)
  const step = plotW / (n - 1)
  const x = (k) => PAD_L + k * step
  const hourOf = (h) => +h.time.slice(11, 13)
  const every = step * 3 >= 46 ? 3 : 6
  const barW = Math.max(2, Math.min(14, step * 0.62))
  const plotH = M_BOTTOM - M_TOP

  const nights = []
  hours.forEach((h) => {
    if (!h.night) return
    const last = nights[nights.length - 1]
    if (last && last.end === h.k) last.end = h.k + 1
    else nights.push({ start: h.k, end: h.k + 1 })
  })
  const edgeX = (k) => Math.min(PAD_L + plotW, Math.max(PAD_L, x(k) - step / 2))

  let body
  let ticks
  let empty = null
  let read

  if (metric === 'precip') {
    const amounts = hours.map((h) => unitValue('precip', h.amount, units) ?? 0)
    const floor = units?.precip === 'mm' ? 2.5 : 0.1
    const top = Math.max(floor, ...amounts)
    const yA = (v) => M_BOTTOM - (v / top) * plotH
    const yP = (p) => M_BOTTOM - (p / 100) * plotH
    const chance = smoothPath(hours.map((h) => [x(h.k), yP(h.pop)]))
    const suffix = unitSuffix('precip', units)
    ticks = [{ y: yA(top), label: `${top.toFixed(units?.precip === 'mm' ? 1 : 2)}` }, { y: M_BOTTOM, label: '0' }]
    if (hours.every((h) => h.pop < 5 && h.amount < 0.005)) empty = 'No precipitation expected'
    body = (
      <>
        {hours.map((h, k) => (amounts[k] > 0 ? (
          <rect
            key={k}
            className={`wm-m-bar${isSnowy(h) ? ' is-snow' : ''}`}
            x={x(k) - barW / 2}
            y={yA(amounts[k])}
            width={barW}
            height={M_BOTTOM - yA(amounts[k])}
            rx={Math.min(2, barW / 2)}
          />
        ) : null))}
        <path d={chance} className="wm-m-dash" />
      </>
    )
    read = (h) => `${h.pop}% chance${h.amount >= 0.005 ? `, ${formatPrecip(h.amount, units)}` : ''}${h.snow >= 0.01 ? ' (snow)' : ''}`
    ticks = ticks.map((t, i) => (i === 0 ? { ...t, label: `${t.label} ${suffix}` } : t))
  } else if (metric === 'wind') {
    const speed = hours.map((h) => unitValue('wind', h.wind, units))
    const gust = hours.map((h) => unitValue('wind', h.gust, units))
    const { max } = niceBounds([...speed, ...gust].filter((v) => v != null), 5, 0)
    const y = (v) => M_BOTTOM - (v / (max || 1)) * plotH
    const sp = hours.map((h, k) => [x(k), y(speed[k] ?? 0)])
    const line = smoothPath(sp)
    const area = `${line} L ${x(n - 1)} ${M_BOTTOM} L ${x(0)} ${M_BOTTOM} Z`
    const gustLine = smoothPath(hours.map((h, k) => [x(k), y(gust[k] ?? speed[k] ?? 0)]))
    ticks = [{ y: y(max), label: `${max}` }, { y: M_BOTTOM, label: '0' }]
    body = (
      <>
        <path d={area} className="wm-m-area" />
        <path d={gustLine} className="wm-m-dash" />
        <path d={line} className="wm-m-line" />
        {hours.map((h) => ((h.k === 0 || hourOf(h) % every === 0) && h.dir != null ? (
          // Pointing the way the wind blows: from its direction, turned around.
          <g key={`a${h.k}`} transform={`translate(${x(h.k)} 8) rotate(${h.dir + 180})`}>
            <path className="wm-m-arrow" d="M 0 -5 L 3.5 3 L 0 1.4 L -3.5 3 Z" />
          </g>
        ) : null))}
      </>
    )
    read = (h) => `${formatWind(h.wind, units)}${h.dir != null ? ` ${getWindDirection(h.dir)}` : ''}${h.gust != null ? `, gusts ${formatWind(h.gust, units)}` : ''}`
    ticks = ticks.map((t, i) => (i === 0 ? { ...t, label: `${t.label} ${unitSuffix('wind', units)}` } : t))
  } else if (metric === 'feels') {
    const feels = hours.map((h) => toTemp(h.feels ?? h.temp, unit))
    const temps = hours.map((h) => toTemp(h.temp, unit))
    const stepT = unit === 'C' ? 5 : 10
    const { min, max } = niceBounds([...feels, ...temps], stepT, 1)
    const y = (t) => M_TOP + (1 - (t - min) / (max - min || 1)) * plotH
    ticks = [{ y: y(max), label: `${max}°` }, { y: y(min), label: `${min}°` }]
    body = (
      <>
        <path d={smoothPath(temps.map((t, k) => [x(k), y(t)]))} className="wm-m-dash" />
        <path d={smoothPath(feels.map((t, k) => [x(k), y(t)]))} className="wm-m-line" />
      </>
    )
    read = (h) => `Feels like ${toTemp(h.feels ?? h.temp, unit)}°, actual ${toTemp(h.temp, unit)}°`
  } else {
    const uv = hours.map((h) => (h.night ? 0 : Math.max(0, h.uv ?? 0)))
    const top = Math.max(3, Math.ceil(Math.max(...uv)))
    const y = (v) => M_BOTTOM - (v / top) * plotH
    ticks = [{ y: y(top), label: `${top}` }, { y: M_BOTTOM, label: '0' }]
    if (uv.every((v) => v < 0.5)) empty = 'No UV until after these 48 hours'
    body = hours.map((h, k) => (uv[k] >= 0.5 ? (
      <rect
        key={k}
        x={x(k) - barW / 2}
        y={y(uv[k])}
        width={barW}
        height={M_BOTTOM - y(uv[k])}
        rx={Math.min(2, barW / 2)}
        style={{ fill: getUVLabel(Math.round(uv[k])).color }}
      />
    ) : null))
    read = (h) => (h.night ? 'Night, no UV' : `UV ${Math.round(h.uv ?? 0)}, ${getUVLabel(Math.round(h.uv ?? 0)).label}`)
  }

  const at = cursor != null ? hours[cursor] : null
  const onPointerMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    onCursor(Math.max(0, Math.min(n - 1, Math.round((e.clientX - rect.left - PAD_L) / step))))
  }

  return (
    <div
      ref={ref}
      className="wh-graph wm-m-graph"
      onPointerMove={onPointerMove}
      onPointerLeave={() => onCursor(null)}
      role="img"
      aria-label={`${METRICS.find((m) => m.id === metric).label} over the next 48 hours`}
    >
      {width > 0 && (
        <svg width={width} height={MH} aria-hidden="true">
          {nights.map((r) => (
            <rect key={r.start} className="wh-graph-night" x={edgeX(r.start)} y={M_TOP - 6} width={Math.max(0, edgeX(r.end) - edgeX(r.start))} height={M_BOTTOM - M_TOP + 6} />
          ))}
          <line className="wh-graph-grid" x1={PAD_L} x2={PAD_L + plotW} y1={M_BOTTOM} y2={M_BOTTOM} />
          {ticks.map((t) => (
            <text key={t.label} className="wh-graph-tick" x={PAD_L - 8} y={t.y + 4} textAnchor="end">{t.label}</text>
          ))}
          {hours.map((h) => (h.k > 0 && hourOf(h) === 0 ? (
            <line key={`d${h.k}`} className="wh-graph-day" x1={x(h.k)} x2={x(h.k)} y1={M_TOP - 6} y2={M_BOTTOM} />
          ) : null))}
          {body}
          {empty && <text className="wm-m-empty" x={PAD_L + plotW / 2} y={(M_TOP + M_BOTTOM) / 2 + 4} textAnchor="middle">{empty}</text>}
          {at && <line className="wh-graph-cursor" x1={x(at.k)} x2={x(at.k)} y1={M_TOP - 6} y2={M_BOTTOM} />}
        </svg>
      )}
      {at && (
        <div className={`wm-m-read${x(at.k) > width * 0.62 ? ' is-flip' : ''}`} style={{ left: `${x(at.k)}px` }} aria-hidden="true">
          {read(at)}
        </div>
      )}
    </div>
  )
}

// The hours worth knowing, each a button that points the graphs at it.
function Highlights({ hours, weather, unit, units, onPick }) {
  const tz = weather.timezone
  const by = (pick, better) => hours.reduce((a, h) => (pick(h) != null && (a == null || better(pick(h), pick(a))) ? h : a), null)
  const warm = by((h) => h.temp, (a, b) => a > b)
  const cold = by((h) => h.temp, (a, b) => a < b)
  const windy = by((h) => h.gust ?? h.wind, (a, b) => a > b)
  const wet = hours.find((h) => h.pop >= 40 && (h.amount >= 0.005 || h.pop >= 60))
  const maxPop = by((h) => h.pop, (a, b) => a > b)
  const uvPeak = by((h) => (h.night ? null : h.uv), (a, b) => a > b)

  const items = [
    warm && { icon: Thermometer, label: 'Warmest', value: `${toTemp(warm.temp, unit)}°`, h: warm },
    cold && { icon: ThermometerSnowflake, label: 'Coldest', value: `${toTemp(cold.temp, unit)}°`, h: cold },
    wet
      ? {
          icon: isSnowy(wet) ? Snowflake : CloudRain,
          label: isSnowy(wet) ? 'Snow likely' : 'Rain likely',
          value: `${wet.pop}%`,
          h: wet,
        }
      : maxPop && maxPop.pop >= 20
        ? { icon: isSnowy(maxPop) ? Snowflake : CloudRain, label: `Best chance of ${isSnowy(maxPop) ? 'snow' : 'rain'}`, value: `${maxPop.pop}%`, h: maxPop }
        : { icon: CloudRain, label: 'Precipitation', value: 'Dry', note: 'None expected' },
    windy && {
      icon: Wind,
      label: (windy.gust ?? windy.wind) < 10 ? 'Light winds' : 'Windiest',
      value: windy.gust != null ? `Gusts ${formatWind(windy.gust, units)}` : formatWind(windy.wind, units),
      h: windy,
    },
    uvPeak && uvPeak.uv >= 3 && { icon: Sun, label: 'UV peak', value: `${Math.round(uvPeak.uv)} ${getUVLabel(Math.round(uvPeak.uv)).label}`, h: uvPeak },
  ].filter(Boolean)

  return (
    <ul className="wm-hl" aria-label="Highlights of the next 48 hours">
      {items.map((it) => {
        const Icon = it.icon
        const inner = (
          <>
            <Icon size={18} className="wm-hl-icon" aria-hidden="true" />
            <span className="wm-hl-label">{it.label}</span>
            <b className="wm-hl-value">{it.value}</b>
            <span className="wm-hl-when">{it.h ? whenLabel(it.h, tz) : it.note}</span>
          </>
        )
        return (
          <li key={it.label}>
            {it.h ? (
              <button type="button" onClick={() => onPick(it.h.k)} title="Show this hour on the graphs">{inner}</button>
            ) : (
              <div>{inner}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
