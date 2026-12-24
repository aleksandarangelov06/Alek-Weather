import { memo, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { sampleStorm } from '../utils/samplePrecip'
import { clock, dayWord, stormBrief } from '../utils/stormBrief'
import { spanStatus, stormSpan } from '../utils/stormSpan'
import { stormCardWords } from '../utils/stormCardWords'
import { curve } from './storm/plot'
import { preloadStormCenter } from './stormCenterChunk'
import { currentHourIndex, localNow, naiveMinutes } from './web/webData'

const DAY_MIN = 24 * 60

// The whole storm as one swell, as in the Storm Center: how hard by the hour, and where it is now.
function Swell({ span, kind, past }) {
  const { from, to, open, levels } = span
  const y = levels.map((h) => 100 - 94 * h.drawn)
  const line = curve([[0, 100], ...y.map((v, i) => [((i + 0.5) / y.length) * 100, v]), [100, open ? y.at(-1) : 100]])
  const long = naiveMinutes(to) - naiveMinutes(from) >= DAY_MIN
  const label = (iso) => `${long ? `${dayWord(iso, 'short')} ` : ''}${clock(iso)}`
  return (
    <span className="storm-card-graph" data-kind={kind} style={{ '--past': `${past * 100}%` }} aria-hidden="true">
      <span className="storm-card-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          <path d={`${line}V100H0Z`} fill="var(--kind)" />
        </svg>
        {past > 0 && past < 1 && <i />}
      </span>
      <span className="storm-card-times">
        <span>{label(from)}</span>
        {!open && <span>{label(to)}</span>}
      </span>
    </span>
  )
}

/** The phone's way into the Storm Center: only there while a storm is on or near. One of
    the forecast's movable cards, so never above the current weather. `event` is the storm it's there for, `now` the minute clock. */
export const StormCard = memo(function StormCard({ event, weather, alerts, liveCode, now, onOpen }) {
  const { hourly, timezone } = weather
  const nowIso = localNow(timezone)
  const toMs = (iso) => Math.round(now / 60000 + naiveMinutes(iso) - naiveMinutes(nowIso)) * 60000
  const brief = stormBrief({ weather, alerts, liveCode, start: currentHourIndex(hourly, timezone), now, toMs })
  // A storm just gone is kept a while, so the card doesn't come and go with each reading.
  if (!brief && event.mode !== 'live') return null
  const span = brief && stormSpan(brief)
  const { say, more } = brief ? stormCardWords(brief, span, nowIso) : { say: 'Winding down', more: '' }
  return <StormCardView say={say} more={more} span={span} kind={brief?.kind} nowIso={nowIso} onOpen={onOpen} />
})

function StormCardView({ say, more, span, kind, nowIso, onOpen }) {
  return (
    <button
      type="button"
      className="card storm-card"
      onPointerDown={preloadStormCenter}
      onClick={onOpen}
      aria-label={['Storm Center', say, more].filter(Boolean).join('. ')}
    >
      <span className="storm-card-text">
        <span className="section-label">
          Storm Center
          <ChevronRight size={17} aria-hidden="true" />
        </span>
        <span className="storm-card-say">{say}</span>
        {more && <span className="storm-card-more">{more}</span>}
      </span>
      {span?.levels.length > 0 && <Swell span={span} kind={kind} past={spanStatus(span, nowIso).past} />}
    </button>
  )
}

/** The card with a made-up storm in it, for editing the layout on a calm day. */
export function SampleStorm({ timezone }) {
  const [storm] = useState(() => sampleStorm(localNow(timezone)))
  return <StormCardView {...storm} />
}
