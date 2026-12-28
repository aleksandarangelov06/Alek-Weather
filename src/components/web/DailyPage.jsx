import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowDown, ArrowUp, Car, ChevronDown, ChevronLeft, ChevronRight, Droplets, Equal, Footprints, Sunrise, Sunset, Sun,
  TreePine, Umbrella, Wind,
} from 'lucide-react'
import { isChristmas } from '../../utils/christmas'
import { detailColor } from '../../utils/colorCoding'
import { dayWindow, direction, rateActivities, scoreColor, scoreLabel } from '../../utils/todayOutlook'
import { WeatherIcon } from '../WeatherIcon'
import {
  formatHour, formatTime, getUVLabel, dayRain, getDayInfo, withWind, getWeatherInfo, nowcastHourlyCode,
  tempInk, tempStyle, toTemp,
  FIRM_DAYS,
} from '../../utils/weatherCodes'
import { niceBounds, smoothPath, useMeasure } from './chartUtils'
import { formatPrecip, formatWind } from '../../utils/units'
import { averageAt, daylightLength, hourIndexesForDate, shortDate, weekdayLabel } from './webData'
import { useMediaQuery } from './useMediaQuery'
import { useSpareHeight } from './useSpareHeight'

export const BOARD_MQ = '(min-width: 1100px)'

const CHART_H = 190
const PAD_TOP = 30
const PAD_BOTTOM = 42

const BOARD_PLOT_LEAST = 124
const BOARD_PAD_TOP = 26
const BOARD_PAD_BOTTOM = 26

const chanceClass = (base, chance) =>
  `${base}${chance >= 30 ? ` ${base}--high` : chance > 0 ? '' : ` ${base}--zero`}`

