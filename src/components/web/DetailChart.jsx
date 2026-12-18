import { useEffect, useId, useRef, useState } from 'react'
import { niceBounds, smoothPath } from './chartUtils'
import { hourLabel, weekdayLabel } from './webData'

const MIN_H = 120 // the CSS sets the real floor; this only guards a box not laid out yet
const PAD_L = 48
const PAD_R = 12
const TOP = 28
const BOTTOM = 28

// The chart's box, both ways: it fills whatever height the page gives it.
function useBox() {
  const ref = useRef(null)
  const [box, setBox] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const read = () => {
      const r = el.getBoundingClientRect()
      setBox((b) => (b.width === r.width && b.height === r.height ? b : { width: r.width, height: r.height }))
    }
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, box]
}

const finite = (v) => v != null && Number.isFinite(v)

// Unbroken runs of readings, so missing hours leave a gap rather than a bridge.
function runs(points) {
  const out = []
  let cur = []
  for (const p of points) {
    if (p) cur.push(p)
    else if (cur.length) { out.push(cur); cur = [] }
  }
  if (cur.length) out.push(cur)
  return out
}

// Gridline spacing: whole steps, about four lines over the range.
function tickStep(min, max, step) {
  const count = (max - min) / step
  return count > 5 ? step * Math.ceil(count / 4) : step
}

/**
 * One reading hour by hour, on the Details page: hover or use the arrow keys to
 * read any hour. `format` writes a value (gridlines and tooltip); `describe`,
 * when given, writes the tooltip's reading for hour k instead. `domain` fixes
 * the scale (0 to 100 for percentages); otherwise it fits the values.
 */
