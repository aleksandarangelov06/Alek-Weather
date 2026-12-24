import { Clock } from 'lucide-react'
import { GaugeList } from './PrecipGauges'
import { usePrecipSpell } from '../hooks/usePrecipSpell'
import { RainIntensity } from './RainIntensity'
import { liveRainRate } from '../utils/rainRate'
import { hourAt, timeLeft } from '../utils/spellText'
import { fallsNow, precipTier } from '../utils/weatherCodes'

export function PrecipTotals({ hourly, timezone, units, liveCode, current, minutely, radarClear }) {
  const found = usePrecipSpell(hourly, timezone)
  if (!found) return null
  const { spell, precip, clock } = found
  // Only while rain is coming down here now (snow has no rain rate).
  const rate = precip.rain ? liveRainRate({ current, minutely, radarClear, liveCode }) : null

  const title = precip.rain && precip.snow ? 'Rain and snow' : precip.snow ? 'Snowfall' : 'Rainfall'
  const falls = precip.rain && precip.snow ? 'rain or snow' : precip.snow ? 'snow' : 'rain'
  const until = spell.openEnded ? 'ends later' : `ends at about ${hourAt(spell.end, timezone)}`
  // Falling already, ahead of the hour the forecast has it starting: only the end is left to say.
  const early = clock < spell.start &&
    ((precip.rain && fallsNow('rain', liveCode)) || (precip.snow && fallsNow('snow', liveCode)))
  // Dry within the spell: the current weather says so, and so should this. The amounts are only
  // forecast, so the words can't say whether it stopped or never started.
  const lull = clock >= spell.start && liveCode != null && precipTier(liveCode) === 0 && [precip.rain, precip.snow].some((g) => g?.frac < 1)
  // One total has room beside it for the end, so the heading only needs the start.
  const endBelow = !spell.openEnded && !(precip.rain && precip.snow)
  const when = early ? until.replace('ends', 'Ends')
    : clock < spell.start ? `Starts ${hourAt(spell.start, timezone)}${endBelow ? '' : `, ${until}`}`
    : lull ? (spell.next > clock ? `Next ${falls} around ${hourAt(spell.next, timezone)}` : `No ${falls} right now`)
    : `Since ${hourAt(spell.start, timezone)}, ${until}`

  return (
    <div className="card precip-totals">
      <div className="precip-totals-head">
        <span className="section-label">{title}</span>
        {rate ? (
          <span className="precip-totals-left">
            <Clock size={15} aria-hidden="true" />
            {spell.openEnded ? 'No end in sight' : timeLeft(spell.end - clock)}
          </span>
        ) : <span className="precip-totals-when">{when}</span>}
      </div>
      <div className="precip-totals-row">
        <RainIntensity rate={rate} units={units} />
        <GaugeList precip={precip} window={spell} clock={clock} units={units} liveCode={liveCode} lead={!rate}
          lull={lull} ends={spell.openEnded ? null : `ends ${hourAt(spell.end, timezone)}`} />
      </div>
    </div>
  )
}
