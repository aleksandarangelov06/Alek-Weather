import { useEffect, useId, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { clock, dayWord, holdUnits, isWindKind } from '../../utils/stormBrief'
import { bandNames, hourWords, intensity } from '../../utils/stormScene'
import { formatPrecip, formatWind, snowText } from '../../utils/units'
import { curve } from './plot'
import { PlotLines, PlotScale } from './PlotScale'

const RUN_MS = 80000 // the whole storm, played through
const GUSTY = 25 // mph, from where gusts are worth a word
const MAX_STEP_MS = 1800 // slow enough to read each hour
const SLOP_PX = 8 // how far a finger goes before it's a drag or a scroll

function Reading({ title, what, rest, sizer = false }) {
  return (
    <p aria-hidden={sizer || undefined}>
      <b>{title}</b>{what && <span>{holdUnits(what)}</span>}{rest && <span>{holdUnits(rest)}</span>}
    </p>
  )
}

/**
 * How hard the storm hits, hour by hour. Drag along it, or press play: the sky behind the
 * page is the hour picked here, and until one is, it's the present: `sky` is that in words, `wind` its wind, `gust` its gusts in mph.
 * `onNow` lets go of the hour picked; with it, there's a button for that.
 */
export function StormGraph({ brief: b, units, picked, onPick, onNow = null, sky, wind, gust, children }) {
  const id = useId()
  const [playing, setPlaying] = useState(false)
  const { hours } = b
  const n = hours.length
  const live = b.phase === 'now' || b.phase === 'act'
  const held = picked ? hours.findIndex((h) => h.time === picked) : -1
  const at = held >= 0 ? held : live ? Math.max(0, b.nowAt) : -1
  const windy = isWindKind(b.kind)
  // Each hour is drawn over the time it covers.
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
  const pickAt = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    pick(Math.floor(((e.clientX - r.left) / r.width) * n))
  }
  // A finger here may be scrolling the page: it picks an hour once it goes sideways, or on a tap.
  const press = useRef(null) // { id, x, y, dragging }
  const onDown = (e) => {
    if (!e.isPrimary) return
    const mouse = e.pointerType === 'mouse'
    press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dragging: mouse }
    if (!mouse) return
    // A drag carries on when the pointer strays off the graph.
    e.currentTarget.setPointerCapture(e.pointerId)
    pickAt(e)
  }
  const onMove = (e) => {
    const p = press.current
    if (p?.id !== e.pointerId) return
    if (!p.dragging) {
      const dx = Math.abs(e.clientX - p.x)
      const dy = Math.abs(e.clientY - p.y)
      if (Math.max(dx, dy) < SLOP_PX) return
      if (dy >= dx) { press.current = null; return }
      p.dragging = true
    }
    pickAt(e)
  }
  const onUp = (e) => {
    const p = press.current
    if (p?.id !== e.pointerId) return
    press.current = null
    if (!p.dragging) pickAt(e)
  }
  const onCancel = () => { press.current = null }

  // What an hour says; `now` when it's the present and not one picked.
  const read = (k, now) => {
    const h = hours[k]
    // Before the storm, with no hour picked, the scene is the weather outside now.
    if (!h) return { title: 'Now', what: [sky, wind].filter(Boolean).join(', '), rest: '' }
    const soFar = now ? b.fallen : hours.slice(0, k + 1).reduce((s, v) => s + v.value, 0)
    const fallen = b.kind === 'snow' ? snowText(soFar, units) : formatPrecip(soFar, units)
    // Its day only when there are two of it.
    const title = now ? 'Now' : n > 24 ? `${clock(h.from)} ${dayWord(h.from, 'short')}` : clock(h.from)
    // The present is what's outside, which the hour's forecast can miss. Under a warning the
    // scene is the warning's, and either could contradict it.
    const what = !now ? `${hourWords(b.kind, h)}${h.thunder ? ' with lightning' : ''}`
      : b.phase === 'act' ? ''
      : windy ? hourWords(b.kind, { value: gust })
      : [sky, wind].filter(Boolean).join(', ')
    const gusts = now ? gust : h.gust
    const rest = [
      !windy && soFar >= (b.kind === 'snow' ? 0.05 : 0.005) && `${fallen} so far`,
      gusts >= GUSTY && `gusts to ${formatWind(gusts, units)}`,
    ].filter(Boolean).join(', ').replace(/^g/, 'G')
    return { title, what, rest }
  }
  const { title, what, rest } = read(at, held < 0)
  const names = bandNames(b.kind)
  const peak = Math.max(...hours.map((v) => intensity(b.kind, v.value))) * names.length
  const ticks = [hours[0].from, hours[Math.round(n / 3)].from, hours[Math.round((n * 2) / 3)].from, hours[n - 1].time]

  return (
    <div className="sc-graph" data-kind={b.kind}>
      <div className="sc-graph-head">
        <button type="button" className="sc-play" onClick={toggle} aria-label={playing ? 'Pause' : 'Play the storm'}>
          {playing ? <Pause size={20} aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}
        </button>
        {/* Every reading it can have, unseen in the same spot: as tall as the longest from the
            start, so nothing around it moves from hour to hour. */}
        <div className="sc-reading">
          <Reading title={title} what={what} rest={rest} />
          <Reading sizer {...read(live ? Math.max(0, b.nowAt) : -1, true)} />
          {hours.map((v, k) => <Reading key={v.time} sizer {...read(k, false)} />)}
        </div>
        {onNow && <button type="button" className={`sc-now${held < 0 ? ' is-off' : ''}`} onClick={() => { setPlaying(false); onNow() }}>Back to now</button>}
      </div>
      <div className="sc-panel">
        <PlotScale names={names} reached={(k) => peak > k}>
          <div className="sc-plot" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onCancel}>
            <PlotLines names={names} />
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
            {at >= 0 && <i className="sc-head" style={{ left: `${x(at)}%`, '--step': playing ? `${stepMs}ms` : undefined }} />}
            <input
              type="range"
              min="0"
              max={n - 1}
              value={Math.max(0, at)}
              onChange={(e) => pick(+e.target.value)}
              aria-label="Hour of the storm"
              aria-valuetext={`${title}: ${[what, rest].filter(Boolean).join(', ')}`}
            />
          </div>
          <div className="sc-ticks" aria-hidden="true">
            {ticks.map((t) => <span key={t}>{dayWord(t, 'short')} {clock(t)}</span>)}
          </div>
        </PlotScale>
        {children}
      </div>
    </div>
  )
}
