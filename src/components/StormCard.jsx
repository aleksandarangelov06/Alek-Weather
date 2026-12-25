import { memo } from 'react'
import { clock, dayWord } from '../utils/stormBrief'
import { useStormChange } from '../hooks/useStormChange'
import { readStorm } from '../utils/stormReading'
import { stormSpan } from '../utils/stormSpan'
import { stormCardWords } from '../utils/stormCardWords'
import { amountWords } from '../utils/stormSentence'
import { preloadStormCenter } from './stormCenterChunk'

const BAR_MAX = 64
const BAR_MIN = 6
const DRY = 4
const LONG = 24 // hours, from where a time needs its day

const plusHours = (iso, n) => new Date(Date.parse(`${iso}:00Z`) + n * 3600000).toISOString().slice(0, 16)
const lowerFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1)

// The storm by the hour, drawn as the rain card draws its next two hours. What's over is faded.
function StormBars({ span, kind, nowIso }) {
  const n = span.levels.length
  const long = n > LONG
  const every = Math.ceil(n / (long ? 3 : 4))
  const room = long ? 0.2 : 0.13 // of the row, for the last time to fit in
  const bars = span.levels.map((h, i) => ({
    time: plusHours(span.from, i),
    dry: !h.kinds.length,
    v: h.drawn,
    label: i % every === 0 && (n - i) / n >= room,
  }))
  return (
    <span
      className="storm-bars"
      data-kind={kind}
      style={{ '--n': n, '--gap': `${n <= 12 ? 6 : n <= LONG ? 3 : 1}px` }}
      aria-hidden="true"
    >
      <span className="storm-bars-row">
        {bars.map((b) => (
          <span
            key={b.time}
            className={`storm-bar${b.dry ? ' storm-bar--dry' : ''}${plusHours(b.time, 1) <= nowIso ? ' storm-bar--past' : ''}`}
            style={{ height: b.dry ? DRY : Math.max(BAR_MIN, Math.round(b.v * BAR_MAX)) }}
          />
        ))}
      </span>
      <span className="storm-bars-times">
        {bars.map((b) => <span key={b.time}>{b.label && `${long ? `${dayWord(b.time, 'short')} ` : ''}${clock(b.time)}`}</span>)}
      </span>
    </span>
  )
}

/** The phone's way into the Storm Center: only there while a storm is on or near. One of
    the forecast's movable cards, so never above the current weather. `event` is the storm it's there for, `now` the minute clock.
    With `always` (Settings) it's there on a calm day too, and `event` can be null.
    Running totals are left to the Storm Center: they take some reading at a glance. */
export const StormCard = memo(function StormCard({ event, weather, alerts, liveCode, now, units, onOpen, place = null, always = false }) {
  const { nowIso, brief } = readStorm({ weather, alerts, liveCode, now })
  // Notes the forecast while the storm is on Home, for the Storm Center to say what has changed.
  useStormChange({ brief, place, now, nowIso, source: weather.current?.forecast_source, units })
  // A storm just gone is kept a while, so the card doesn't come and go with each reading.
  if (!brief && event?.mode !== 'live') {
    return always ? <StormCardView say="No storms right now" more="" span={null} onOpen={onOpen} /> : null
  }
  const span = brief && stormSpan(brief)
  const { say, more } = brief ? stormCardWords(brief, span, nowIso) : { say: 'The storm is winding down', more: '' }
  // Still ahead: how much. The bars show when it's hardest. Under way: when it lets up.
  const amount = brief?.phase === 'ahead' ? amountWords(brief, units) : ''
  return <StormCardView say={say} more={brief?.phase === 'ahead' ? amount : more} span={span} kind={brief?.kind} nowIso={nowIso} onOpen={onOpen} />
})

function StormCardView({ say, more, span, kind, nowIso, onOpen }) {
  return (
    <button type="button" className="card storm-card" onPointerDown={preloadStormCenter} onClick={onOpen}>
      <span className="storm-card-say">{[say, more && lowerFirst(more)].filter(Boolean).join(', ')}.</span>
      {span?.levels.length > 0 && <StormBars span={span} kind={kind} nowIso={nowIso} />}
      <span className="storm-card-opens">Open Storm Center</span>
    </button>
  )
}
