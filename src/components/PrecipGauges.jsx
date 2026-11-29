import { CloudRain, Snowflake } from 'lucide-react'
import { precipTier, SNOW_CODES } from '../utils/weatherCodes'
import { formatPrecip, snowText } from '../utils/units'
import './PrecipGauges.css'

export function GaugeList({ precip, window: w, clock, units, liveCode }) {
  const gauges = [
    precip?.rain && { id: 'rain', name: 'Rain', Icon: CloudRain, fmt: (x) => formatPrecip(x, units), ...precip.rain },
    precip?.snow && { id: 'snow', name: 'Snow', Icon: Snowflake, fmt: (x) => snowText(x, units), ...precip.snow },
  ].filter(Boolean)
  if (!gauges.length) return null
  return (
    <div className="sc-accum-gauges">
      {gauges.map((g) => <PrecipGauge key={g.id} gauge={g} window={w} clock={clock} liveCode={liveCode} />)}
    </div>
  )
}

function PrecipGauge({ gauge: g, window: w, clock, liveCode }) {
  const pct = Math.round(g.frac * 100)
  const left = Math.max(0, g.total - g.fallen)
  const total = `${w.openEnded ? 'at least ' : ''}${g.fmt(g.total)}`
  const snowNow = SNOW_CODES.has(liveCode)
  const fallingNow = g.id === 'snow' ? snowNow : precipTier(liveCode) > 0 && !snowNow
  const nothingShown = g.fmt(g.fallen) === g.fmt(0)
  const amount = nothingShown && fallingNow ? `Under ${g.fmt(g.id === 'snow' ? 0.1 : 0.01)}` : g.fmt(g.fallen)
  const verb = g.id === 'snow' ? 'Snowing' : 'Raining'
  const status = fallingNow && nothingShown ? `${verb} now, too light to measure yet`
    : clock < w.start ? 'Expected once it starts'
    : clock >= w.end || pct >= 100 ? (w.openEnded ? 'Still coming down' : 'All of it is down')
    : nothingShown ? 'None yet'
    : `${pct}% down, about ${g.fmt(left)} to go`
  const { Icon } = g

  return (
    <div
      className={`sc-gauge sc-gauge--${g.id}`}
      role="meter"
      aria-label={`${g.name} so far`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-valuetext={`${amount} of ${total}. ${status}.`}
    >
      <div className="sc-gauge-tube" aria-hidden="true">
        {/* Flakes or drops falling into the tube while it is coming down now. */}
        {fallingNow && (
          <span className="sc-gauge-falling">
            <i /><i /><i /><i />
          </span>
        )}
        {/* Not drawn at all when empty: the rain's ripple would sit on the bottom. */}
        {g.frac > 0 && <span className="sc-gauge-fill" style={{ height: `${g.frac * 100}%` }} />}
        <span className="sc-gauge-ticks" />
      </div>
      <div className="sc-gauge-text">
        <span className="sc-gauge-kind"><Icon size={15} aria-hidden="true" />{g.name} so far</span>
        <span className="sc-gauge-amount">
          <strong>{amount}</strong>
          <span className="sc-gauge-of"> of {total}</span>
        </span>
        <span className="sc-gauge-status">{status}</span>
      </div>
    </div>
  )
}
