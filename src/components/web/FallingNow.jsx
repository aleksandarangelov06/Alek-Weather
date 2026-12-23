import { CloudRain, Snowflake } from 'lucide-react'
import { usePrecipSpell } from '../../hooks/usePrecipSpell'
import { liveRainRate } from '../../utils/rainRate'
import { timeLeft } from '../../utils/spellText'
import { formatPrecip, snowText } from '../../utils/units'
import { getWeatherInfo, SNOW_CODES } from '../../utils/weatherCodes'

// One kind of fall: how much of it is down, out of how much. Nothing is counted yet when it
// started ahead of its forecast hour, so there's only the total to give. `named`: both fall.
function Amount({ name, named, part, fmt, openEnded, left }) {
  const counted = fmt(part.fallen) !== fmt(0)
  const total = `${openEnded ? 'at least ' : ''}${fmt(part.total)}`
  const share = Math.min(1, Math.max(0, part.frac)) * 100
  return (
    <div className="fh-fall-amount">
      {counted && (
        <div
          className="fh-fall-bar" role="meter" aria-label={`${name} so far`}
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share)} aria-valuetext={`${fmt(part.fallen)} of ${total}`}
        >
          <span style={{ width: `${share}%` }} />
        </div>
      )}
      <div className="fh-fall-line">
        <span>{named && `${name} `}{counted ? <><strong>{fmt(part.fallen)}</strong> of {total}</> : <><strong>{total}</strong> expected</>}</span>
        {left && <span>{left}</span>}
      </div>
    </div>
  )
}

/** Beside the hour ahead, while rain or snow falls: how hard, how much is down and how long is left. */
export function FallingNow({ weather, units, liveCode, radarClear }) {
  const { hourly, timezone, current, minutely_15: minutely } = weather
  const found = usePrecipSpell(hourly, timezone)
  if (!found) return null
  const { spell, precip, clock } = found
  const { openEnded } = spell
  const rate = liveRainRate({ current, minutely, radarClear, liveCode })
  const Icon = SNOW_CODES.has(liveCode) ? Snowflake : CloudRain
  const both = !!precip.rain && !!precip.snow
  const left = openEnded ? 'No end in sight' : timeLeft(spell.end - clock)

  return (
    <div className="fh-fall">
      <div>
        <h2 className="section-label">Right now</h2>
        <p className="fh-fall-now">
          <Icon size={24} aria-hidden="true" />
          {rate ? `${rate.cls.label} Rain` : getWeatherInfo(liveCode, !current.is_day).label}
        </p>
      </div>
      <div className="fh-fall-amounts">
        {precip.rain && <Amount name="Rain" named={both} part={precip.rain} fmt={(x) => formatPrecip(x, units)} openEnded={openEnded} left={left} />}
        {precip.snow && <Amount name="Snow" named={both} part={precip.snow} fmt={(x) => snowText(x, units)} openEnded={openEnded} left={both ? null : left} />}
      </div>
    </div>
  )
}
