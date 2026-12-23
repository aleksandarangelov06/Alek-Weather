import { CloudRain, Snowflake } from 'lucide-react'
import { fallsNow } from '../utils/weatherCodes'
import { formatPrecip, snowText } from '../utils/units'
import './PrecipGauges.css'

// `lead`: nothing is over the totals, so they're the card's headline. Under the intensity
// they're one small line, with no bar: the intensity's is the only one on the card then.
export function GaugeList({ precip, window: w, clock, units, liveCode, lead }) {
  const gauges = [
    precip?.rain && { id: 'rain', name: 'Rain', Icon: CloudRain, fmt: (x) => formatPrecip(x, units), ...precip.rain },
    precip?.snow && { id: 'snow', name: 'Snow', Icon: Snowflake, fmt: (x) => snowText(x, units), ...precip.snow },
  ].filter(Boolean)
  if (!gauges.length) return null
  return (
    <div className={`sc-accum-gauges${lead ? ' sc-accum-gauges--lead' : ''}`}>
      {gauges.map((g) => (
        <PrecipGauge key={g.id} gauge={g} window={w} clock={clock} liveCode={liveCode} lead={lead} icon={lead || gauges.length > 1} />
      ))}
    </div>
  )
}

// What has fallen is counted from the forecast's hours, not measured. With nothing counted yet,
// only the total is shown: rain can be falling hard ahead of the hour it was forecast for.
function PrecipGauge({ gauge: g, window: w, clock, liveCode, lead, icon }) {
  const total = `${w.openEnded ? 'at least ' : ''}${g.fmt(g.total)}`
  const fallingNow = fallsNow(g.id, liveCode)
  const counted = g.fmt(g.fallen) !== g.fmt(0)
  const done = clock >= w.end || g.frac >= 1
  const note = counted
    ? (!done ? `about ${g.fmt(Math.max(0, g.total - g.fallen))} to go`
      : fallingNow || w.openEnded ? 'Still coming down' : 'All of it is down')
    : clock < w.start ? (fallingNow ? 'Started earlier than forecast' : null)
    : fallingNow ? 'Just started' : 'None yet'
  const { Icon } = g

  const words = (
    <div className="precip-line">
      <span className="precip-line-main">
        {icon && <Icon size={19} aria-hidden="true" />}
        {counted ? <><strong>{g.fmt(g.fallen)}</strong> of {total} so far</> : <><strong>{total}</strong> expected</>}
      </span>
      {lead && note && <span className="precip-line-side">{note}</span>}
    </div>
  )
  if (!counted || !lead) return <div className={`sc-gauge sc-gauge--${g.id}`}>{words}</div>

  return (
    <div
      className={`sc-gauge sc-gauge--${g.id}`}
      role="meter"
      aria-label={`${g.name} so far`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(g.frac * 100)}
      aria-valuetext={`${g.fmt(g.fallen)} of ${total}. ${note}.`}
    >
      {words}
      <div className="sc-gauge-bar" aria-hidden="true">
        <span className="sc-gauge-fill" style={{ width: `${Math.min(1, g.frac) * 100}%` }} />
      </div>
    </div>
  )
}
