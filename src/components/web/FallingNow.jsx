import { usePrecipSpell } from '../../hooks/usePrecipSpell'
import { timeLeft } from '../../utils/spellText'
import { formatPrecip, snowText } from '../../utils/units'

// One kind of fall: how much of it is down, out of how much. Nothing is counted yet when it
// started ahead of its forecast hour, so there's only the total to give.
function Amount({ name, part, fmt, openEnded, left }) {
  const counted = fmt(part.fallen) !== fmt(0)
  const total = `${openEnded ? 'at least ' : ''}${fmt(part.total)}`
  const done = fmt(part.fallen) === fmt(part.total) && !openEnded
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
        <span>{name} {counted ? <><strong>{fmt(part.fallen)}</strong>{done ? '' : ` of ${total}`} so far</> : <><strong>{total}</strong> expected</>}</span>
        {left && <span>{left}</span>}
      </div>
    </div>
  )
}

/** Under the hour ahead, while rain or snow falls: how much is down and how long is left.
    `endSaid`: the sentence above already says when it ends. */
export function FallingNow({ weather, units, endSaid = false }) {
  const { hourly, timezone } = weather
  const found = usePrecipSpell(hourly, timezone)
  if (!found) return null
  const { spell, precip, clock } = found
  const { openEnded } = spell
  const left = endSaid ? null : openEnded ? 'No end in sight' : timeLeft(spell.end - clock)

  const rainFmt = (x) => formatPrecip(x, units)
  const snowFmt = (x) => snowText(x, units)
  // Said once, beside the kind still to come: rain that has all fallen leaves it to the snow.
  const rainDone = precip.rain && rainFmt(precip.rain.fallen) === rainFmt(precip.rain.total)
  const onSnow = !!precip.snow && (!precip.rain || rainDone)

  return (
    <div className="fh-fall">
      {precip.rain && <Amount name="Rain" part={precip.rain} fmt={rainFmt} openEnded={openEnded} left={onSnow ? null : left} />}
      {precip.snow && <Amount name="Snow" part={precip.snow} fmt={snowFmt} openEnded={openEnded} left={onSnow ? left : null} />}
    </div>
  )
}
