import { usePrecipSpell } from '../../hooks/usePrecipSpell'
import { timeLeft } from '../../utils/spellText'
import { formatPrecip, snowText } from '../../utils/units'

// One kind of fall: how much of it is down, out of how much. Nothing is counted yet when it
// started ahead of its forecast hour, so there's only the total to give.
function Amount({ name, part, fmt, openEnded, left }) {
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
        <span>{name} {counted ? <><strong>{fmt(part.fallen)}</strong> of {total} so far</> : <><strong>{total}</strong> expected</>}</span>
        {left && <span>{left}</span>}
      </div>
    </div>
  )
}

/** Under the hour ahead, while rain or snow falls: how much is down and how long is left. */
export function FallingNow({ weather, units }) {
  const { hourly, timezone } = weather
  const found = usePrecipSpell(hourly, timezone)
  if (!found) return null
  const { spell, precip, clock } = found
  const { openEnded } = spell
  const both = !!precip.rain && !!precip.snow
  const left = openEnded ? 'No end in sight' : timeLeft(spell.end - clock)

  return (
    <div className="fh-fall">
      {precip.rain && <Amount name="Rain" part={precip.rain} fmt={(x) => formatPrecip(x, units)} openEnded={openEnded} left={left} />}
      {precip.snow && <Amount name="Snow" part={precip.snow} fmt={(x) => snowText(x, units)} openEnded={openEnded} left={both ? null : left} />}
    </div>
  )
}
