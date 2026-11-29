import { useEffect, useState } from 'react'
import { GaugeList } from './PrecipGauges'
import { precipSpell, stormPrecip } from '../utils/stormCenter'
import { localNow, naiveMinutes } from './web/webData'

// Re-renders every minute, so the gauges move on without waiting for a refresh.
function useMinuteClock() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60000)
    return () => clearInterval(id)
  }, [])
  return now
}

// "3 PM", or "Sat 3 PM" off today, in the place's own time.
function hourAt(ms, timezone) {
  const d = new Date(ms)
  const tz = timezone ? { timeZone: timezone } : {}
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', ...tz }).replace(':00 ', ' ')
  const day = (x) => x.toLocaleDateString('en-CA', tz)
  return day(d) === day(new Date()) ? time : `${d.toLocaleDateString('en-US', { weekday: 'short', ...tz })} ${time}`
}

export function PrecipTotals({ hourly, timezone, units, liveCode }) {
  const clock = useMinuteClock()
  const nowIso = localNow(timezone)
  const toMs = (iso) => clock + (naiveMinutes(iso) - naiveMinutes(nowIso)) * 60000
  const spell = precipSpell({ hourly, toMs, now: clock })
  const precip = spell ? stormPrecip({ hourly, toMs, start: spell.start, end: spell.end, now: clock }) : null
  if (!precip || (!precip.rain && !precip.snow)) return null

  const title = precip.rain && precip.snow ? 'RAIN & SNOW' : precip.snow ? 'SNOWFALL' : 'RAINFALL'
  const until = spell.openEnded ? 'until later' : `until about ${hourAt(spell.end, timezone)}`
  const when = clock < spell.start
    ? `Starts ${hourAt(spell.start, timezone)}, ${until}`
    : `Since ${hourAt(spell.start, timezone)}, ${until}`

  return (
    <div className="card precip-totals">
      <div className="precip-totals-head">
        <span className="section-label">{title}</span>
        <span className="precip-totals-when">{when}</span>
      </div>
      <GaugeList precip={precip} window={spell} clock={clock} units={units} liveCode={liveCode} />
      <p className="precip-totals-note">Estimated from the forecast&apos;s hourly amounts, not a rain gauge.</p>
    </div>
  )
}
