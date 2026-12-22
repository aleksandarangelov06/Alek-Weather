import { memo, useState } from 'react'
import { formatPrecip } from '../utils/units'
import { hourMetrics } from '../utils/hourTimeline'
import { HourMetricChips, HourTimeline } from './HourTimeline'

const HOURS = 24
const STEP = 2
const METRIC_KEY = 'alek-weather-hourly-metric'

export const HourlyForecast = memo(function HourlyForecast({ hourly, daily, timezone, unit, units, colorCoding = true, glow = true, frost = true, current, minutely, radarClear = null }) {
  const [picked, setPicked] = useState(() => {
    try { return localStorage.getItem(METRIC_KEY) ?? 'temp' } catch { return 'temp' }
  })
  const pick = (id) => {
    setPicked(id)
    try { localStorage.setItem(METRIC_KEY, id) } catch { /* kept for this visit only */ }
  }
  const now = new Date()
  const currentHourStr = now.toLocaleString('en-CA', {
    hour: '2-digit', hour12: false, timeZone: timezone,
  })
  const todayStr = now.toLocaleDateString('en-CA', { timeZone: timezone })
  const startIdx = hourly.time.findIndex((t) => t.startsWith(`${todayStr}T${currentHourStr}`))
  const start = startIdx === -1 ? 0 : startIdx

  const available = hourMetrics(hourly, start, Math.min(HOURS, hourly.time.length - start), STEP)
  const metric = available.find(m => m.id === picked) ?? available[0]

  // Under the chips: today's precipitation total. (The next sunrise or sunset is on the
  // Sunrise row in Details, so it isn't repeated here.)
  const di = daily?.time?.indexOf(todayStr) ?? -1
  const precipToday = di >= 0 ? daily.precipitation_sum?.[di] : null
  const snowToday = di >= 0 ? daily.snowfall_sum?.[di] : null
  const precipLine = precipToday >= 0.01
    ? `${snowToday > 0 ? 'Precipitation' : 'Rain'} today: ${formatPrecip(precipToday, units)}`
    : null

  return (
    <div className="card">
      <div className="section-label">HOURLY FORECAST</div>
      <HourTimeline
        hourly={hourly} start={start} count={HOURS} step={STEP} live metric={metric}
        unit={unit} units={units} colorCoding={colorCoding} glow={glow} frost={frost}
        current={current} minutely={minutely} radarClear={radarClear}
      />
      {available.length > 1 && (
        <HourMetricChips metrics={available} metric={metric} onPick={pick} unit={unit} units={units} />
      )}
      {precipLine && (
        <div className="hourly-tl-summary">
          <p>{precipLine}</p>
        </div>
      )}
    </div>
  )
})
