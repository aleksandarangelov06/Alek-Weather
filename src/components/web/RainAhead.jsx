import { CloudRain, Snowflake } from 'lucide-react'
import { hourWet } from '../../utils/briefing'
import { RAIN_GAUGE_MIN, SNOW_GAUGE_MIN } from '../../utils/stormCenter'
import { formatPrecip, snowText } from '../../utils/units'
import { useMeasure } from './chartUtils'
import { buildHours } from './hoursData'
import { currentHourIndex, hourLabel, weekdayLabel } from './webData'

const HOURS = 24
const MAX_HOURS = 48
const GAP = 6        // dry hours that end a storm running past the first day
const BASE = 132
const TALLEST = 128
const H = 154
const LABEL_GAP = 42 // the least room between two labels
const TRACE = 0.005  // inches in an hour

const isSnow = (h) => h.snow > 0

// The next day's hours, and on to the end of whatever is still falling then. Null when no
// rain or snow is likely in the first day.
function hoursAhead(weather, radarClear) {
  const start = currentHourIndex(weather.hourly, weather.timezone)
  const all = buildHours(weather, radarClear)
    .map((h) => ({ ...h, likely: !!hourWet(weather.hourly, start + h.k)?.sure }))
  if (!all.slice(0, HOURS).some((h) => h.likely)) return null
  let end = Math.min(HOURS, all.length)
  let last = all.slice(0, end).findLast((h) => h.likely).k
  for (let k = last + 1; k < Math.min(MAX_HOURS, all.length) && k - last <= GAP; k++) if (all[k].likely) last = k
  end = Math.max(end, Math.min(all.length, last + 2))
  return all.slice(0, end)
}

/** The rain and snow on its way, beside the day in words: how much, when it starts and when it's heaviest. */
export function RainAhead({ weather, units, radarClear }) {
  const hours = hoursAhead(weather, radarClear)
  if (!hours) return null
  const likely = hours.filter((h) => h.likely)
  const peak = likely.reduce((a, h) => (h.amount > a.amount ? h : a))
  if (peak.amount < TRACE) return null

  const { timezone } = weather
  const day = (h) => h.time.slice(0, 10)
  const at = (h) => (h.k === 0 ? 'now'
    : `around ${day(h) === day(hours[0]) ? '' : `${weekdayLabel(day(h), timezone)} `}${hourLabel(h.time)}`)
  const noun = isSnow(peak) ? 'Snow' : 'Rain'
  const rain = hours.reduce((s, h) => s + (isSnow(h) ? 0 : h.amount), 0)
  const snow = hours.reduce((s, h) => s + h.snow, 0)

  return (
    <figure className="fh-rain">
      <figcaption className="fh-rain-head">
        <span className="fh-rain-title">{noun} heaviest {at(peak)}</span>
        {/* The totals, whose icons are the bars' key. */}
        <span className="fh-rain-totals">
          {rain >= RAIN_GAUGE_MIN && (
            <span className="fh-rain-total"><CloudRain size={17} role="img" aria-label="Rain" />{formatPrecip(rain, units)}</span>
          )}
          {snow >= SNOW_GAUGE_MIN && (
            <span className="fh-rain-total is-snow"><Snowflake size={17} role="img" aria-label="Snow" />{snowText(snow, units)}</span>
          )}
        </span>
      </figcaption>
      <RainBars hours={hours} first={likely[0]} peak={peak} timezone={timezone} />
    </figure>
  )
}

function RainBars({ hours, first, peak, timezone }) {
  const [ref, width] = useMeasure()
  const step = width / hours.length
  const x = (h) => (h.k + 0.5) * step
  const barW = Math.min(22, step * 0.72)

  // The start and the heaviest hour first, then now and each new day where there's room.
  const labels = []
  const add = (h, text, gap = LABEL_GAP) => {
    const lx = Math.min(width - 20, Math.max(18, x(h)))
    if (labels.every((l) => Math.abs(l.x - lx) >= gap)) labels.push({ time: h.time, x: lx, text })
  }
  add(first, first.k === 0 ? 'Now' : hourLabel(first.time))
  add(peak, hourLabel(peak.time))
  add(hours[0], 'Now')
  const turn = hours.find((h) => h.likely && h.amount >= TRACE && isSnow(h) !== isSnow(first)) // rain to snow, or back
  if (turn) add(turn, hourLabel(turn.time))
  hours.forEach((h) => { if (h.k > 0 && h.time.slice(11, 13) === '00') add(h, weekdayLabel(h.time.slice(0, 10), timezone)) })
  // Then the clock, every few hours.
  const every = [3, 6, 12].find((n) => n * step >= LABEL_GAP + 6) ?? 12
  hours.forEach((h) => { if (+h.time.slice(11, 13) % every === 0) add(h, hourLabel(h.time), Math.max(LABEL_GAP, every * step * 0.95)) })

  return (
    <div ref={ref} className="fh-rain-plot">
      {width > 0 && (
        <svg width={width} height={H} aria-hidden="true">
          <line className="fh-rain-base" x1="0" x2={width} y1={BASE + 0.5} y2={BASE + 0.5} />
          {hours.map((h) => {
            if (h.amount < TRACE) return null
            const tall = Math.max(3, (Math.min(h.amount, peak.amount) / peak.amount) * TALLEST)
            return (
              <rect
                key={h.time}
                className={`fh-rain-bar${isSnow(h) ? ' is-snow' : ''}${h === peak ? ' is-peak' : ''}${h.likely ? '' : ' is-slight'}`}
                x={x(h) - barW / 2} y={BASE - tall} width={barW} height={tall} rx={Math.min(3, barW / 2)}
              />
            )
          })}
          {labels.map((l) => (
            <text key={l.time} className="fh-rain-hour" x={l.x} y={BASE + 17} textAnchor="middle">{l.text}</text>
          ))}
        </svg>
      )}
    </div>
  )
}
