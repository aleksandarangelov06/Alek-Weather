import { useId, useState } from 'react'
import { barTicks, extremes, onRuns, rowKey } from '../utils/chipDetail'
import { smoothPath, useMeasure } from './web/chartUtils'
import { hourLabel } from './web/webData'
import './ChipDetails.css'

const CHART_H = 150
const CHART_TOP = 28     // room for a reading over the highest hour
const LINE_FOOT = 26     // and under the lowest, for a line
const LEAST_BAR = 3
const WEEK_SPAN = 15     // °F, so a steady week draws as a steady line
const AMOUNT_H = 78
const AMOUNT_TOP = 22

const side = (at) => (at === 0 ? 'start' : at === 100 ? 'end' : 'middle')
const nameOf = (r) => (r.now ? 'Now' : hourLabel(r.time))
const barGap = (n) => (n <= 12 ? 6 : n <= 18 ? 4 : 3)

/** The hours under a chart, evenly spaced. */
export function HourAxis({ ticks }) {
  return (
    <div className="wear-hours" aria-hidden="true">
      {ticks.map(t => (
        <span key={t.at} className={`wear-hour wear-hour--${side(t.at)}`} style={{ left: `${t.at}%` }}>{nameOf(t)}</span>
      ))}
    </div>
  )
}

/** What the colors mean: { label, color }, mildest first. */
function Key({ items }) {
  return (
    <ul className="chip-key" aria-hidden="true">
      {items.map(l => <li key={l.label}><i style={l.color && { '--chip-c': l.color }} className={l.color ? 'on' : undefined} />{l.label}</li>)}
    </ul>
  )
}

/**
 * The hours of a line, each stretch in its own color, with a dot and a reading at each of
 * `marks`. `pts` runs one past the hours, to where the last one ends.
 */
export function HourLine({ pts, runs, x, width, height, marks }) {
  const id = `line-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const d = smoothPath(pts)
  return (
    <>
      {runs.map(r => (
        <g key={r.start}>
          <clipPath id={`${id}-${r.start}`}>
            <rect x={r.start ? x(r.start) : -4} y="0" height={height} width={x(r.count) + (r.start ? 0 : 4) + (r.start + r.count >= pts.length - 1 ? 4 : 0)} />
          </clipPath>
          <path className={`chip-line${r.color ? ' on' : ''}`} style={r.color && { '--chip-c': r.color }} d={d} clipPath={`url(#${id}-${r.start})`} />
        </g>
      ))}
      {marks.map(m => {
        const px = Math.min(width - 6, Math.max(6, m.x))
        return (
          <g key={m.key}>
            <circle className="chip-dot" cx={px} cy={m.y} r="4.5" />
            <text className="chip-value" x={Math.min(width - 16, Math.max(16, m.x))} y={m.under ? m.y + 21 : m.y - 12} textAnchor="middle">{m.text}</text>
          </g>
        )
      })}
    </>
  )
}

/**
 * The hours behind a chip or a Details row: a flat bar for each, in the color of its own level,
 * with the one that matters labeled and a key under them. Dragging along reads out an hour at
 * the top right. `span` is for a reading with no zero to grow from, like a temperature: that's
 * a line instead, over at least that range. `worst` is 'low' where less is worse (visibility).
 * A row is { key, time, now, on, value, sub, label, color }: with no color of its own it takes
 * `color`, or gray when it isn't `on`. `mark` draws something under every third hour.
 */
