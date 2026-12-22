import { memo, useState, useRef, useCallback, useEffect } from 'react'
import { Droplet, ChevronDown, Sunrise, Sunset } from 'lucide-react'
import { FIRM_DAYS, getWeatherInfo, formatDay, toTemp, tempInk, tempStyle } from '../utils/weatherCodes'
import { WeatherIcon } from './WeatherIcon'
import { dewPointF } from '../utils/conditions'
import { coverAsPage, coverFrom, useCoverHistory } from '../utils/detailCover'
import { DetailCover } from './DetailCover'
import { HourMetricChips, HourTimeline } from './HourTimeline'
import { hourMetrics } from '../utils/hourTimeline'
import { dayAdvice, dayNote } from '../utils/dayPage'
import { dayLine, placeNow } from '../utils/briefing'
import { dayWindow, direction, rateActivities } from '../utils/todayOutlook'

// The day's weather icon beside its title, sized to the title.
const DAY_ICON_STYLE = { fontSize: 22 }

// A day's chance of rain or snow is shown from here up.
const PRECIP_SHOW_AT = 20

const COVER_IN_MS = 380
const COVER_OUT_MS = 400

function clockText(iso) {
  const m = /T(\d{2}):(\d{2})/.exec(iso ?? '')
  if (!m) return null
  const h = Number(m[1])
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`
}

// "Tuesday" and "Dec 22", or "Today" and "Tue, Dec 22".
function dayTitle(date, todayStr) {
  const d = new Date(`${date}T12:00:00`)
  const today = date === todayStr
  return {
    name: today ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'long' }),
    sub: d.toLocaleDateString('en-US', { ...(today && { weekday: 'short' }), month: 'short', day: 'numeric' }),
  }
}

// Up to this many hours each get a row; past it, every other one.
const HOURLY_ROWS = 13

// Whether the days past FIRM_DAYS are showing; kept between visits like the Briefing's More.
const MORE_KEY = 'alek-weather-daily-more'

export const DailyForecast = memo(function DailyForecast({ daily, hourly, timezone, unit, units, colorCoding = true, glow = true, frost = true, current, minutely, radarClear = null, yesterday = null, airQuality = null }) {
  const [expanded, setExpanded] = useState(null)
  const [more, setMore] = useState(() => localStorage.getItem(MORE_KEY) === 'open')
  const toggleMore = () => {
    setMore(open => {
      localStorage.setItem(MORE_KEY, open ? 'closed' : 'open')
      return !open
    })
  }
  const hasMore = (daily?.time?.length ?? 0) > FIRM_DAYS
  const [closing, setClosing] = useState(false)
  // The tapped row's box, which the cover grows out of (see coverFrom).
  const [from, setFrom] = useState(() => coverFrom(null))
  const [asPage, setAsPage] = useState(false)
  const [hoursReady, setHoursReady] = useState(false)
  const [picked, setPicked] = useState('temp')
  const cardRef = useRef(null)
  const closeTimer = useRef(null)
  const hoursTimer = useRef(null)

  const scheduleHours = () => {
    clearTimeout(hoursTimer.current)
    hoursTimer.current = setTimeout(() => setHoursReady(true), COVER_IN_MS)
  }

  const closeDay = () => {
    setClosing(true)
    clearTimeout(hoursTimer.current)
    setHoursReady(false)
    clearTimeout(closeTimer.current)
    closeTimer.current = setTimeout(() => { setExpanded(null); setClosing(false) }, COVER_OUT_MS)
  }

  const dismissDay = useCoverHistory(expanded !== null && !closing, closeDay)

  const openDay = (date, e) => {
    if (expanded === date) { dismissDay(); return }
    if (expanded === null) {
      setFrom(coverFrom(e?.currentTarget, '.card--daily'))
      setAsPage(coverAsPage())
    }
    clearTimeout(closeTimer.current)
    setClosing(false)
    setPicked('temp')
    const wasOpen = expanded !== null
    setExpanded(date)
    setHoursReady(false)
    clearTimeout(hoursTimer.current)
    if (wasOpen) scheduleHours()
  }

  useEffect(() => () => { clearTimeout(closeTimer.current); clearTimeout(hoursTimer.current) }, [])

  const armCover = useCallback((el) => {
    if (!el) return
    el.classList.add('detail-cover--arming')
    requestAnimationFrame(() => requestAnimationFrame(() => {
      el.classList.remove('detail-cover--arming')
      scheduleHours()
    }))
  }, [])

  useEffect(() => {
    if (!expanded) return
    const onKey = (e) => { if (e.key === 'Escape') dismissDay() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [expanded]) // eslint-disable-line react-hooks/exhaustive-deps

  const maxTemps = daily.temperature_2m_max
  const minTemps = daily.temperature_2m_min
  const weekMin = Math.min(...minTemps)
  const weekMax = Math.max(...maxTemps)
  const range = weekMax - weekMin || 1

  const dayIndices = (date) => {
    const out = []
    if (!hourly?.time) return out
    for (let i = 0; i < hourly.time.length; i++) {
      if (hourly.time[i].startsWith(date)) out.push(i)
    }
    return out
  }

  // Everything the open cover shows about the tapped day.
  const di = expanded ? daily.time.indexOf(expanded) : -1
  const openInfo = di !== -1 ? getWeatherInfo(daily.weather_code[di]) : null
  const openIdx = di !== -1 ? dayIndices(expanded) : []
  const { todayStr, hourStr } = di !== -1 ? placeNow(timezone) : {}
  const isToday = di !== -1 && expanded === todayStr

  const openWin = di !== -1 ? dayWindow(hourly, expanded, todayStr, hourStr) : null
  const openRatings = openWin ? rateActivities(hourly, openWin, airQuality?.hourly) : null
  // The hours on show: a whole day, or today from now on (never fewer than six).
  const ahead = isToday && openWin && openWin.label !== 'Daytime'
  const first = ahead ? openWin.start : openIdx[0] ?? 0
  const count = ahead ? openWin.end - openWin.start : openIdx.length
  const step = count <= HOURLY_ROWS ? 1 : 2
  const metrics = count ? hourMetrics(hourly, first, count, step) : []
  const metric = metrics.find(m => m.id === picked) ?? metrics[0]

  // The high against the day before's.
  const before = di > 0
    ? { date: daily.time[di - 1], max: maxTemps[di - 1] }
    : di === 0 && yesterday?.max != null ? yesterday : null
  let compare = null
  if (before?.max != null && maxTemps[di] != null) {
    const diffF = maxTemps[di] - before.max
    const d = Math.round(Math.abs(unit === 'C' ? diffF * 5 / 9 : diffF))
    const dir = d === 0 ? 'same' : direction(diffF)
    const name = before.date === todayStr ? 'today'
      : before.date < todayStr ? 'yesterday'
      : new Date(`${before.date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' })
    compare = dir === 'same' ? `About the same high as ${name}.` : `${d}° ${dir} than ${name}.`
  }

  // The figures behind each reading, over the hours on show. A whole day uses the
  // forecast's own totals, so they match the list.
  let note = null
  if (metric) {
    const over = (key) => (hourly[key] ?? []).slice(first, first + count).filter(Number.isFinite)
    const most = (key) => { const v = over(key); return v.length ? Math.max(...v) : null }
    const total = (key) => { const v = over(key); return v.length ? v.reduce((a, b) => a + b, 0) : null }
    const whole = (key) => (ahead ? null : daily[key]?.[di])
    const feels = over('apparent_temperature')
    const hum = over('relative_humidity_2m')
    const idx = Array.from({ length: count }, (_, i) => first + i)
    const dew = idx.map(i => dewPointF(hourly.temperature_2m?.[i], hourly.relative_humidity_2m?.[i])).filter(v => v != null)
    note = dayNote(metric.id, {
      hours: idx.map(i => ({ time: hourly.time[i], temp: hourly.temperature_2m?.[i] })),
      feelsHigh: feels.length ? Math.max(...feels) : null,
      feelsLow: feels.length ? Math.min(...feels) : null,
      pop: whole('precipitation_probability_max') ?? most('precipitation_probability'),
      precip: whole('precipitation_sum') ?? total('precipitation'),
      snow: whole('snowfall_sum') ?? total('snowfall'),
      wind: whole('wind_speed_10m_max') ?? most('wind_speed_10m'),
      gust: most('wind_gusts_10m'),
      uv: whole('uv_index_max') ?? most('uv_index'),
      humidity: hum.length ? Math.round(hum.reduce((a, b) => a + b, 0) / hum.length) : null,
      dew: dew.length ? Math.max(...dew) : null,
    }, unit, units)
  }

  const lead = count ? dayLine({ hourly, from: first, to: first + count, live: ahead }) : openInfo?.label
  const aside = [dayAdvice(openRatings), compare].filter(Boolean).join(' ')
  const title = di !== -1 ? dayTitle(expanded, todayStr) : null
  const sunrise = di !== -1 ? clockText(daily.sunrise?.[di]) : null
  const sunset = di !== -1 ? clockText(daily.sunset?.[di]) : null

  return (
    <div className="card card--daily" ref={cardRef}>
      <div className="section-label">DAILY FORECAST</div>
      <div className="daily-list">
        {daily.time.map((date, i) => {
          if (i >= FIRM_DAYS && !more) return null
          const info = getWeatherInfo(daily.weather_code[i])
          const high = toTemp(maxTemps[i], unit)
          const low = toTemp(minTemps[i], unit)
          const precip = daily.precipitation_probability_max?.[i] ?? 0

          const barLeft = ((minTemps[i] - weekMin) / range) * 100
          const barWidth = ((maxTemps[i] - minTemps[i]) / range) * 100
          const pillWidth = Math.max(barWidth, 8) // keep a capsule even for flat days
          const pillLeft = Math.min(barLeft, 100 - pillWidth)
          const pillRight = pillLeft + pillWidth

          const p = precip ?? 0
          const isExpanded = expanded === date && !asPage
          return (
            <div
              key={date}
              className={`daily-row daily-row--expand${isExpanded ? ' daily-row--active' : ''}${i >= FIRM_DAYS ? ' daily-row--far' : ''}`}
              onClick={(e) => openDay(date, e)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return
                e.preventDefault()
                openDay(date, e)
              }}
              role="button"
              tabIndex={0}
              aria-expanded={isExpanded}
            >
              <span className="daily-icon">
                <WeatherIcon id={info.icon} alt={info.label} />
              </span>
              <span className="daily-day">{formatDay(date)}</span>
              {/* Only a chance worth planning around gets a number; a dry day stays quiet. */}
              <span
                className="daily-precip-badge"
                aria-label={p >= PRECIP_SHOW_AT ? `${p}% chance of precipitation` : undefined}
              >
                {p >= PRECIP_SHOW_AT && (
                  <>
                    <Droplet className="daily-precip-drop" aria-hidden="true" />
                    <span className="daily-precip-num">{p}%</span>
                  </>
                )}
              </span>
              <span className="daily-lo" style={tempStyle(minTemps[i], colorCoding, 0.4, glow, frost)}>{low}°</span>
              <div className="daily-range">
                <div className="bar-fill" style={{
                  left: `${pillLeft}%`,
                  width: `${pillRight - pillLeft}%`,
                  background: colorCoding
                    ? `linear-gradient(90deg, ${tempInk(minTemps[i])}, ${tempInk(maxTemps[i])})`
                    : 'var(--daily-bar-bg)',
                }} />
              </div>
              <span className="daily-hi" style={tempStyle(maxTemps[i], colorCoding, 0.4, glow, frost)}>{high}°</span>
            </div>
          )
        })}
      </div>
      {hasMore && (
        <button type="button" className="brief-more" onClick={toggleMore} aria-expanded={more}>
          <span>{more ? 'Less' : 'More'}</span>
          <ChevronDown size={16} className="brief-more-chevron" aria-hidden="true" />
        </button>
      )}

      {expanded && di !== -1 && (
        <DetailCover
          page={asPage}
          variant="daily"
          coverRef={armCover}
          closing={closing}
          from={from}
          title={`${title.name}, ${title.sub}`}
          barTitle={title}
          icon={<WeatherIcon id={openInfo.icon} alt="" />}
          iconStyle={DAY_ICON_STYLE}
          onClose={dismissDay}
          bodyClass="day-cover-body"
        >
          <div className="day-hero">
            <span className="day-hero-hi">{toTemp(maxTemps[di], unit)}°</span>
            <span className="day-hero-lo">{toTemp(minTemps[di], unit)}°</span>
            {asPage && <span className="day-hero-icon"><WeatherIcon id={openInfo.icon} alt={openInfo.label} /></span>}
          </div>
          <div className="day-words">
            <p className="day-lead">{lead}</p>
            {aside && <p className="day-aside">{aside}</p>}
          </div>
          {hoursReady && metric && (
            <div className="day-hours">
              {metrics.length > 1 && (
                <HourMetricChips className="day-metrics" metrics={metrics} metric={metric} onPick={setPicked} unit={unit} units={units} />
              )}
              {note && <p className="day-note" aria-live="polite">{note}</p>}
              <HourTimeline
                hourly={hourly} start={first} count={count} step={step} live={!!ahead} metric={metric}
                unit={unit} units={units} colorCoding={colorCoding} glow={glow} frost={frost}
                current={current} minutely={minutely} radarClear={radarClear}
              />
              {sunrise && sunset && (
                <div className="day-sun">
                  <span><Sunrise size={16} aria-hidden="true" />Sunrise {sunrise}</span>
                  <span><Sunset size={16} aria-hidden="true" />Sunset {sunset}</span>
                </div>
              )}
            </div>
          )}
        </DetailCover>
      )}
    </div>
  )
})
