import { memo, useState, useRef, useCallback, useEffect, useLayoutEffect } from 'react'
import { Droplet, ArrowUp, ArrowDown, Equal, TreePine, Car, Footprints, ChevronDown } from 'lucide-react'
import { FIRM_DAYS, getWeatherInfo, formatDay, formatHour, getUVLabel, liveWeatherCode, nowcastHourlyCode, toTemp, tempInk, tempStyle } from '../utils/weatherCodes'
import { WeatherIcon } from './WeatherIcon'
import { formatPrecip, formatWind } from '../utils/units'
import { coverAsPage, coverFrom, useCoverHistory } from '../utils/detailCover'
import { DetailCover } from './DetailCover'
import { DayTempHead, DayTempPlot } from './DayTempChart'
import { dayWindow, direction, rateActivities, scoreColor, scoreLabel } from '../utils/todayOutlook'

// The Today tab's three ratings, in its order and with its icons.
const ACTIVITIES = [
  { id: 'outside',  label: 'Outdoors', Icon: TreePine },
  { id: 'driving',  label: 'Driving',  Icon: Car },
  { id: 'exercise', label: 'Exercise', Icon: Footprints },
]

const COMPARE_ICON = { warmer: ArrowUp, colder: ArrowDown, same: Equal }

// The day's weather icon beside its title, sized to the title.
const DAY_ICON_STYLE = { fontSize: 22 }

// A day's chance of rain or snow is shown from here up.
const PRECIP_SHOW_AT = 20

const COVER_IN_MS = 380
const COVER_OUT_MS = 400

function humidityColor(pct) {
  if (pct < 25) return 'var(--cond-blue)'
  if (pct < 50) return 'var(--cond-green)'
  if (pct < 65) return 'var(--cond-yellow)'
  if (pct < 80) return 'var(--cond-orange)'
  return 'var(--cond-red)'
}

function windColor(mph) {
  if (mph < 5)  return 'var(--cond-green)'
  if (mph < 15) return 'var(--cond-lime)'
  if (mph < 25) return 'var(--cond-yellow)'
  if (mph < 35) return 'var(--cond-orange)'
  if (mph < 45) return 'var(--cond-red)'
  return 'var(--cond-purple)'
}

function precipColor(inches) {
  if (inches <= 0)   return 'var(--text-tertiary)'
  if (inches < 0.25) return 'var(--cond-blue)'
  return 'var(--accent)'
}

