import { Clock } from 'lucide-react'
import { GaugeList } from './PrecipGauges'
import { usePrecipSpell } from '../hooks/usePrecipSpell'
import { RainIntensity } from './RainIntensity'
import { liveRainRate } from '../utils/rainRate'
import { timeLeft } from '../utils/spellText'
import { fallsNow } from '../utils/weatherCodes'

const DAY_MS = 24 * 3600 * 1000

// "3 PM", or "Sat 3 PM" off today, in the place's own time. Tonight's midnight goes by name:
// it's already tomorrow by the clock, and "Wed 12 AM" reads like a day away.
function hourAt(ms, timezone) {
  const d = new Date(ms)
  const tz = timezone ? { timeZone: timezone } : {}
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', ...tz }).replace(':00 ', ' ')
  if (time === '12 AM' && ms > Date.now() && ms - Date.now() <= DAY_MS) return 'midnight'
  const day = (x) => x.toLocaleDateString('en-CA', tz)
  return day(d) === day(new Date()) ? time : `${d.toLocaleDateString('en-US', { weekday: 'short', ...tz })} ${time}`
}

export function PrecipTotals({ hourly, timezone, units, liveCode, current, minutely, radarClear }) {
  const found = usePrecipSpell(hourly, timezone)
  if (!found) return null
  const { spell, precip, clock } = found
  // Only while rain is coming down here now (snow has no rain rate).
  const rate = precip.rain ? liveRainRate({ current, minutely, radarClear, liveCode }) : null

  const title = precip.rain && precip.snow ? 'Rain and snow' : precip.snow ? 'Snowfall' : 'Rainfall'
  const until = spell.openEnded ? 'ends later' : `ends at about ${hourAt(spell.end, timezone)}`
  // Falling already, ahead of the hour the forecast has it starting: only the end is left to say.
  const early = clock < spell.start &&
    ((precip.rain && fallsNow('rain', liveCode)) || (precip.snow && fallsNow('snow', liveCode)))
  const when = early ? until.replace('ends', 'Ends')
    : clock < spell.start ? `Starts ${hourAt(spell.start, timezone)}, ${until}`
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
        <GaugeList precip={precip} window={spell} clock={clock} units={units} liveCode={liveCode} lead={!rate} />
      </div>
    </div>
  )
}
