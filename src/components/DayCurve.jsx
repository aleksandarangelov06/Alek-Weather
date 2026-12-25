import { useId } from 'react'
import { PARTS } from '../utils/briefing'
import { smoothPath } from './web/chartUtils'

const W = 100, H = 100, PAD = 8

/** A day's temperature from hour `from` to hour `to` (past 24 for the next day), as one line that
    fills the room it's given, split where each of `parts` starts. */
export function DayCurve({ hourly, dateStr, from, to, ink, parts = PARTS }) {
  const id = useId().replace(/:/g, '')
  const first = hourly.time.indexOf(`${dateStr}T${String(from).padStart(2, '0')}:00`)
  const temps = first < 0 ? [] : hourly.temperature_2m.slice(first, first + to - from + 1)
  if (temps.length < 3 || !temps.every(Number.isFinite)) return null

  const lo = Math.min(...temps)
  const span = Math.max(Math.max(...temps) - lo, 6) // a steady day stays a flat line
  const x = (k) => (k / (temps.length - 1)) * W
  const line = smoothPath(temps.map((t, k) => [x(k), H - PAD * 2 - ((t - lo) / span) * (H - PAD * 3)]))
  const splits = parts.map((p) => p.from).filter((h) => h > from && h < to)

  return (
    <svg className="brief-curve" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-ink`} gradientUnits="userSpaceOnUse" x1="0" x2={W} y1="0" y2="0">
          {temps.map((t, k) => <stop key={k} offset={k / (temps.length - 1)} style={{ stopColor: ink(t) ?? 'var(--text-secondary)' }} />)}
        </linearGradient>
        <linearGradient id={`${id}-fade`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.32" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id={`${id}-mask`}><rect width={W} height={H} fill={`url(#${id}-fade)`} /></mask>
      </defs>
      {splits.map((h) => (
        <line key={h} className="brief-curve-split" x1={x(h - from)} x2={x(h - from)} y1="0" y2={H} vectorEffect="non-scaling-stroke" />
      ))}
      <path d={`${line} L ${W} ${H} L 0 ${H} Z`} fill={`url(#${id}-ink)`} mask={`url(#${id}-mask)`} />
      <path className="brief-curve-line" d={line} stroke={`url(#${id}-ink)`} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