function clockText(iso) {
  const m = /T(\d{2}):(\d{2})/.exec(iso ?? '')
  if (!m) return null
  const h = Number(m[1])
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`
}

function daylightOf(rise, set) {
  const a = clockText(rise), b = clockText(set)
  if (!a || !b) return null
  const mins = Math.round((Date.parse(set) - Date.parse(rise)) / 60000)
  if (!Number.isFinite(mins) || mins <= 0) return null
  return { length: `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`, rise: a, set: b }
}

function coverTitle(date) {
  const d = new Date(date + 'T12:00:00')
  const name = d.toDateString() === new Date().toDateString()
    ? 'Today'
    : d.toLocaleDateString('en-US', { weekday: 'long' })
  return `${name}, ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
}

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

  const scrollRef = useRef(null)
  const cleanupRef = useRef(null)

  const setScrollEl = useCallback((el) => {
    if (cleanupRef.current) { cleanupRef.current(); cleanupRef.current = null }
    scrollRef.current = el
    if (!el) return
    const onWheel = (e) => {
      e.preventDefault()
      el.scrollLeft += e.deltaY + e.deltaX
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    cleanupRef.current = () => el.removeEventListener('wheel', onWheel)
  }, [])

  const scroll = (dir) => {
    if (!scrollRef.current) return
    scrollRef.current.scrollBy({ left: dir * 200, behavior: 'smooth' })
  }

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

  const hoursForDay = (indices) => {
    if (!hourly?.time) return []
    // Current hour string in the location's timezone, e.g. "2025-06-23T17:00"
    const localNow = new Date().toLocaleString('sv', { timeZone: timezone })
    const currentHourStr = `${localNow.slice(0, 10)}T${localNow.slice(11, 13)}:00`
    const out = []
    for (const i of indices) {
      const slotTime = hourly.time[i]
      const rawCode = hourly.weather_code[i]
      let code
      if (slotTime === currentHourStr && current) {
        code = liveWeatherCode(current, minutely, radarClear) ?? rawCode
      } else if (slotTime > currentHourStr) {
        code = nowcastHourlyCode(rawCode, minutely, slotTime, current)
      } else {
        code = rawCode
      }
      const prob = hourly.precipitation_probability?.[i] ?? 0
      out.push({
        time: slotTime,
        temp: hourly.temperature_2m[i],
        code,
        precip: prob,
        isDay: hourly.is_day?.[i],
      })
    }
    return out
  }

  // Everything the open cover shows about the tapped day.
  const di = expanded ? daily.time.indexOf(expanded) : -1
  const openInfo = di !== -1 ? getWeatherInfo(daily.weather_code[di]) : null
  const openIdx = di !== -1 ? dayIndices(expanded) : []
  const openHours = hoursReady && di !== -1 ? hoursForDay(openIdx) : []
  const openPrecip = di !== -1
    ? (daily.precipitation_probability_max[di] ?? 0)
    : 0
  const precipNote = openPrecip > 0
    ? `Up to a ${openPrecip}% chance of precipitation.`
    : 'No precipitation expected.'

  let todayStr = null, hourStr = null
  if (di !== -1) {
    const now = new Date()
    todayStr = now.toLocaleDateString('en-CA', { timeZone: timezone })
    // en-CA gives "24" for midnight on some engines; the hourly times use "00".
    hourStr = now.toLocaleString('en-CA', { hour: '2-digit', hour12: false, timeZone: timezone }).replace(/^24$/, '00')
  }

  // The current hour's slot when the open day is today, so the hours open on now.
  const nowSlot = expanded && expanded === todayStr
    ? openHours.findIndex(h => h.time === `${todayStr}T${hourStr}:00`)
    : -1

  const openWin = di !== -1 ? dayWindow(hourly, expanded, todayStr, hourStr) : null
  const openRatings = openWin ? rateActivities(hourly, openWin, airQuality?.hourly) : null

  // On opening today, scroll the hours so the current hour sits where 12 AM would.
  // offsetLeft, not the bounding box: the cover may still be scaling in.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el || nowSlot <= 0) return
    const items = el.querySelectorAll('.hourly-item')
    if (!items[nowSlot]) return
    el.scrollTo({ left: items[nowSlot].offsetLeft - items[0].offsetLeft, behavior: 'instant' })
  }, [expanded, hoursReady, nowSlot > 0]) // eslint-disable-line react-hooks/exhaustive-deps

  const neighbours = di === -1 ? [] : [
    di > 0
      ? { date: daily.time[di - 1], max: maxTemps[di - 1] }
      : yesterday?.max != null ? { date: yesterday.date, max: yesterday.max } : null,
    di + 1 < daily.time.length ? { date: daily.time[di + 1], max: maxTemps[di + 1] } : null,
  ]
  const nameOf = (date) => {
    if (date === todayStr) return 'today'
    if (date < todayStr) return 'yesterday'
    if (expanded === todayStr) return 'tomorrow'
    return new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' })
  }
  const compares = di === -1 || maxTemps[di] == null ? [] : neighbours
    .filter(n => n && n.max != null)
    .map(n => {
      const diffF = maxTemps[di] - n.max
      const d = Math.round(Math.abs(unit === 'C' ? diffF * 5 / 9 : diffF))
      const dir = d === 0 ? 'same' : direction(diffF)
      const name = nameOf(n.date)
      return {
        key: n.date,
        dir,
        text: dir === 'same' ? `About the same as ${name}` : `${d}° ${dir} than ${name}`,
      }
    })

  const precipSum = di !== -1 ? daily.precipitation_sum?.[di] : null
  const windMax   = di !== -1 ? daily.wind_speed_10m_max?.[di] : null
  // No daily gust aggregate either: the day's peak hourly gust.
  const gustVals  = openIdx.map(i => hourly?.wind_gusts_10m?.[i]).filter(v => v != null)
  const gustMax   = gustVals.length ? Math.max(...gustVals) : null
  const humVals   = openIdx.map(i => hourly?.relative_humidity_2m?.[i]).filter(v => v != null)
  const humidityAvg = humVals.length
    ? Math.round(humVals.reduce((a, b) => a + b, 0) / humVals.length)
    : null
  const feelsVals = openIdx.map(i => hourly?.apparent_temperature?.[i]).filter(Number.isFinite)
  const feelsHigh = feelsVals.length ? Math.max(...feelsVals) : null
  const feelsLow  = feelsVals.length ? Math.min(...feelsVals) : null
  const uvMax     = di !== -1 && Number.isFinite(daily.uv_index_max?.[di]) ? daily.uv_index_max[di] : null
  const daylight  = di !== -1 ? daylightOf(daily.sunrise?.[di], daily.sunset?.[di]) : null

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
          title={coverTitle(expanded)}
          icon={<WeatherIcon id={openInfo.icon} alt="" />}
          iconStyle={DAY_ICON_STYLE}
          onClose={dismissDay}
          bodyClass="day-cover-body"
        >
            <div className="detail-summary">
              <div className="detail-summary-val">
                <span style={tempStyle(maxTemps[di], colorCoding, 0.4, glow, frost)}>{toTemp(maxTemps[di], unit)}°</span>
                <span className="detail-summary-unit"> / </span>
                <span className="detail-summary-unit" style={tempStyle(minTemps[di], colorCoding, 0.4, glow, frost)}>{toTemp(minTemps[di], unit)}°</span>
              </div>
              <div className="detail-summary-text">
                <div className="detail-summary-label">{openInfo.label}</div>
                {compares.length > 0 ? (
                  <ul className="day-compare" aria-label="High compared with nearby days">
                    {compares.map(({ key, dir, text }) => {
                      const Icon = COMPARE_ICON[dir]
                      return (
                        <li key={key} className={`day-compare-row day-compare--${dir}`}>
                          <Icon size={14} className="day-compare-icon" aria-hidden="true" />
                          <span>{text}</span>
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  <div className="detail-summary-note">{precipNote}</div>
                )}
              </div>
            </div>

            {openRatings && (
              <section className="day-cond" aria-label="Conditions">
                <div className="day-cond-head">
                  <span className="day-cond-title">
                    Conditions
                    {openWin.label !== 'Daytime' && <span className="day-cond-when"> · {openWin.label}</span>}
                  </span>
                  <span className="day-cond-overall">
                    <span className="today-dot" style={{ background: scoreColor(openRatings.overall) }} />
                    {scoreLabel(openRatings.overall)}
                    <span className="day-cond-overall-score">{openRatings.overall}/10</span>
                  </span>
                </div>
                <div className="day-cond-grid">
                  {ACTIVITIES.map(({ id, label, Icon }) => {
                    const r = openRatings[id]
                    return (
                      <div
                        key={id}
                        className="day-cond-cell"
                        role="meter" aria-valuemin={1} aria-valuemax={10} aria-valuenow={r.score}
                        aria-label={`${label}: ${r.score} out of 10, ${r.reason}`}
                      >
                        <div className="day-cond-top">
                          <Icon size={14} className="day-cond-icon" aria-hidden="true" />
                          <span className="day-cond-name">{label}</span>
                          <span className="day-cond-score">{r.score}</span>
                        </div>
                        <div className="day-cond-bar">
                          <i style={{ width: `${r.score * 10}%`, background: scoreColor(r.score) }} />
                        </div>
                        <div className="day-cond-reason">{r.reason}</div>
                      </div>
                    )
                  })}
                </div>
              </section>
            )}

            <div className="day-stats">
              <div className="day-stat">
                <span className="day-stat-label">Precip</span>
                <span className="day-stat-value" style={colorCoding && precipSum != null ? { color: precipColor(precipSum) } : undefined}>{openPrecip}%</span>
                <span className="day-stat-sub">{precipSum != null ? formatPrecip(precipSum, units) : 'Chance'}</span>
              </div>
              <div className="day-stat">
                <span className="day-stat-label">Wind</span>
                <span className="day-stat-value" style={colorCoding && windMax != null ? { color: windColor(windMax) } : undefined}>{formatWind(windMax, units)}</span>
                <span className="day-stat-sub">{gustMax != null ? `Gusts ${formatWind(gustMax, units)}` : 'Peak'}</span>
              </div>
              <div className="day-stat">
                <span className="day-stat-label">Humidity</span>
                <span className="day-stat-value" style={colorCoding && humidityAvg != null ? { color: humidityColor(humidityAvg) } : undefined}>{humidityAvg != null ? `${humidityAvg}%` : '-'}</span>
                <span className="day-stat-sub">Day average</span>
              </div>
              {feelsHigh != null && (
                <div className="day-stat">
                  <span className="day-stat-label">Feels like</span>
                  <span className="day-stat-value">
                    <span style={tempStyle(feelsHigh, colorCoding, 0.4, glow, frost)}>{toTemp(feelsHigh, unit)}°</span>
                    <span className="day-stat-sep"> / </span>
                    <span style={tempStyle(feelsLow, colorCoding, 0.4, glow, frost)}>{toTemp(feelsLow, unit)}°</span>
                  </span>
                  <span className="day-stat-sub">High / low</span>
                </div>
              )}
              {uvMax != null && (
                <div className="day-stat">
                  <span className="day-stat-label">UV index</span>
                  <span className="day-stat-value" style={colorCoding ? { color: getUVLabel(uvMax).color } : undefined}>{Math.round(uvMax)}</span>
                  <span className="day-stat-sub">{getUVLabel(uvMax).label} at peak</span>
                </div>
              )}
              {daylight && (
                <div className="day-stat">
                  <span className="day-stat-label">Daylight</span>
                  <span className="day-stat-value">{daylight.length}</span>
                  <span className="day-stat-sub">{daylight.rise} to {daylight.set}</span>
                </div>
              )}
            </div>
            {hoursReady && openHours.length > 1 && (
              <div className="daily-hours-in day-temp-wrap">
                <DayTempHead hours={openHours} unit={unit} />
              </div>
            )}
            {hoursReady && openHours.length > 0 && (
              <div className="hourly-scroll-wrapper daily-hours-in">
                <button className="hourly-nav hourly-nav-left" onClick={() => scroll(-1)} aria-label="Scroll left">‹</button>
                <div className="hourly-scroll" ref={setScrollEl}>
                  <div className="hourly-track">
                    <DayTempPlot hours={openHours} unit={unit} colorCoding={colorCoding} timezone={timezone} />
                    <div className="hourly-row">
                      {openHours.map((h, hi) => {
                        const hInfo = getWeatherInfo(h.code, !h.isDay)
                        const label = formatHour(h.time, timezone)
                        return (
                          <div key={hi} className="hourly-item">
                            <span className="hourly-time">{label}</span>
                            <span className="hourly-icon"><WeatherIcon id={hInfo.icon} alt={hInfo.label} /></span>
                            <span className="hourly-temp" style={tempStyle(h.temp, colorCoding, 0.4, glow, frost)}>{toTemp(h.temp, unit)}°</span>
                            <span className="hourly-precip">{h.precip}%</span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </div>
                <button className="hourly-nav hourly-nav-right" onClick={() => scroll(1)} aria-label="Scroll right">›</button>
              </div>
            )}
        </DetailCover>
      )}
    </div>
  )
})
