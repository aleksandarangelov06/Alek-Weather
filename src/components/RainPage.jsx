import { useState } from 'react'
import { usePrecipSpell } from '../hooks/usePrecipSpell'
import { hourBars, spellNote, stepScale, stepText } from '../utils/rainPage'
import { barClass } from '../utils/rainSoon'
import { currentHourIndex, hourLabel } from './web/webData'
import './ChipDetails.css'
import './RainPage.css'

const clock = (iso) => `${+iso.slice(11, 13) % 12 || 12}:${iso.slice(14, 16)}`

const SPANS = [
  { id: 'soon', label: '2 hours', name: clock },
  { id: 'day', label: '24 hours', name: hourLabel },
]

/**
 * The page the rain card opens: how hard it falls, on one chart, over the next two hours or
 * the next day. The title is the card's sentence, by the clock where the card counts down. `snap` is what the card stood for
 * when it was tapped (RainSoon.jsx).
 */
export function RainPage({ snap, units }) {
  const { info, hourly, timezone } = snap
  const { snow } = info
  const [span, setSpan] = useState('soon')
  const [picked, setPicked] = useState(null)
  const [day] = useState(() => hourBars(hourly, currentHourIndex(hourly, timezone), info))
  const note = spellNote(usePrecipSpell(hourly, timezone), info, timezone)

  const { name } = SPANS.find((s) => s.id === span)
  const bars = span === 'day' ? day : info.bars
  const { bands, heights } = stepScale(bars, snow)
  const say = (b, i) => `${i === 0 ? 'Now' : name(b.time)} · ${stepText(b, snow, units)}`
  const pick = (e) => {
    const box = e.currentTarget.getBoundingClientRect()
    if (box.width) setPicked(Math.min(bars.length - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * bars.length))))
  }
  const columns = { gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }

  return (
    <>
      {note && <p className="wear-note rain-note">{note}</p>}
      <div className={`glance-switch wear-switch${span === 'day' ? ' glance-switch--tomorrow' : ''}`} role="group" aria-label="How far ahead">
        <span className="glance-switch-pill" aria-hidden="true" />
        {SPANS.map(({ id, label }) => (
          <button
            key={id} type="button" className="glance-switch-btn" aria-pressed={span === id}
            onClick={() => { setSpan(id); setPicked(null) }}
          >
            {label}
          </button>
        ))}
      </div>
      <section>
        <p className="rain-read">{say(bars[picked ?? 0], picked ?? 0)}</p>
        <div className={`rain-steps rain-steps--${span}${bands.length ? ' rain-steps--bands' : ''}`}>
          {bands.length > 0 && (
            <div className="rain-steps-bands" aria-hidden="true">
              {[...bands].reverse().map((band) => <span key={band}>{band}</span>)}
            </div>
          )}
          <div
            className="rain-steps-bars" style={columns} onPointerDown={pick} onPointerMove={pick}
            role="img" aria-label={`${snow ? 'Snow' : 'Rain'} ahead: ${bars.map(say).join(', ')}`}
          >
            {bars.map((b, i) => (
              <span key={b.time} className={`rain-steps-col${i === picked ? ' is-picked' : ''}`}>
                <span className={barClass(b, snow)} style={{ height: `max(4px, ${heights[i] * 100}%)` }} />
              </span>
            ))}
          </div>
          <div className="rain-soon-times rain-steps-times" style={columns} aria-hidden="true">
            {bars.map((b, i) => <span key={b.time}>{b.label ?? (i % 6 ? '' : i ? name(b.time) : 'Now')}</span>)}
          </div>
        </div>
      </section>
    </>
  )
}