// `startsNow` is false for a window that starts later (a picked day): its first hour gets a time, not "Now".
export function DetailChart({ values, times, night, timezone, color = 'var(--accent)', step = 5, domain, format, describe, label, startsNow = true }) {
  const [ref, { width, height }] = useBox()
  const H = Math.max(MIN_H, Math.round(height))
  const AXIS_Y = H - 8
  const [cursor, setCursor] = useState(null)
  const [keyed, setKeyed] = useState(false)
  const gradId = `dx-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`

  const n = Math.min(values.length, times.length)
  const clean = values.slice(0, n).filter(finite)
  if (clean.length < 2) return null

  const { min, max } = domain ? { min: domain[0], max: domain[1] } : niceBounds(clean, step, 0)
  const span = max - min || 1
  const plotW = Math.max(0, width - PAD_L - PAD_R)
  const plotH = H - TOP - BOTTOM
  const colW = n > 1 ? plotW / (n - 1) : plotW
  const x = (k) => PAD_L + k * colW
  const y = (v) => TOP + (1 - (Math.min(max, Math.max(min, v)) - min) / span) * plotH
  const floorY = TOP + plotH

  const pts = values.slice(0, n).map((v, k) => (finite(v) ? [x(k), y(v)] : null))
  const segments = runs(pts)

  const gap = tickStep(min, max, step)
  const ticks = []
  for (let v = min; v <= max + 1e-9; v += gap) ticks.push(+v.toFixed(6))

  const hourOf = (k) => +times[k].slice(11, 13)
  const every = colW * 3 >= 52 ? 3 : 6

  // Night, as runs of hours, shaded behind the line.
  const nights = []
  if (night) {
    for (let k = 0; k < n; k++) {
      if (!night[k]) continue
      const last = nights[nights.length - 1]
      if (last && last.end === k) last.end = k + 1
      else nights.push({ start: k, end: k + 1 })
    }
  }
  const edge = (k) => Math.min(PAD_L + plotW, Math.max(PAD_L, x(k) - colW / 2))

  const pick = (k) => setCursor(Math.max(0, Math.min(n - 1, k)))
  const onPointerMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    setKeyed(false)
    pick(Math.round((e.clientX - rect.left - PAD_L) / (colW || 1)))
  }
  const onKeyDown = (e) => {
    const k = cursor ?? 0
    const moves = { ArrowRight: k + 1, ArrowLeft: k - 1, PageDown: k + 6, PageUp: k - 6, Home: 0, End: n - 1 }
    if (!(e.key in moves)) return
    e.preventDefault()
    setKeyed(true)
    pick(moves[e.key])
  }

  const when = (k) => (k === 0 && startsNow ? 'Now' : `${weekdayLabel(times[k].slice(0, 10), timezone)} ${hourLabel(times[k])}`)
  const reading = (k) => {
    if (describe) return describe(k)
    const v = values[k]
    if (!finite(v)) return 'No reading'
    return format ? format(v) : Math.round(v)
  }

  const at = cursor
  const atValue = at != null ? values[at] : null
  const tipLeft = at != null ? x(at) : 0
  const flip = at != null && tipLeft > width * 0.62

  return (
    <div
      ref={ref}
      className="web-dx-chart"
      tabIndex={0}
      role="group"
      aria-label={`${label ?? 'Reading'} ${startsNow ? `over the next ${n} hours` : `for ${weekdayLabel(times[0].slice(0, 10), timezone)}`}. Use the left and right arrow keys to read each hour.`}
      onPointerMove={onPointerMove}
      onPointerLeave={() => { if (!keyed) setCursor(null) }}
      onKeyDown={onKeyDown}
      onFocus={() => { if (cursor == null) { setKeyed(true); setCursor(0) } }}
      onBlur={() => { setCursor(null); setKeyed(false) }}
    >
      {width > 0 && (
        <svg width={width} height={H} aria-hidden="true">
          <defs>
            <linearGradient id={`${gradId}-fill`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={color} stopOpacity="0.26" />
              <stop offset="1" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>

          {nights.map((r) => (
            <rect
              key={r.start}
              className="web-dx-night"
              x={edge(r.start)}
              y={TOP - 6}
              width={Math.max(0, edge(r.end) - edge(r.start))}
              height={plotH + 6}
            />
          ))}

          {ticks.map((t) => (
            <g key={t}>
              <line className="web-dx-grid" x1={PAD_L} x2={PAD_L + plotW} y1={y(t)} y2={y(t)} />
              {format && (
                <text className="web-dx-tick" x={PAD_L - 8} y={y(t) + 4} textAnchor="end">{format(t)}</text>
              )}
            </g>
          ))}

          {/* A new day: a rule down the chart and its name at the top. */}
          {times.slice(0, n).map((t, k) => (k > 0 && hourOf(k) === 0 ? (
            <g key={`d${k}`}>
              <line className="web-dx-day" x1={x(k)} x2={x(k)} y1={TOP - 14} y2={floorY} />
              <text className="web-dx-dayname" x={x(k) + 6} y={TOP - 16}>{weekdayLabel(t.slice(0, 10), timezone)}</text>
            </g>
          ) : null))}

          {segments.map((seg, i) => {
            const line = smoothPath(seg)
            return (
              <g key={i}>
                <path d={`${line} L ${seg[seg.length - 1][0]} ${floorY} L ${seg[0][0]} ${floorY} Z`} fill={`url(#${gradId}-fill)`} />
                <path d={line} className="web-dx-line" stroke={color} />
              </g>
            )
          })}

          {startsNow && finite(values[0]) && <circle className="web-dx-now" cx={x(0)} cy={y(values[0])} r="4" style={{ stroke: color }} />}

          {times.slice(0, n).map((t, k) => (k === 0 || hourOf(k) % every === 0 ? (
            <text
              key={`x${k}`}
              className={`web-dx-hour${k === 0 && startsNow ? ' web-dx-hour--now' : ''}`}
              x={x(k)}
              y={AXIS_Y}
              textAnchor={k === 0 ? 'start' : k === n - 1 ? 'end' : 'middle'}
            >
              {k === 0 && startsNow ? 'Now' : hourLabel(t)}
            </text>
          ) : null))}

          {at != null && (
            <g>
              <line className="web-dx-cursor" x1={x(at)} x2={x(at)} y1={TOP - 6} y2={floorY} />
              {finite(atValue) && <circle className="web-dx-dot" cx={x(at)} cy={y(atValue)} r="5" style={{ fill: color }} />}
            </g>
          )}
        </svg>
      )}

      {at != null && (
        <div className={`web-dx-tip${flip ? ' web-dx-tip--flip' : ''}`} style={{ left: `${tipLeft}px` }} aria-hidden="true">
          <div className="web-dx-tip-when">{when(at)}</div>
          <div className="web-dx-tip-value" style={{ color }}>{reading(at)}</div>
        </div>
      )}

      {/* What the arrow keys land on, read out. */}
      <span className="web-dx-sr" aria-live="polite">{keyed && at != null ? `${when(at)}: ${reading(at)}` : ''}</span>
    </div>
  )
}