export function HourChart({ title, rows: allRows, end: rawEnd, day, color, span, max, worst = 'high', format, short = format, formatSub, amounts, mark }) {
  const [ref, width] = useMeasure()
  const [picked, setPicked] = useState(null)

  // Only the hours the forecast covers.
  const has = (r) => Number.isFinite(r?.value)
  const last = allRows.findLastIndex(has)
  const rows = allRows.slice(Math.max(0, allRows.findIndex(has)), last + 1)
    .map(r => ({ ...r, color: r.on ? r.color ?? color : null }))
  if (!rows.length) return null
  const whole = last === allRows.length - 1
  const end = whole && has(rawEnd) ? rawEnd : { time: (whole ? rawEnd : allRows[last + 1])?.time ?? rows.at(-1).time, value: rows.at(-1).value }

  const n = rows.length
  const x = (i) => (i / n) * width
  const values = (span ? [...rows, end] : rows).filter(has).map(r => r.value)
  const lo = Math.min(...values), hi = Math.max(...values)
  const room = span ? Math.max(hi - lo, span) : 0
  const [from, to] = span ? [(lo + hi - room) / 2, (lo + hi + room) / 2] : [0, max ?? Math.max(hi, 1)]
  const foot = span ? CHART_H - LINE_FOOT : CHART_H
  const y = (v) => foot - Math.min(1, Math.max(0, (v - from) / (to - from))) * (foot - CHART_TOP)
  const ticks = barTicks({ hours: rows, end })
  // With color coding off everything is the text's own color, so it's fainter and has no key.
  const plain = rows.some(r => r.color?.includes('--text-primary'))
  const key = plain ? [] : rowKey(rows)

  const at = picked != null && picked < n ? picked : null
  const shown = rows[at ?? rows.findIndex(r => r.now)]
  const read = shown
    ? [nameOf(shown), has(shown) ? format(shown.value) : '-', formatSub && shown.sub != null && formatSub(shown.sub)].filter(Boolean).join(' · ')
    : day
  const { high, low } = extremes(rows)
  const top = worst === 'low' ? low : high

  const gap = barGap(n)
  const barW = Math.max(1, (width - gap * (n - 1)) / n)
  const barX = (i) => i * (barW + gap)
  const most = amounts ? Math.max(0, ...rows.map(r => r.sub ?? 0)) : 0
  const peak = rows.findIndex(r => r.sub === most)
  const barH = (v) => Math.max(2, (v / most) * (AMOUNT_H - AMOUNT_TOP))
  const inside = (px, room) => Math.min(width - room, Math.max(room, px))
  const barClass = (r, i) => `chip-bar${r.color ? ' on' : ''}${at != null && at !== i ? ' dim' : ''}`

  const pick = (e) => {
    const box = e.currentTarget.getBoundingClientRect()
    if (box.width) setPicked(Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * n))))
  }

  return (
    <section className={`chip-colors${plain ? ' chip-colors--plain' : ''}`}>
      <h3 className="chip-head">{title}<span>{read}</span></h3>
      <div className="chip-hours" ref={ref} onPointerDown={pick} onPointerMove={pick}>
        {width > 0 && (
          <>
            <svg
              className="chip-plot" width={width} height={CHART_H} role="img"
              aria-label={`${title} by hour: ${rows.filter(has).map(r => `${format(r.value)} at ${nameOf(r)}`).join(', ')}`}
            >
              {span ? (
                <>
                  <HourLine
                    pts={[...rows, end].flatMap((r, i) => (has(r) ? [[x(i), y(r.value)]] : []))}
                    runs={onRuns(rows)} x={x} width={width} height={CHART_H}
                    marks={at != null || !short ? [] : [
                      { key: 'high', x: x(high), y: y(rows[high].value), text: short(rows[high].value) },
                      ...(short(rows[low].value) === short(rows[high].value) ? []
                        : [{ key: 'low', x: x(low), y: y(rows[low].value), text: short(rows[low].value), under: true }]),
                    ]}
                  />
                  {at != null && has(rows[at]) && (
                    <>
                      <line className="chip-cursor" x1={x(at)} x2={x(at)} y1={CHART_TOP - 12} y2={CHART_H} />
                      <circle className="chip-dot" cx={inside(x(at), 6)} cy={y(rows[at].value)} r="5.5" />
                    </>
                  )}
                </>
              ) : (
                <>
                  {rows.map((r, i) => has(r) && (
                    <rect
                      key={r.key} className={barClass(r, i)} style={r.color && { '--chip-c': r.color }}
                      x={barX(i)} width={barW} rx={Math.min(4, barW / 2)}
                      y={Math.min(y(r.value), CHART_H - LEAST_BAR)} height={Math.max(LEAST_BAR, CHART_H - y(r.value))}
                    />
                  ))}
                  {at == null && short && rows[top].value > 0 && (
                    <text className="chip-value" x={inside(barX(top) + barW / 2, 18)} y={Math.min(y(rows[top].value), CHART_H - LEAST_BAR) - 9} textAnchor="middle">{short(rows[top].value)}</text>
                  )}
                </>
              )}
            </svg>
            <HourAxis ticks={ticks} />
            {mark && (
              <div className="chip-marks" aria-hidden="true">
                {rows.map((r, i) => i % 3 === 1 && <span key={r.key} style={{ left: x(i + 0.5) }}>{mark(r)}</span>)}
              </div>
            )}
            {key.length > 1 && <Key items={key} />}
            {most > 0 && (
              <>
                <h3 className="chip-head chip-head--amounts">
                  {amounts}<span>{formatSub(rows.reduce((sum, r) => sum + (r.sub ?? 0), 0))} in all</span>
                </h3>
                <svg className="chip-plot" width={width} height={AMOUNT_H} aria-hidden="true">
                  {rows.map((r, i) => r.sub > 0 && (
                    <rect
                      key={r.key} className={barClass(r, i)} style={r.color && { '--chip-c': r.color }}
                      x={barX(i)} width={barW} rx={Math.min(4, barW / 2)} y={AMOUNT_H - barH(r.sub)} height={barH(r.sub)}
                    />
                  ))}
                  <line className="chip-base" x1="0" x2={width} y1={AMOUNT_H - 0.5} y2={AMOUNT_H - 0.5} />
                  <text className="chip-value" y={AMOUNT_TOP - 7} textAnchor="middle" x={inside(barX(peak) + barW / 2, 28)}>{formatSub(most)}</text>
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
              ? <path className="chip-line" d={smoothPath(days.map(r => [x(r.i), y(r.value)]))} />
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
      <Key items={levels} />
    </section>
  )
}
