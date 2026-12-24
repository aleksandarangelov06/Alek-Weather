import { CloudRain, Snowflake } from 'lucide-react'
import { hourWet } from '../../utils/briefing'
import { RAIN_GAUGE_MIN, SNOW_GAUGE_MIN } from '../../utils/stormCenter'
import { liveRainRate } from '../../utils/rainRate'
import { formatPrecip, snowText } from '../../utils/units'
import { toTemp } from '../../utils/weatherCodes'
import { useMeasure } from './chartUtils'
import { buildHours } from './hoursData'
import { currentHourIndex, hourLabel, localNow, weekdayLabel } from './webData'

const HOURS = 24
const MAX_HOURS = 48
const GAP = 6        // dry hours that end a storm running past the first day
const BASE = 150
const TALLEST = 126 // leaves room over the tallest bar for its amount
const H = 192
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

// When rain turns to snow (or back) and stays that way; null when it never does, or keeps switching.
function turnOf(likely) {
  const wet = likely.filter((h) => h.amount >= TRACE)
  const at = wet.findIndex((h) => isSnow(h) !== isSnow(wet[0]))
  return at > 0 && wet.slice(at).every((h) => isSnow(h) === isSnow(wet[at])) ? wet[at] : null
}

/** The rain and snow on its way, beside the day in words: how much, when it starts and when it's heaviest. */
export function RainAhead({ weather, unit, units, radarClear }) {
  const ahead = hoursAhead(weather, radarClear)
  if (!ahead) return null
  // The bar for now stands as high as it's raining now, as the reading beside it says, not as
  // high as the forecast had this hour.
  const rate = liveRainRate({ current: weather.current, minutely: weather.minutely_15, radarClear, liveCode: ahead[0].code })
  const hours = rate && !isSnow(ahead[0]) ? [{ ...ahead[0], amount: rate.inHr }, ...ahead.slice(1)] : ahead
  const likely = hours.filter((h) => h.likely)
  const peak = likely.reduce((a, h) => (h.amount > a.amount ? h : a))
  if (peak.amount < TRACE) return null

  const { timezone } = weather
  const day = (h) => h.time.slice(0, 10)
  const at = (h) => (h.k === 0 ? 'now'
    : `around ${day(h) === day(hours[0]) ? '' : `${weekdayLabel(day(h), timezone)} `}${hourLabel(h.time)}`)
  const noun = isSnow(peak) ? 'Snow' : 'Rain'
  const turn = turnOf(likely)
  const turns = turn && turn.k > peak.k ? `, turning to ${isSnow(turn) ? 'snow' : 'rain'} ${at(turn)}` : ''
  // Still to come: of the hour under way, only the part that's left.
  const left = (h) => (h.k === 0 ? 1 - +localNow(timezone).slice(14, 16) / 60 : 1)
  const rain = ahead.reduce((s, h) => s + (isSnow(h) ? 0 : h.amount * left(h)), 0)
  const snow = ahead.reduce((s, h) => s + h.snow * left(h), 0)
  const showRain = rain >= RAIN_GAUGE_MIN
  const showSnow = snow >= SNOW_GAUGE_MIN

  return (
    <figure className="fh-rain">
      <figcaption className="fh-rain-head">
        <span className="fh-rain-title">{noun} heaviest {at(peak)}{turns}</span>
        {/* The totals, which are the bars' key too. */}
        <span className="fh-rain-totals">
          {showRain && (
            <span className="fh-rain-total"><CloudRain size={17} aria-hidden="true" />Rain {formatPrecip(rain, units)}</span>
          )}
          {showSnow && (
            <span className="fh-rain-total is-snow"><Snowflake size={17} aria-hidden="true" />Snow {snowText(snow, units)}</span>
          )}
          {(showRain || showSnow) && <span className="fh-rain-rest">to come</span>}
        </span>
      </figcaption>
      <RainBars hours={hours} peak={peak} timezone={timezone} unit={unit} units={units} />
    </figure>
  )
}

function RainBars({ hours, peak, timezone, unit, units }) {
  const [ref, width] = useMeasure()
  const step = width / hours.length
  const x = (h) => (h.k + 0.5) * step
  const barW = Math.min(22, step * 0.72)

  // Now, then the clock at even steps. Midnight goes by the name of the day it starts.
  const every = [3, 6, 12].find((n) => n * step >= LABEL_GAP) ?? 12
  const edge = (px) => Math.min(width - 20, Math.max(20, px))
  const labels = hours
    .filter((h) => h.k === 0 || (+h.time.slice(11, 13) % every === 0 && x(h) - edge(x(hours[0])) >= LABEL_GAP))
    .map((h) => ({
      h, x: edge(x(h)),
      text: h.k === 0 ? 'Now' : h.time.slice(11, 13) === '00' ? weekdayLabel(h.time.slice(0, 10), timezone) : hourLabel(h.time),
    }))
  const midnights = hours.filter((h) => h.k > 0 && h.time.slice(11, 13) === '00')

  return (
    <div ref={ref} className="fh-rain-plot">
      {width > 0 && (
        <svg width={width} height={H} aria-hidden="true">
          <line className="fh-rain-base" x1="0" x2={width} y1={BASE + 0.5} y2={BASE + 0.5} />
          {midnights.map((h) => (
            <line key={h.time} className="fh-rain-midnight" x1={h.k * step} x2={h.k * step} y1="0" y2={BASE} />
          ))}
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
          <text className="fh-rain-most" x={Math.min(width - 26, Math.max(26, x(peak)))} y={BASE - TALLEST - 8} textAnchor="middle">
            {isSnow(peak) ? snowText(peak.snow, units) : formatPrecip(peak.amount, units)}
          </text>
          {labels.map((l) => (
            <g key={l.h.time} textAnchor="middle">
              <text className="fh-rain-hour" x={l.x} y={BASE + 17}>{l.text}</text>
              <text className="fh-rain-temp" x={l.x} y={BASE + 36}>{toTemp(l.h.temp, unit)}°</text>
            </g>
          ))}
        </svg>
      )}
    </div>
  )
}
