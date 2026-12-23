import { useId, useState } from 'react'
import { barTicks, dayParts, onRuns } from '../utils/chipDetail'
import { smoothPath, useBox, useMeasure } from './web/chartUtils'
import { hourLabel } from './web/webData'
import './ChipDetails.css'

const CHART_LEAST = 172
const CURVE_TOP = 34     // room for the readings over the curve
const BAND_H = 48        // under the curve's zero, for the names of the stretches
const WEEK_SPAN = 15     // °F, so a steady week draws as a steady line
const AMOUNT_H = 78
const AMOUNT_TOP = 22

const side = (at) => (at === 0 ? 'start' : at === 100 ? 'end' : 'middle')
const nameOf = (r) => (r.now ? 'Now' : hourLabel(r.time))

// How high the curve gets under a label centered on `px`, so the label can sit clear of it.
function topNear(pts, px, reach = 20) {
  const at = (x) => {
    const i = pts.findIndex(p => p[0] >= x)
    if (i <= 0) return pts[i === 0 ? 0 : pts.length - 1][1]
    const [a, b] = [pts[i - 1], pts[i]]
    return a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1])
  }
  return Math.min(at(px - reach), at(px), at(px + reach), ...pts.filter(p => Math.abs(p[0] - px) < reach).map(p => p[1]))
}

/** Full color at the top of a chart's fill, easing off to where its names are. */
export function FillFade({ id, width, height }) {
  return (
    <>
      <linearGradient id={`${id}-ease`} x1="0" x2="0" y1="0" y2="1">
        <stop offset="0.15" stopColor="#fff" />
        <stop offset="1" stopColor="#fff" stopOpacity="0.42" />
      </linearGradient>
      <mask id={`${id}-fade`} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}>
        <rect width={width} height={height} fill={`url(#${id}-ease)`} />
      </mask>
    </>
  )
}

function HourAxis({ ticks }) {
  return (
    <div className="wear-hours" aria-hidden="true">
      {ticks.map(t => (
        <span key={t.at} className={`wear-hour wear-hour--${side(t.at)}`} style={{ left: `${t.at}%` }}>{nameOf(t)}</span>
      ))}
    </div>
  )
}

/**
 * The hours behind a chip as one chart: the reading as a curve, with the hours the hazard is
 * on for filled in its color, and what falls each hour as bars on the same hours. Dragging
 * along it reads out an hour at the top right.
 * A Details page's rows each have a level instead (`label` and `color`), and a block is one
 * stretch at the same level. `span` is the least range to draw, for a reading with no zero to
 * grow from; `mark` draws something for every third hour in the band under the curve.
 */