function longDate(dateStr) {
  return new Date(`${dateStr}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
}

// The same three ratings as the phone's day view, in its order and with its icons.
const ACTIVITIES = [
  { id: 'outside',  label: 'Outdoors', Icon: TreePine },
  { id: 'driving',  label: 'Driving',  Icon: Car },
  { id: 'exercise', label: 'Exercise', Icon: Footprints },
]

const COMPARE_ICON = { warmer: ArrowUp, colder: ArrowDown, same: Equal }

// Today's date and hour on the place's own clock, as the hourly times write them.
function placeClock(timezone) {
  const now = new Date()
  return {
    today: now.toLocaleDateString('en-CA', { timeZone: timezone }),
    // en-CA gives "24" for midnight on some engines; the hourly times use "00".
    hour: now.toLocaleString('en-CA', { hour: '2-digit', hour12: false, timeZone: timezone }).replace(/^24$/, '00'),
  }
}

// The day's high against the day before (yesterday, for today) and the day after.
function dayCompares(weather, i, unit, today) {
  const { daily, yesterday } = weather
  const highs = daily.temperature_2m_max
  if (highs?.[i] == null) return []
  const tomorrow = daily.time.find((d) => d > today)
  const nameOf = (date) => (date === today ? 'today'
    : date < today ? 'yesterday'
    : date === tomorrow ? 'tomorrow'
    : new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' }))
  const near = [
    i > 0 ? { date: daily.time[i - 1], max: highs[i - 1] }
      : yesterday?.max != null ? { date: yesterday.date, max: yesterday.max } : null,
    i + 1 < daily.time.length ? { date: daily.time[i + 1], max: highs[i + 1] } : null,
  ]
  return near.filter((n) => n && n.max != null).map((n) => {
    const diffF = highs[i] - n.max
    const d = Math.round(Math.abs(unit === 'C' ? (diffF * 5) / 9 : diffF))
    const dir = d === 0 ? 'same' : direction(diffF)
    const name = nameOf(n.date)
    return { key: n.date, dir, text: dir === 'same' ? `About the same as ${name}` : `${d}° ${dir} than ${name}` }
  })
}

function DayCompare({ weather, i, unit }) {
  const { today } = placeClock(weather.timezone)
  const rows = dayCompares(weather, i, unit, today)
  if (!rows.length) return null
  return (
    <ul className="web-compare" aria-label="High compared with nearby days">
      {rows.map(({ key, dir, text }) => {
        const Icon = COMPARE_ICON[dir]
        return (
          <li key={key} className={`web-compare-row web-compare--${dir}`}>
            <Icon size={13} aria-hidden="true" />
            {text}
          </li>
        )
      })}
    </ul>
  )
}

// How good the day is for being outside, driving and exercise, out of 10.
function DayConditions({ weather, i, airQuality }) {
  const { daily, hourly, timezone } = weather
  const { today, hour } = placeClock(timezone)
  const win = dayWindow(hourly, daily.time[i], today, hour)
  const ratings = win ? rateActivities(hourly, win, airQuality?.hourly) : null
  if (!ratings) return null
  return (
    <section className="web-cond" aria-label="Conditions">
      <div className="web-cond-head">
        <span className="web-cond-title">
          Conditions
          {win.label !== 'Daytime' && <span className="web-cond-when"> · {win.label}</span>}
        </span>
        <span className="web-cond-overall">
          <span className="web-cond-dot" style={{ background: scoreColor(ratings.overall) }} aria-hidden="true" />
          {scoreLabel(ratings.overall)}
          <span className="web-cond-overall-score">{ratings.overall}/10</span>
        </span>
      </div>
      <div className="web-cond-grid">
        {ACTIVITIES.map(({ id, label, Icon }) => {
          const r = ratings[id]
          return (
            <div
              key={id}
              className="web-cond-cell"
              role="meter" aria-valuemin={1} aria-valuemax={10} aria-valuenow={r.score}
              aria-label={`${label}: ${r.score} out of 10, ${r.reason}`}
            >
              <div className="web-cond-top">
                <Icon size={14} className="web-cond-icon" aria-hidden="true" />
                <span className="web-cond-name">{label}</span>
                <span className="web-cond-score">{r.score}</span>
              </div>
              <div className="web-cond-bar" aria-hidden="true">
                <i style={{ width: `${r.score * 10}%`, background: scoreColor(r.score) }} />
              </div>
              <div className="web-cond-reason">{r.reason}</div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function weekCurves(daily, x, top, height) {
  const highs = daily.temperature_2m_max
  const lows = daily.temperature_2m_min
  const { min, max } = niceBounds([...highs, ...lows], 5, 3)
  const y = (t) => top + (1 - (t - min) / (max - min || 1)) * height
  const highPts = highs.map((t, i) => [x(i), y(t)])
  const lowPts = lows.map((t, i) => [x(i), y(t)])
  const highLine = smoothPath(highPts)
  const lowLine = smoothPath(lowPts)
  const lowReturn = smoothPath([...lowPts].reverse()).replace(/^M/, 'L')
  const band = highPts.length ? `${highLine} ${lowReturn} Z` : ''
  return { highs, lows, min, max, highPts, lowPts, highLine, lowLine, band }
}

function BandGradient({ id, min, max, colorCoding }) {
  return (
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" style={{ stopColor: colorCoding ? tempInk(max) : 'var(--graph-line)' }} stopOpacity="0.22" />
        <stop offset="100%" style={{ stopColor: colorCoding ? tempInk(min) : 'var(--graph-line)' }} stopOpacity="0.06" />
      </linearGradient>
    </defs>
  )
}

function WeekChart({ daily, timezone, unit, colorCoding }) {
  const [ref, width] = useMeasure()
  const n = daily.time.length
  const inner = Math.max(width - 60, 0)
  const step = n > 1 ? inner / (n - 1) : 0
  const x = (i) => 30 + i * step
  const c = weekCurves(daily, x, PAD_TOP, CHART_H - PAD_TOP - PAD_BOTTOM)

  return (
    <div className="web-chart" ref={ref}>
      {width > 0 && (
        <svg width={width} height={CHART_H} role="img" aria-label="Weekly high and low temperatures">
          <BandGradient id="web-week-band" min={c.min} max={c.max} colorCoding={colorCoding} />
          <path d={c.band} fill="url(#web-week-band)" stroke="none" />
          <path d={c.lowLine} fill="none" stroke="var(--graph-line)" strokeWidth="2" strokeOpacity="0.45" strokeLinecap="round" strokeDasharray="4 4" />
          <path d={c.highLine} fill="none" stroke="var(--graph-line)" strokeWidth="2.5" strokeLinecap="round" />
          {c.highPts.map(([px, py], i) => (
            <g key={`h${i}`}>
              <circle cx={px} cy={py} r="3.5" style={{ fill: colorCoding ? tempInk(c.highs[i]) : 'var(--graph-line)' }} />
              <text className="web-chart-temp" x={px} y={py - 11}>{toTemp(c.highs[i], unit)}°</text>
            </g>
          ))}
          {c.lowPts.map(([px, py], i) => (
            <g key={`l${i}`}>
              <circle cx={px} cy={py} r="3.5" style={{ fill: colorCoding ? tempInk(c.lows[i]) : 'var(--graph-line)' }} fillOpacity="0.7" />
              <text className="web-chart-temp web-chart-temp--low" x={px} y={py + 18}>{toTemp(c.lows[i], unit)}°</text>
            </g>
          ))}
          {daily.time.map((d, i) => (
            <text key={d} className="web-chart-axis" x={x(i)} y={CHART_H - 12}>
              {weekdayLabel(d, timezone)}
            </text>
          ))}
        </svg>
      )}
    </div>
  )
}

function WeekBoard({ daily, timezone, unit, colorCoding, selected, onSelect, grow }) {
  const BOARD_PLOT_H = BOARD_PLOT_LEAST + grow
  const [ref, width] = useMeasure()
  const tabs = useRef([])
  const n = daily.time.length
  const col = n ? width / n : 0
  const x = (i) => (i + 0.5) * col
  const c = weekCurves(daily, x, BOARD_PAD_TOP, BOARD_PLOT_H - BOARD_PAD_TOP - BOARD_PAD_BOTTOM)

  const onKeyDown = (e) => {
    let next = null
    if (e.key === 'ArrowRight') next = Math.min(selected + 1, n - 1)
    else if (e.key === 'ArrowLeft') next = Math.max(selected - 1, 0)
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = n - 1
    if (next == null) return
    e.preventDefault()
    onSelect(next)
    tabs.current[next]?.focus()
  }

  return (
    <div className="web-board" ref={ref} style={{ '--board-n': n, '--board-plot-h': `${BOARD_PLOT_H}px` }}>
      <div className="web-board-cols" role="tablist" aria-label="Day" onKeyDown={onKeyDown}>
        {daily.time.map((date, i) => {
          const info = withWind(getDayInfo(daily.weather_code[i], i === 0 ? null : dayRain(daily, i)), daily.weather_code[i], daily.wind_speed_10m_max?.[i], daily.wind_gusts_10m_max?.[i])
          const chance = daily.precipitation_probability_max?.[i] ?? 0
          const isSel = selected === i
          return (
            <button
              key={date}
              ref={(el) => { tabs.current[i] = el }}
              type="button"
              role="tab"
              id={`web-board-tab-${i}`}
              aria-selected={isSel}
              aria-controls="web-dayview"
              tabIndex={isSel ? 0 : -1}
              className={`web-board-day${isSel ? ' web-board-day--sel' : ''}${i >= FIRM_DAYS ? ' web-board-day--far' : ''}`}
              onClick={() => onSelect(i)}
              title={`${longDate(date)} · ${info.label}`}
            >
              <span className="web-board-weekday">{weekdayLabel(date, timezone)}</span>
              <span className="web-board-date">{shortDate(date)}</span>
              <span className="web-day-icon web-board-icon"><WeatherIcon id={info.icon} alt="" hat={isChristmas(date)} /></span>
              <span className={chanceClass('web-board-chance', chance)}>
                <Droplets size={12} aria-hidden="true" />
                {chance}%
              </span>
              <span className="web-board-plot-space" aria-hidden="true" />
              <span className="web-sr-only">
                {`, ${info.label}, high ${toTemp(c.highs[i], unit)}°, low ${toTemp(c.lows[i], unit)}°`}
              </span>
            </button>
          )
        })}
      </div>

      {width > 0 && (
        <svg
          className="web-board-plot"
          width={width}
          height={BOARD_PLOT_H}
          aria-hidden="true"
        >
          <BandGradient id="web-board-band" min={c.min} max={c.max} colorCoding={colorCoding} />
          <path d={c.band} fill="url(#web-board-band)" stroke="none" />
          <path d={c.lowLine} fill="none" stroke="var(--graph-line)" strokeWidth="2" strokeOpacity="0.45" strokeLinecap="round" strokeDasharray="4 4" />
          <path d={c.highLine} fill="none" stroke="var(--graph-line)" strokeWidth="2.5" strokeLinecap="round" />
          {c.highPts.map(([px, py], i) => (
            <g key={`h${i}`}>
              <circle cx={px} cy={py} r={selected === i ? 5 : 3.5} style={{ fill: colorCoding ? tempInk(c.highs[i]) : 'var(--graph-line)' }} />
              <text className={`web-chart-temp${selected === i ? ' web-board-temp--sel' : ''}`} x={px} y={py - 11}>{toTemp(c.highs[i], unit)}°</text>
            </g>
          ))}
          {c.lowPts.map(([px, py], i) => (
            <g key={`l${i}`}>
              <circle cx={px} cy={py} r={selected === i ? 4.5 : 3.5} style={{ fill: colorCoding ? tempInk(c.lows[i]) : 'var(--graph-line)' }} fillOpacity="0.7" />
              <text className={`web-chart-temp web-chart-temp--low${selected === i ? ' web-board-temp--sel' : ''}`} x={px} y={py + 18}>{toTemp(c.lows[i], unit)}°</text>
            </g>
          ))}
        </svg>
      )}
    </div>
  )
}

function DayStat({ icon: Icon, label, value, color }) {
  return (
    <div className="web-day-stat">
      <Icon size={15} style={color ? { color } : undefined} aria-hidden="true" />
      <span className="web-day-stat-label">{label}</span>
      <span className="web-day-stat-value" style={color ? { color } : undefined}>{value}</span>
    </div>
  )
}

function DayStats({ weather, i, units, colorCoding, withChance, list }) {
  const { daily, hourly, timezone } = weather
  const uv = getUVLabel(daily.uv_index_max?.[i] ?? 0)
  const humidity = averageAt(hourly.relative_humidity_2m, hourIndexesForDate(hourly, daily.time[i]))
  return (
    <div className={`web-day-stats${list ? ' web-day-stats--list' : ''}`}>
      {withChance && (
        <DayStat icon={Umbrella} label="Chance of rain or snow" value={`${daily.precipitation_probability_max?.[i] ?? 0}%`} />
      )}
      <DayStat icon={Droplets} label="Precipitation" value={formatPrecip(daily.precipitation_sum?.[i], units)} />
      <DayStat icon={Wind} label="Max wind" value={formatWind(daily.wind_speed_10m_max?.[i], units)} />
      <DayStat
        icon={Sun}
        label="Max UV"
        value={daily.uv_index_max?.[i] != null ? `${Math.round(daily.uv_index_max[i])} · ${uv.label}` : '-'}
        color={detailColor(colorCoding.details, uv.color)}
      />
      <DayStat icon={Droplets} label="Avg humidity" value={humidity != null ? `${Math.round(humidity)}%` : '-'} />
      <DayStat icon={Sunrise} label="Sunrise" value={formatTime(daily.sunrise[i], timezone)} />
      <DayStat icon={Sunset} label="Sunset" value={formatTime(daily.sunset[i], timezone)} />
      <DayStat icon={Sun} label="Daylight" value={daylightLength(daily.sunrise[i], daily.sunset[i]) ?? '-'} />
    </div>
  )
}

function DayHours({ weather, date, unit, colorCoding }) {
  const { hourly, current, timezone } = weather
  return (
    <div className="web-day-hours">
      {hourIndexesForDate(hourly, date).map((hi) => {
        const code = nowcastHourlyCode(hourly.weather_code[hi], weather.minutely_15, hourly.time[hi], current)
        const hInfo = getWeatherInfo(code, !hourly.is_day?.[hi])
        const hChance = hourly.precipitation_probability?.[hi] ?? 0
        return (
          <div key={hourly.time[hi]} className="web-day-hour">
            <span className="web-day-hour-time">{formatHour(hourly.time[hi], timezone)}</span>
            <span className="web-day-hour-icon"><WeatherIcon id={hInfo.icon} alt="" /></span>
            <span
              className="web-day-hour-temp"
              style={tempStyle(hourly.temperature_2m[hi], colorCoding.hourly, 0.3, colorCoding.glow, colorCoding.frost)}
            >
              {toTemp(hourly.temperature_2m[hi], unit)}°
            </span>
            <span className={chanceClass('web-day-hour-precip', hChance)}>{hChance}%</span>
          </div>
        )
      })}
    </div>
  )
}

const HC_TEMP_TOP = 24
const HC_TEMP_SPAN = 104
const HC_BAR_GAP = 14
const HC_BAR_H = 40
const HC_LABEL_GAP = 22

function HourChart({ weather, date, unit, colorCoding, grow }) {
  const [ref, width] = useMeasure()
  const [hover, setHover] = useState(null)
  const { hourly, current, timezone } = weather
  const idxs = hourIndexesForDate(hourly, date)
  const n = idxs.length
  if (!n) return <p className="web-hc-empty">No hourly forecast for this day yet.</p>

  const colW = width / n
  const every = colW >= 46 ? 1 : colW >= 23 ? 2 : 3
  const x = (k) => (k + 0.5) * colW

  const temps = idxs.map((hi) => hourly.temperature_2m[hi])
  const lo = Math.min(...temps)
  const hi = Math.max(...temps)
  const mid = (lo + hi) / 2
  const half = Math.max((hi - lo) / 2, 2)
  const min = mid - half
  const max = mid + half

  const hasRain = idxs.some((j) => (hourly.precipitation_probability?.[j] ?? 0) >= 5)
  // As tall on a dry day, so the page holds still from one day to the next.
  const HC_BAR_BOTTOM = HC_TEMP_TOP + HC_TEMP_SPAN + HC_BAR_GAP + HC_BAR_H + grow
  const HC_TEMP_BOTTOM = HC_BAR_BOTTOM - (hasRain ? HC_BAR_GAP + HC_BAR_H : 8)
  const HC_BAR_TOP = HC_BAR_BOTTOM - HC_BAR_H
  const HC_LABEL_Y = HC_BAR_BOTTOM + HC_LABEL_GAP
  const HC_H = HC_LABEL_Y + 6
  const y =(t) => HC_TEMP_TOP + (1 - (t - min) / (max - min || 1)) * (HC_TEMP_BOTTOM - HC_TEMP_TOP)
  const pts = temps.map((t, k) => [x(k), y(t)])
  const line = smoothPath(pts)
  const area = pts.length ? `${line} L${x(n - 1)},${HC_TEMP_BOTTOM} L${x(0)},${HC_TEMP_BOTTOM} Z` : ''

  const hours = idxs.map((hi) => {
    const code = nowcastHourlyCode(hourly.weather_code[hi], weather.minutely_15, hourly.time[hi], current)
    return {
      time: hourly.time[hi],
      label: formatHour(hourly.time[hi], timezone),
      info: getWeatherInfo(code, !hourly.is_day?.[hi]),
      temp: hourly.temperature_2m[hi],
      chance: hourly.precipitation_probability?.[hi] ?? 0,
    }
  })
  const nowKey = current?.time?.slice(0, 13)
  const nowK = nowKey ? hours.findIndex((h) => h.time.slice(0, 13) === nowKey) : -1
  const h = hover != null ? hours[hover] : null
  const ink = (t) => (colorCoding.hourly ? tempInk(t) : 'var(--graph-line)')

  return (
    <div className="web-hc-wrap">
      <div className="web-hc-head">
        <div className="section-label">Hour by hour</div>
        <div className="web-hc-readout" aria-live="polite">
          {h ? (
            <>
              <strong>{h.label}</strong>
              <span>{h.info.label}</span>
              <strong style={tempStyle(h.temp, colorCoding.hourly, 0.3, colorCoding.glow, colorCoding.frost)}>{toTemp(h.temp, unit)}°</strong>
              <span className="web-hc-readout-rain"><Droplets size={12} aria-hidden="true" />{h.chance}%</span>
            </>
          ) : (
            <span className="web-hc-hint">{hasRain ? 'Point at an hour for details' : 'No rain or snow expected · point at an hour for details'}</span>
          )}
        </div>
      </div>

      <div className="web-hc" ref={ref} style={{ '--hc-n': n }} onMouseLeave={() => setHover(null)}>
        <div className="web-hc-icons" aria-hidden="true">
          {hours.map((hr, k) => (
            <span key={hr.time} className="web-hc-icon">
              {k % every === 0 && <WeatherIcon id={hr.info.icon} alt="" />}
            </span>
          ))}
        </div>

        {width > 0 && (
          <svg width={width} height={HC_H} role="img" aria-label="Hourly temperature and chance of rain or snow">
            <defs>
              <linearGradient id="web-hc-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" style={{ stopColor: ink(max) }} stopOpacity="0.24" />
                <stop offset="100%" style={{ stopColor: ink(min) }} stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {hover != null && (
              <rect className="web-hc-hover" x={hover * colW + 1} y={0} width={colW - 2} height={HC_H} rx="8" />
            )}
            {nowK >= 0 && (
              <g>
                <line className="web-hc-now" x1={x(nowK)} x2={x(nowK)} y1={6} y2={HC_BAR_BOTTOM} />
                <text className="web-hc-now-label" x={x(nowK)} y={4}>Now</text>
              </g>
            )}

            <path d={area} fill="url(#web-hc-fill)" stroke="none" />
            <path d={line} fill="none" stroke="var(--graph-line)" strokeWidth="2.5" strokeLinecap="round" />
            {pts.map(([px, py], k) => (k % every === 0 || k === hover) && (
              <g key={hours[k].time}>
                <circle cx={px} cy={py} r={k === hover ? 5 : 3.5} style={{ fill: ink(temps[k]) }} />
                <text className={`web-chart-temp${k === hover ? ' web-board-temp--sel' : ''}`} x={px} y={py - 11}>
                  {toTemp(temps[k], unit)}°
                </text>
              </g>
            ))}

            <line className="web-chart-baseline" x1={0} x2={width} y1={HC_BAR_BOTTOM} y2={HC_BAR_BOTTOM} />
            {hasRain && hours.map((hr, k) => {
              const bh = (hr.chance / 100) * (HC_BAR_BOTTOM - HC_BAR_TOP)
              const bw = Math.max(Math.min(colW * 0.62, 22), 3)
              return bh > 0 && (
                <rect
                  key={hr.time}
                  className={`web-chart-bar${hr.chance >= 30 ? ' web-chart-bar--high' : ''}`}
                  x={x(k) - bw / 2}
                  y={HC_BAR_BOTTOM - bh}
                  width={bw}
                  height={bh}
                  rx={Math.min(3, bw / 2)}
                />
              )
            })}

            {hours.map((hr, k) => (k % every === 0 || k === hover) && (
              <text key={hr.time} className={`web-chart-axis${k === hover ? ' web-hc-axis--sel' : ''}`} x={x(k)} y={HC_LABEL_Y}>
                {hr.label}
              </text>
            ))}
          </svg>
        )}

        <div className="web-hc-hits" aria-hidden="true">
          {hours.map((hr, k) => (
            <span key={hr.time} onMouseEnter={() => setHover(k)} />
          ))}
        </div>
      </div>
    </div>
  )
}

function DayView({ weather, i, onSelect, unit, units, colorCoding, airQuality, grow }) {
  const { daily, timezone } = weather
  const date = daily.time[i]
  const n = daily.time.length
  const info = withWind(getDayInfo(daily.weather_code[i], i === 0 ? null : dayRain(daily, i)), daily.weather_code[i], daily.wind_speed_10m_max?.[i], daily.wind_gusts_10m_max?.[i])
  const low = daily.temperature_2m_min[i]
  const high = daily.temperature_2m_max[i]
  const rel = weekdayLabel(date, timezone)
  const full = longDate(date)
  const title = rel === 'Today' ? 'Today' : full.split(',')[0]
  const sub = rel === 'Today' ? full : full.split(', ').slice(1).join(', ')

  return (
    <section
      className="card web-dayview"
      id="web-dayview"
      role="tabpanel"
      aria-labelledby={`web-board-tab-${i}`}
    >
      <div className="web-dayview-head">
        <span className="web-day-icon web-dayview-icon"><WeatherIcon id={info.icon} alt="" hat={isChristmas(date)} /></span>
        <div className="web-dayview-title">
          <h3>{title}</h3>
          <span className="web-dayview-sub">{sub} · {info.label}</span>
          <DayCompare weather={weather} i={i} unit={unit} />
        </div>

        <div className="web-dayview-temps">
          <span className="web-dayview-temp">
            <span className="web-dayview-temp-label">High</span>
            <span style={tempStyle(high, colorCoding.daily, 0.35, colorCoding.glow, colorCoding.frost)}>{toTemp(high, unit)}°</span>
          </span>
          <span className="web-dayview-temp web-dayview-temp--low">
            <span className="web-dayview-temp-label">Low</span>
            <span style={tempStyle(low, colorCoding.daily, 0.35, colorCoding.glow, colorCoding.frost)}>{toTemp(low, unit)}°</span>
          </span>
        </div>

        <div className="web-dayview-nav">
          <button
            type="button"
            className="web-dayview-step"
            onClick={() => onSelect(i - 1)}
            disabled={i === 0}
            aria-label="Previous day"
          >
            <ChevronLeft size={16} aria-hidden="true" />
            {i > 0 ? weekdayLabel(daily.time[i - 1], timezone) : 'Prev'}
          </button>
          <button
            type="button"
            className="web-dayview-step"
            onClick={() => onSelect(i + 1)}
            disabled={i === n - 1}
            aria-label="Next day"
          >
            {i < n - 1 ? weekdayLabel(daily.time[i + 1], timezone) : 'Next'}
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="web-dayview-grid">
        <div className="web-dayview-hours">
          <HourChart key={date} weather={weather} date={date} unit={unit} colorCoding={colorCoding} grow={grow} />
        </div>

        <aside className="web-dayview-summary">
          <DayStats weather={weather} i={i} units={units} colorCoding={colorCoding} withChance list />
          <DayConditions weather={weather} i={i} airQuality={airQuality} />
        </aside>
      </div>
    </section>
  )
}

function ChartKey() {
  return (
    <div className="web-chart-key web-board-key wm-head-key" aria-hidden="true">
      <span className="web-chart-key-item"><span className="web-chart-key-line" />High</span>
      <span className="web-chart-key-item"><span className="web-chart-key-line web-chart-key-line--dashed" />Low</span>
      <span className="web-chart-key-item"><Droplets size={12} className="web-board-key-drop" />Chance of rain or snow</span>
    </div>
  )
}

function BoardPage({ children }) {
  const [ref, spare] = useSpareHeight()
  return <div className="web-page web-board-page" ref={ref}>{children(spare)}</div>
}

// With width for it, the days across the top and the picked one under them, both charts as tall
// as the overlay allows. `headSlot` is the overlay's header, where the key goes.
export function DailyPage({ weather, unit, units, colorCoding, airQuality = null, initialDay = 0, headSlot = null }) {
  const board = useMediaQuery(BOARD_MQ)
  const [open, setOpen] = useState(initialDay)
  const [selected, setSelected] = useState(initialDay)
  const { daily, timezone } = weather
  const n = daily.time.length
  const sel = Math.min(selected, n - 1)
  const select = (i) => setSelected(Math.max(0, Math.min(i, n - 1)))

  if (board) {
    return (
      <BoardPage>
        {(spare) => (<>
        {headSlot && createPortal(<ChartKey />, headSlot)}
        <div className="card web-chart-card web-board-card">
          <WeekBoard
            grow={Math.round(spare * 0.4)}
            daily={daily}
            timezone={timezone}
            unit={unit}
            colorCoding={colorCoding.daily}
            selected={sel}
            onSelect={select}
          />
        </div>

        <DayView weather={weather} i={sel} onSelect={select} unit={unit} units={units} colorCoding={colorCoding} airQuality={airQuality} grow={spare - Math.round(spare * 0.4)} />
        </>)}
      </BoardPage>
    )
  }

  const weekMin = Math.min(...daily.temperature_2m_min)
  const weekMax = Math.max(...daily.temperature_2m_max)
  const weekRange = weekMax - weekMin || 1

  return (
    <div className="web-page">
      <div className="card web-chart-card">
        <div className="web-page-head">
          <h2 className="web-page-title">Outlook</h2>
        </div>
        <WeekChart daily={daily} timezone={timezone} unit={unit} colorCoding={colorCoding.daily} />
      </div>

      <div className="card web-days-card">
        {daily.time.map((date, i) => {
          const info = withWind(getDayInfo(daily.weather_code[i], i === 0 ? null : dayRain(daily, i)), daily.weather_code[i], daily.wind_speed_10m_max?.[i], daily.wind_gusts_10m_max?.[i])
          const chance = daily.precipitation_probability_max?.[i] ?? 0
          const low = daily.temperature_2m_min[i]
          const high = daily.temperature_2m_max[i]
          const left = ((low - weekMin) / weekRange) * 100
          const barWidth = Math.max(((high - low) / weekRange) * 100, 4)
          const isOpen = open === i

          return (
            <div key={date} className={`web-day${isOpen ? ' web-day--open' : ''}${i >= FIRM_DAYS ? ' web-day--far' : ''}`}>
              <button
                className="web-day-row"
                onClick={() => setOpen(isOpen ? null : i)}
                aria-expanded={isOpen}
              >
                <span className="web-day-name">
                  <span className="web-day-weekday">{weekdayLabel(date, timezone)}</span>
                  <span className="web-day-date">{shortDate(date)}</span>
                </span>
                <span className="web-day-icon"><WeatherIcon id={info.icon} alt="" hat={isChristmas(date)} /></span>
                <span className="web-day-cond">{info.label}</span>
                <span className={chanceClass('web-day-chance', chance)}>
                  {chance}%
                </span>
                <span className="web-day-range">
                  <span
                    className="web-day-temp web-day-temp--low"
                    style={tempStyle(low, colorCoding.daily, 0.35, colorCoding.glow, colorCoding.frost)}
                  >
                    {toTemp(low, unit)}°
                  </span>
                  <span className="web-day-track">
                    <span
                      className="web-day-bar"
                      style={{
                        left: `${left}%`,
                        width: `${barWidth}%`,
                        background: colorCoding.daily
                          ? `linear-gradient(90deg, ${tempInk(low)}, ${tempInk(high)})`
                          : 'var(--graph-line)',
                      }}
                    />
                  </span>
                  <span
                    className="web-day-temp web-day-temp--high"
                    style={tempStyle(high, colorCoding.daily, 0.35, colorCoding.glow, colorCoding.frost)}
                  >
                    {toTemp(high, unit)}°
                  </span>
                </span>
                <ChevronDown size={18} className="web-day-chevron" aria-hidden="true" />
              </button>

              {isOpen && (
                <div className="web-day-body">
                  <DayCompare weather={weather} i={i} unit={unit} />
                  <DayConditions weather={weather} i={i} airQuality={airQuality} />
                  <DayStats weather={weather} i={i} units={units} colorCoding={colorCoding} />
                  <DayHours weather={weather} date={date} unit={unit} colorCoding={colorCoding} />
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
