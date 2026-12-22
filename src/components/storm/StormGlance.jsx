import { CloudHail, CloudRain, Snowflake, Wind, Zap } from 'lucide-react'
import { stormLevel } from '../../utils/stormRisk'
import { laneWords, spanStatus, SPAN_NAMES, stormSpan } from '../../utils/stormSpan'
import { holdUnits, whenWords } from '../../utils/stormBrief'

const TICKS = 41
const ICONS = { ice: CloudHail, snow: Snowflake, thunder: Zap, rain: CloudRain, wind: Wind }

/** The storm's score out of 100, on a dial open at the foot. */
function StormMeter({ score, caption }) {
  const level = stormLevel(score)
  const lit = Math.round((score / 100) * TICKS)
  return (
    <div className="sc-meter" role="img" aria-label={`${caption}: ${level.label.toLowerCase()}, ${Math.round(score)} out of 100`}>
      <svg viewBox="-50 -50 100 100" aria-hidden="true">
        {Array.from({ length: TICKS }, (_, i) => (
          <line
            key={i}
            y1="-46" y2="-38"
            transform={`rotate(${-135 + (i / (TICKS - 1)) * 270})`}
            style={i < lit ? { stroke: stormLevel((i / TICKS) * 100).color, strokeOpacity: 1 } : undefined}
          />
        ))}
      </svg>
      <p aria-hidden="true"><b>{Math.round(score)}</b><span>{level.label}</span></p>
      <small aria-hidden="true">{caption}</small>
    </div>
  )
}

// The whole storm end to end, colored by what's falling, with what's over grayed out.
function StormTimeBar({ span, status: { said, past }, nowIso }) {
  const { from, to, open, parts, lanes } = span
  // With one thing all the way through, the bar has said it.
  const listed = lanes.length > 1 || lanes[0]?.spells.length > 1
  return (
    <div className="sc-span">
      <div className="sc-span-bar" role="progressbar" aria-label="How far through the storm it is" aria-valuenow={Math.round(past * 100)} aria-valuetext={said}>
        <span>
          {parts.map((p, k) => <i key={k} data-kind={p.kind ?? undefined} style={{ flexGrow: p.hours }} />)}
          {past > 0 && <i className="sc-span-past" style={{ width: `${past * 100}%` }} />}
        </span>
        {past > 0 && past < 1 && <i className="sc-span-now" style={{ left: `${past * 100}%` }} />}
      </div>
      <p className="sc-span-ends"><span>{whenWords(from, nowIso)}</span><span>{open ? 'No end in the forecast yet' : whenWords(to, nowIso)}</span></p>
      {listed && (
        <ul className="sc-lanes">
          {lanes.map((lane) => {
            const Icon = ICONS[lane.kind]
            return (
              <li key={lane.kind} data-kind={lane.kind}>
                <Icon size={18} aria-hidden="true" />
                <b>{SPAN_NAMES[lane.kind]}</b>
                <span>{laneWords(lane, span, nowIso).map((line) => <span key={line}>{line}</span>)}</span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** The storm at a glance: how bad it gets, how long until it starts or ends, and what comes when. */
export function StormGlance({ brief, nowIso, children }) {
  const span = stormSpan(brief)
  const status = span && spanStatus(span, nowIso)
  const ahead = brief.phase === 'ahead' || (brief.phase === 'alert' && brief.alertFrom > nowIso)
  return (
    <>
      <div className="sc-glance">
        <StormMeter score={brief.severity} caption={ahead ? 'Expected peak' : 'Threat level'} />
        <div>
          {/* Under a warning there are two clocks, so it says which one this is. */}
          {status && <h3>{holdUnits(brief.phase === 'act' ? status.said.replace(/^Ends/, brief.onset ? 'Storm ends' : 'Warning ends') : status.said)}</h3>}
          {children}
        </div>
      </div>
      {span && <StormTimeBar span={span} status={status} nowIso={nowIso} />}
    </>
  )
}
