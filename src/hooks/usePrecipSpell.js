import { useEffect, useState } from 'react'
import { precipSpell, stormPrecip } from '../utils/stormCenter'
import { localNow, naiveMinutes } from '../components/web/webData'

// Re-renders every minute, so the gauges move on without waiting for a refresh.
function useMinuteClock() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60000)
    return () => clearInterval(id)
  }, [])
  return now
}

// The current or next wet spell and how much of it has fallen, ticking each
// minute. Null when there is nothing to measure.
export function usePrecipSpell(hourly, timezone) {
  const clock = useMinuteClock()
  const nowIso = localNow(timezone)
  const toMs = (iso) => clock + (naiveMinutes(iso) - naiveMinutes(nowIso)) * 60000
  const spell = precipSpell({ hourly, toMs, now: clock })
  const precip = spell ? stormPrecip({ hourly, toMs, start: spell.start, end: spell.end, now: clock }) : null
  if (!precip || (!precip.rain && !precip.snow)) return null
  return { spell, precip, clock }
}