export function HourChart({ title, rows: allRows, end: rawEnd, day, name, Icon, runIcon, color, span, max, format, short = format, formatSub, amounts, mark }) {
  const [ref, width] = useMeasure()
  const [chartRef, { height }] = useBox()
  const H = Math.max(CHART_LEAST, height)
  const bottom = H - BAND_H
  const clipId = `chip-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const [picked, setPicked] = useState(null)

  // Only the hours the forecast covers.
  const has = (r) => Number.isFinite(r?.value)
  const last = allRows.findLastIndex(has)
  const rows = allRows.slice(Math.max(0, allRows.findIndex(has)), last + 1)
  if (!rows.length) return null
  const whole = last === allRows.length - 1
  const end = whole && has(rawEnd) ? rawEnd : { time: (whole ? rawEnd : allRows[last + 1])?.time ?? rows.at(-1).time, value: rows.at(-1).value }

  const n = rows.length
  const all = [...rows, end]
  const values = all.filter(has).map(r => r.value)
  const x = (i) => (i / n) * width
  const lo = Math.min(...values), hi = Math.max(...values)
  const [from, to] = span
    ? [(lo + hi - Math.max(hi - lo, span)) / 2, (lo + hi + Math.max(hi - lo, span)) / 2]
    : [0, max ?? Math.max(hi, 1)]
  const y = (v) => bottom - Math.min(1, Math.max(0, (v - from) / (to - from))) * (bottom - CURVE_TOP)
  const pts = all.flatMap((r, i) => (has(r) ? [[x(i), y(r.value)]] : []))
  const line = smoothPath(pts)
  const ticks = barTicks({ hours: rows, end })
  const parts = dayParts(rows)
  const runs = onRuns(rows)
  // With color coding off the fill is the text's own color, so it stays faint enough to read on.
  const plain = (c) => !!c?.includes('--text-primary')

  const nowAt = rows.findIndex(r => r.now)
  const at = picked != null && picked < n ? picked : nowAt
  const shown = rows[at]
  const read = shown
    ? [nameOf(shown), has(shown) ? format(shown.value) : '-', formatSub && shown.sub != null && formatSub(shown.sub)].filter(Boolean).join(' · ')
    : day

  const most = amounts ? Math.max(0, ...rows.map(r => r.sub ?? 0)) : 0
  const peak = rows.findIndex(r => r.sub === most)
  const barH = (v) => (v / most) * (AMOUNT_H - AMOUNT_TOP)

  const pick = (e) => {
    const box = e.currentTarget.getBoundingClientRect()
    if (box.width) setPicked(Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * n))))
  }

  return (
    <section className="chart-fill chip-colors" style={{ '--chip-c': color }}>
      <h3 className="chip-head">{title}<span>{read}</span></h3>
      <div className="chip-hours" ref={ref} onPointerDown={pick} onPointerMove={pick}>
        {width > 0 && (
          <>
            <div className="wear-parts" aria-hidden="true">
              {parts.map(p => (
                <span key={p.start} style={{ width: x(p.end - p.start) }}>{x(p.end - p.start) >= 66 ? p.name : ''}</span>
              ))}
            </div>
            <div className="wear-chart" ref={chartRef}>
              <svg
                width={width} height={H} role="img"
                aria-label={`${title} by hour: ${rows.filter(has).map(r => `${format(r.value)} at ${nameOf(r)}`).join(', ')}`}
              >
                <defs><clipPath id={clipId}><path d={`${line} L ${width} ${H} L 0 ${H} Z`} /></clipPath><FillFade id={clipId} width={width} height={H} /></defs>
                <g clipPath={`url(#${clipId})`} mask={`url(#${clipId}-fade)`}>
                  {runs.map((r, i) => (
                    <rect
                      key={r.start} className={`chip-block-fill${r.on ? ' chip-block-fill--on' : ''}${plain(r.color ?? color) ? ' chip-block-fill--plain' : ''}`}
                      x={x(r.start) + (i ? 1 : 0)} y="0" height={H}
                      width={Math.max(0, x(r.count) - (i ? 1 : 0) - (i < runs.length - 1 ? 1 : 0))}
                      style={r.color ? { '--chip-c': r.color } : undefined}
                    />
                  ))}
                </g>
                {parts.slice(1).map(p => <line key={p.start} className="wear-part-line" x1={x(p.start)} x2={x(p.start)} y1="0" y2={H} />)}
                <path className="wear-curve" d={line} />
                {ticks.map(t => {
                  if (!has(t) || !short) return null
                  const px = (t.at / 100) * width
                  return (
                    <text key={t.at} className="wear-temp" x={px} y={topNear(pts, px) - 11} textAnchor={side(t.at)}>{short(t.value)}</text>
                  )
                })}
                {at > 0 && has(shown) && (
                  <>
                    <line className="chip-cursor" x1={x(at)} x2={x(at)} y1={y(shown.value)} y2={H} />
                    <circle className="wear-dot" cx={x(at)} cy={y(shown.value)} r="4.5" />
                  </>
                )}
              </svg>
              {mark ? (
                <div className="wear-blocks chip-marks" aria-hidden="true">
                  {rows.map((r, i) => i % 3 === 1 && <span key={r.key} style={{ left: x(i + 0.5) }}>{mark(r)}</span>)}
                </div>
              ) : (
                <div className="wear-blocks chip-blocks" aria-hidden="true">
                  {runs.map(r => {
                    const w = x(r.count)
                    const text = r.label ?? (r.on ? name : null)
                    const RunIcon = runIcon ? runIcon(rows.slice(r.start, r.start + r.count)) : Icon
                    return (
                      <div key={r.start} className="wear-block" style={{ width: w }}>
                        {text && RunIcon && w >= 26 && <RunIcon size={20} />}
                        {text && text.length * 7.6 + (RunIcon ? 44 : 14) <= w && <span>{text}</span>}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
            <HourAxis ticks={ticks} />
            {most > 0 && (
              <>
                <h3 className="chip-head chip-head--amounts">
                  {amounts}<span>{formatSub(rows.reduce((sum, r) => sum + (r.sub ?? 0), 0))} in all</span>
                </h3>
                <svg width={width} height={AMOUNT_H} style={{ display: 'block' }} aria-hidden="true">
                  {rows.map((r, i) => r.sub > 0 && (
                    <rect
                      key={r.key} className={`chip-amount${i === picked ? ' chip-amount--picked' : r.on ? ' chip-amount--on' : ''}`}
                      x={x(i) + x(1) * 0.14} width={Math.min(x(1) * 0.72, 40)} rx="3"
                      y={AMOUNT_H - Math.max(2, barH(r.sub))} height={Math.max(2, barH(r.sub))}
                    />
                  ))}
                  <line className="chip-base" x1="0" x2={width} y1={AMOUNT_H - 0.5} y2={AMOUNT_H - 0.5} />
                  <text
                    className="chip-amount-text" y={AMOUNT_TOP - 7} textAnchor="middle"
                    x={Math.min(width - 28, Math.max(28, x(peak) + x(1) * 0.14 + Math.min(x(1) * 0.72, 40) / 2))}
                  >
                    {formatSub(most)}
                  </text>
                </svg>
                <HourAxis ticks={ticks} />
              </>
            )}
          </>
        )}
      </div>
    </section>
  )
}

const WEEK_H = 146
const WEEK_TOP = 30
const WEEK_BOTTOM = 118

/** Seven days side by side, the chip's own day picked out: a line for highs, bars for amounts. */
export function WeekChart({ title, rows, line, format, color }) {
  const [ref, width] = useMeasure()
  const values = rows.map(r => r.value).filter(Number.isFinite)
  if (!values.length) return null
  const col = width / rows.length
  const x = (i) => (i + 0.5) * col
  const lo = Math.min(...values), hi = Math.max(...values)
  const span = line ? Math.max(hi - lo, WEEK_SPAN) : Math.max(hi, 0.01)
  const base = line ? (lo + hi - span) / 2 : 0
  const bottom = line ? WEEK_BOTTOM - 12 : WEEK_BOTTOM
  const y = (v) => bottom - ((v - base) / span) * (bottom - WEEK_TOP)
  const barW = Math.min(34, col * 0.62)
  const days = rows.map((r, i) => ({ ...r, i })).filter(r => Number.isFinite(r.value))

  return (
    <section className="chip-colors" style={{ '--chip-c': color }}>
      <h3 className="chip-head">{title}</h3>
      <div className="chip-week" ref={ref}>
        {width > 0 && (
          <svg width={width} height={WEEK_H} role="img" aria-label={`${title}: ${days.map(r => `${r.when} ${format(r.value)}`).join(', ')}`}>
            {line
              ? <path className="wear-curve" d={smoothPath(days.map(r => [x(r.i), y(r.value)]))} />
              : <line className="chip-base" x1="0" x2={width} y1={WEEK_BOTTOM} y2={WEEK_BOTTOM} />}
            {days.map(r => (
              <g key={r.key}>
                {line
                  ? <circle className={`chip-week-dot${r.on ? ' chip-week-dot--on' : ''}`} cx={x(r.i)} cy={y(r.value)} r={r.on ? 5.5 : 3.5} />
                  : r.value > 0 && (
                    <rect
                      className={`chip-amount${r.on ? ' chip-amount--on' : ''}`} x={x(r.i) - barW / 2} width={barW} rx="4"
                      y={Math.min(y(r.value), WEEK_BOTTOM - 2)} height={Math.max(2, WEEK_BOTTOM - y(r.value))}
                    />
                  )}
                <text className={`chip-week-value${r.on ? ' chip-week-value--on' : ''}`} x={x(r.i)} y={y(r.value) - (line ? 13 : 8)} textAnchor="middle">
                  {format(r.value)}
                </text>
              </g>
            ))}
            {rows.map((r, i) => (
              <text key={r.key} className={`chip-week-day${r.on ? ' chip-week-day--on' : ''}`} x={x(i)} y={WEEK_H - 6} textAnchor="middle">{r.when}</text>
            ))}
          </svg>
        )}
      </div>
    </section>
  )
}

/** The week as a bar a day in its level's color, over a key. A day opens its hours in the chart above. */
export function LevelWeek({ title, days, picked, onPick }) {
  const levels = [...new Map(days.map(d => [d.label, d])).values()].sort((a, b) => a.index - b.index)
  return (
    <section className="chip-colors">
      <h3 className="chip-head">{title}</h3>
      <div className="chip-days">
        {days.map(({ key, name, label, note, color, pct, Icon, canOpen }) => (
          <button
            key={key} type="button" className="chip-day" disabled={!canOpen} aria-pressed={picked === key}
            aria-label={[name, `${label} risk`, note].filter(Boolean).join(', ')} onClick={() => onPick(key)}
          >
            <span className="chip-day-plot">
              {Icon && <Icon size={18} aria-hidden="true" />}
              <span className="chip-day-bar" style={{ height: `${pct * 0.74}%`, '--chip-c': color }} />
            </span>
            <span className="chip-day-name">{name}</span>
          </button>
        ))}
      </div>
      <ul className="wear-key chip-level-key" aria-hidden="true">
        {levels.map(l => <li key={l.label}><i style={{ '--chip-c': l.color }} />{l.label}</li>)}
      </ul>
    </section>
  )
}
