import { useEffect, useId, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { clock, dayWord, holdUnits, isWindKind } from '../../utils/stormBrief'
import { bandNames, hourWords, intensity } from '../../utils/stormScene'
import { formatPrecip, formatWind, snowText } from '../../utils/units'

const RUN_MS = 40000 // the whole storm, played through
const MAX_STEP_MS = 900 // slow enough to read each hour

// A smooth line through the hours that never dips below zero or bulges past a peak.
function curve(points) {
  const n = points.length
  const slope = points.map((_, k) => {
    if (k === 0 || k === n - 1) return 0
    const a = points[k][1] - points[k - 1][1]
    const b = points[k + 1][1] - points[k][1]
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  })
  let d = `M${points[0].join()}`
  for (let k = 1; k < n; k++) {
    const [x0, y0] = points[k - 1]
    const [x1, y1] = points[k]
    const third = (x1 - x0) / 3
    d += `C${x0 + third},${y0 + slope[k - 1] / 3} ${x1 - third},${y1 - slope[k] / 3} ${x1},${y1}`
  }
  return d
}

/**
 * How hard the storm hits, hour by hour. Drag along it, or press play: the sky behind the
 * page is the hour picked here.
 */
export function StormGraph({ brief: b, units, picked, onPick, children }) {
  const id = useId()
  const [playing, setPlaying] = useState(false)
  const { hours } = b
  const n = hours.length
  const live = b.phase === 'now' || b.phase === 'act'
  const held = picked ? hours.findIndex((h) => h.time === picked) : -1
  const at = held >= 0 ? held : live ? Math.max(0, b.nowAt) : -1
  const h = hours[at]
  const windy = isWindKind(b.kind)
  const x = (k) => ((k + 0.5) / n) * 100
  const stepMs = Math.min(MAX_STEP_MS, RUN_MS / n)

  const line = curve([[0, 100 - intensity(b.kind, hours[0].value) * 100],
    ...hours.map((v, k) => [x(k), 100 - intensity(b.kind, v.value) * 100]),
    [100, 100 - intensity(b.kind, hours[n - 1].value) * 100]])

  useEffect(() => {
    if (!playing) return
    const next = at + 1
    const t = setTimeout(() => {
      if (next >= n) setPlaying(false)
      else onPick(hours[next].time)
    }, next >= n ? 0 : stepMs)
    return () => clearTimeout(t)
  }, [playing, at, n]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = () => {
    // From the end, start over.
    if (!playing && at >= n - 1) onPick(hours[0].time)
    setPlaying(!playing)
  }
  const pick = (k) => { setPlaying(false); onPick(hours[Math.max(0, Math.min(n - 1, k))].time) }
  const point = (e) => {
    if (e.type === 'pointermove' && !e.buttons) return
    const r = e.currentTarget.getBoundingClientRect()
    pick(Math.floor(((e.clientX - r.left) / r.width) * n))
  }

  let title = 'Hour by hour'
  let line2 = 'Press play, or drag across the storm.'
  if (h) {
    const soFar = hours.slice(0, at + 1).reduce((s, v) => s + v.value, 0)
    const fallen = b.kind === 'snow' ? snowText(soFar, units) : formatPrecip(soFar, units)
    title = held < 0 ? 'Right now' : `${clock(h.time)} ${dayWord(h.time)}`
    line2 = [
      `${hourWords(b.kind, h)}${h.thunder ? ' and lightning' : ''}`,
      !windy && soFar >= (b.kind === 'snow' ? 0.05 : 0.005) && `${fallen} so far`,
      `gusts ${formatWind(h.gust, units)}`,
    ].filter(Boolean).join(', ')
  }
  const ticks = [0, Math.round((n - 1) / 3), Math.round(((n - 1) * 2) / 3), n - 1]

  return (
    <div className="sc-graph" data-kind={b.kind}>
      <div className="sc-graph-head">
        <button type="button" className="sc-play" onClick={toggle} aria-label={playing ? 'Pause' : 'Play the storm'}>
          {playing ? <Pause size={20} aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}
        </button>
        <p><b>{title}</b><span>{holdUnits(line2)}</span></p>
      </div>
      <div className="sc-plot" onPointerDown={point} onPointerMove={point}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={id} x1="0" y1="100" x2="0" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0.16" stopColor="var(--low)" />
              <stop offset="0.5" stopColor="var(--mid)" />
              <stop offset="0.84" stopColor="var(--high)" />
            </linearGradient>
          </defs>
          <path d={`${line}V100H0Z`} fill={`url(#${id})`} />
        </svg>
        {b.nowAt > 0 && <i className="sc-past" style={{ width: `${x(b.nowAt)}%` }} />}
        {bandNames(b.kind).map((name, k) => <span key={name} className="sc-band" style={{ bottom: `${(k * 100) / 3}%` }} aria-hidden="true">{name}</span>)}
        {at >= 0 && <i className="sc-head" style={{ left: `${x(at)}%`, '--step': playing ? `${stepMs}ms` : undefined }} />}
        <input
          type="range"
          min="0"
          max={n - 1}
          value={Math.max(0, at)}
          onChange={(e) => pick(+e.target.value)}
          aria-label="Hour of the storm"
          aria-valuetext={h ? `${title}: ${line2}` : 'No hour picked'}
        />
      </div>
      <div className="sc-ticks" aria-hidden="true">
        {ticks.map((k) => <span key={k}>{dayWord(hours[k].time, 'short')} {clock(hours[k].time)}</span>)}
      </div>
      {children}
    </div>
  )
}
