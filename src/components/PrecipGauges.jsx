import { CloudRain, Snowflake } from 'lucide-react'
import { fallsNow } from '../utils/weatherCodes'
import { formatPrecip, roughAmount, snowText } from '../utils/units'
import './PrecipGauges.css'

// Under this share the bar is as good as empty, and is left out.
const BAR_FROM = 0.1

// `lead`: nothing is over the totals, so they're the card's headline. Under the intensity
// they're one small line, with no bar: the intensity's is the only one on the card then.
// `lull`: it's dry for now with more on the way, and `ends` says when it's over ("ends Fri 1 PM") if that's known.
export function GaugeList({ precip, window: w, clock, units, liveCode, lead, lull = false, ends = null }) {
  const gauges = [
    precip?.rain && { id: 'rain', name: 'Rain', Icon: CloudRain, fmt: (x) => roughAmount(formatPrecip(x, units)), ...precip.rain },
    precip?.snow && { id: 'snow', name: 'Snow', Icon: Snowflake, fmt: (x) => roughAmount(snowText(x, units)), ...precip.snow },
  ].filter(Boolean)
  if (!gauges.length) return null
  // Rain and snow in one spell can stop at different times, so neither gets the end.
  const end = gauges.length === 1 ? ends : null
  return (
    <div className={`sc-accum-gauges${lead ? ' sc-accum-gauges--lead' : ''}`}>
      {gauges.map((g) => (
        <PrecipGauge key={g.id} gauge={g} window={w} clock={clock} liveCode={liveCode} lead={lead} lull={lull} ends={end} icon={lead || gauges.length > 1} />
      ))}
    </div>
  )
}

// What has fallen is counted from the forecast's hours, not measured. With nothing counted yet,
// only the total is shown: rain can be falling hard ahead of the hour it was forecast for.
function PrecipGauge({ gauge: g, window: w, clock, liveCode, lead, lull, ends, icon }) {
  const total = `${w.openEnded ? 'at least ' : ''}${g.fmt(g.total)}`
  const fallingNow = fallsNow(g.id, liveCode)
  const counted = g.fmt(g.fallen) !== g.fmt(0)
  const done = clock >= w.end || g.frac >= 1
  const bar = lead && counted && g.frac >= BAR_FROM
  // Dry with nearly all of it still ahead: what's coming is the news, not what fell.
  const ahead = lull && !done && !bar
  const note = ahead ? ends
    : counted ? (!done ? (lull ? ends : null)
      : fallingNow || w.openEnded ? 'Still coming down' : 'All of it is down')
    : clock < w.start ? (fallingNow ? 'Started earlier than forecast' : ends)
    : fallingNow ? 'Just started' : 'None yet'
  // "12 of 87 mm": the unit once.
  const fell = w.openEnded ? g.fmt(g.fallen) : g.fmt(g.fallen).split(' ')[0]
  const { Icon } = g

  const words = (
    <div className="precip-line">
      <span className="precip-line-main">
        {icon && <Icon size={19} aria-hidden="true" />}
        {ahead ? <><strong>{w.openEnded && 'At least '}{g.fmt(g.total - g.fallen)}</strong> to come</>
          : counted ? <><strong>{fell}</strong> of {total} so far</>
          : <><strong>{total}</strong> expected</>}
      </span>
      {lead && note && <span className="precip-line-side">{note}</span>}
    </div>
  )
  if (!bar) return <div className={`sc-gauge sc-gauge--${g.id}`}>{words}</div>

  return (
    <div
      className={`sc-gauge sc-gauge--${g.id}`}
      role="meter"
      aria-label={`${g.name} so far`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(g.frac * 100)}
      aria-valuetext={[`${g.fmt(g.fallen)} of ${total}`, note].filter(Boolean).join('. ')}
    >
      {words}
      <div className="sc-gauge-bar" aria-hidden="true">
        <span className="sc-gauge-fill" style={{ width: `${Math.min(1, g.frac) * 100}%` }} />
      </div>
    </div>
  )
}
