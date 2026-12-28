import { memo, useState, useRef, useEffect } from 'react'
import { Droplet, Snowflake, Sunrise, Sunset } from 'lucide-react'
import {
  FROST_FROM, GLOW_FROM, SNOW_CODES, dayRain, getDayInfo, liveWeatherCode, precipTier, tempInk, tempRamp, tempStyle, toTemp, withWind,
} from '../utils/weatherCodes'
import { LandingIcon } from './LandingIcon'
import { WeatherIcon } from './WeatherIcon'
import { useMediaQuery } from './web/useMediaQuery'
import { useCoverHistory } from '../utils/detailCover'
import { PAGE_OUT_MS } from '../utils/growPage'
import { DetailCover } from './DetailCover'
import { HourMetricChips, HourTimeline } from './HourTimeline'
import { hourMetrics } from '../utils/hourTimeline'
import { dayEvent, dayNote, kindAmount, spellEvent, wetLine, wetSpan } from '../utils/dayPage'
import { placeNow } from '../utils/briefing'
import { isChristmas } from '../utils/christmas'
import { dayWindow } from '../utils/todayOutlook'

// A day mentions its rain or snow from this chance up.
const PRECIP_SHOW_AT = 20
// Past this many days the forecast can't tell the hour, so a day gives only its chance.
const TIMED_DAYS = 10

const COVER_IN_MS = 380

function clockText(iso) {
  const m = /T(\d{2}):(\d{2})/.exec(iso ?? '')
  if (!m) return null
  const h = Number(m[1])
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`
}

// Kept, not made per day: building one is slow, and the page draws these as the loading icon lands.
const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'long' })
const MONTH_DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })
const TODAY_DATE = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' })

// "Tuesday" and "Dec 22", or "Today" and "Tue, Dec 22".
function dayTitle(date, todayStr) {
  const d = new Date(`${date}T12:00:00`)
  const today = date === todayStr
  return {
    name: today ? 'Today' : WEEKDAY.format(d),
    sub: (today ? TODAY_DATE : MONTH_DAY).format(d),
  }
}

// The glow round a day's bar: only round the part of it that is that hot or that cold, as a
// share of the bar from its top or its bottom.
const BAR_GLOW = 0.6
function barGlows(low, high, glow, frost) {
  const share = (degrees) => Math.min(1, degrees / (high - low || 1))
  const at = (id, f, part) => {
    const { color, textShadow } = tempStyle(f, true, BAR_GLOW, glow, frost)
    return { id, style: { '--part': part, color, boxShadow: textShadow } }
  }
  return [
    glow && high >= GLOW_FROM && at('hot', high, share(high - GLOW_FROM)),
    frost && low <= FROST_FROM && at('cold', low, share(FROST_FROM - low)),
  ].filter(Boolean)
}

// Up to this many hours each get a row; past it, every other one.
const HOURLY_ROWS = 13

// A tablet has its days side by side; a swipe brings the next ones.
const DAYS_SHOWN = 5
// A phone lists the week, and the rest at a tap.
const DAYS_LISTED = 7
// Light rain a day can lose when its chance is too low to mention. Storms, snow and ice stay.
const LIGHT_RAIN = new Set([51, 61, 80])
const OVERCAST = 3
const TABLET_MQ = '(min-width: 600px)'

export const DailyForecast = memo(function DailyForecast({ daily, hourly, snowDate = null, snowWords = null, timezone, unit, units, colorCoding = true, pageColors = true, skyColors = true, glow = true, frost = true, current, minutely, radarClear = null }) {
  const [expanded, setExpanded] = useState(null)
  const tablet = useMediaQuery(TABLET_MQ)
  const shown = DAYS_SHOWN
  const [allDays, setAllDays] = useState(false)
  // The day at the left edge, by its place in the list.
  const [leftDay, setLeftDay] = useState(0)
  const daysRef = useRef(null)
  const [closing, setClosing] = useState(false)
  const [hoursReady, setHoursReady] = useState(false)
  const [picked, setPicked] = useState('temp')
  const closeTimer = useRef(null)
  const hoursTimer = useRef(null)

  const closeDay = () => {
    setClosing(true)
    clearTimeout(hoursTimer.current)
    clearTimeout(closeTimer.current)
    // The hours stay on the page as it shrinks, or it would empty before it moves.
    closeTimer.current = setTimeout(() => { setExpanded(null); setClosing(false); setHoursReady(false) }, PAGE_OUT_MS)
  }

  const dismissDay = useCoverHistory(expanded !== null && !closing, closeDay)

  const openDay = (date) => {
    if (expanded === date) { dismissDay(); return }
    clearTimeout(closeTimer.current)
    setClosing(false)
    setPicked('temp')
    setExpanded(date)
    setHoursReady(false)
    clearTimeout(hoursTimer.current)
    // The hours wait until the page is in, so drawing them doesn't slow it.
    hoursTimer.current = setTimeout(() => setHoursReady(true), COVER_IN_MS)
  }

  useEffect(() => () => { clearTimeout(closeTimer.current); clearTimeout(hoursTimer.current) }, [])

  useEffect(() => {
    if (!expanded) return
    const onKey = (e) => { if (e.key === 'Escape') dismissDay() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [expanded]) // eslint-disable-line react-hooks/exhaustive-deps

  const maxTemps = daily.temperature_2m_max
  const minTemps = daily.temperature_2m_min
  const dayCount = daily.time.length
  // The bars share one scale: the days listed on a phone, every day on a tablet.
  const listed = tablet || allDays ? dayCount : Math.min(DAYS_LISTED, dayCount)
  const weekMin = Math.min(...minTemps.slice(0, listed))
  const weekMax = Math.max(...maxTemps.slice(0, listed))
  const range = weekMax - weekMin || 1

  // The day each page starts on. If they don't divide evenly, the last page backs up to stay full.
  const starts = []
  for (let i = 0; i < dayCount; i += shown) starts.push(Math.max(0, Math.min(i, dayCount - shown)))
  const pageStart = starts.reduce((a, b) => (Math.abs(b - leftDay) < Math.abs(a - leftDay) ? b : a), 0)

  const onDaysScroll = (e) => {
    const { scrollLeft, clientWidth } = e.currentTarget
    if (clientWidth) setLeftDay(Math.round(scrollLeft / clientWidth * shown))
  }
  const showFrom = (start) => {
    const el = daysRef.current
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el?.scrollTo({ left: start * el.clientWidth / shown, behavior: still ? 'auto' : 'smooth' })
  }

  const { todayStr, hourStr } = placeNow(timezone)
  const nowTemp = current?.temperature_2m
  const liveCode = liveWeatherCode(current, minutely, radarClear)
  const fallingNow = liveCode == null ? null : precipTier(liveCode) > 0

  // Each day's weather, with cloud for light rain that has no chance worth giving: a rain icon
  // beside an empty rain column looks like missing data.
  const codes = daily.weather_code.map((code, i) => {
    const pop = daily.precipitation_probability_max?.[i]
    const raining = daily.time[i] === todayStr && fallingNow
    return LIGHT_RAIN.has(code) && pop != null && pop < PRECIP_SHOW_AT && !raining ? OVERCAST : code
  })

  const infos = codes.map((code, i) => withWind(getDayInfo(code, daily.time[i] === todayStr ? null : dayRain(daily, i)), code, daily.wind_speed_10m_max?.[i], daily.wind_gusts_10m_max?.[i]))

  // Today's chance is for the hours left, not a shower that's been and gone.
  const popsLeft = (hourly?.time ?? []).flatMap((t, i) => {
    const pop = hourly.precipitation_probability?.[i]
    return t.startsWith(todayStr) && t.slice(11, 13) >= hourStr && Number.isFinite(pop) ? [pop] : []
  })

  // What's still to fall today, from this hour on. An hour's amount is stamped at its end.
  const leftToday = (key) => (hourly?.time ?? []).reduce((sum, t, i) => (
    t.startsWith(todayStr) && t.slice(11, 13) >= hourStr ? sum + (hourly[key]?.[i + 1] || 0) : sum), 0)

  // The same up to the hour its rain is over or turns to snow, which can be past midnight: the
  // day's page gives that hour, so its amount has to count to it.
  const leftUntil = (key, to) => (hourly?.time ?? []).reduce((sum, t, i) => (
    i < to && t.slice(0, 13) >= `${todayStr}T${hourStr}` ? sum + (hourly[key]?.[i + 1] || 0) : sum), 0)

  // The same for a day to come, from its midnight.
  const fellUntil = (key, date, to) => (hourly?.time ?? []).reduce((sum, t, i) => (
    i < to && t.startsWith(date) ? sum + (hourly[key]?.[i + 1] || 0) : sum), 0)

  // When each day's rain or snow falls, and how much. The list gives the chance, as the
  // hours do; the time and the amount are on the day's page. An official snow total goes first. A dry day has neither.
  const rains = daily.time.map((date, i) => {
    const today = date === todayStr
    const pop = daily.precipitation_probability_max?.[i] ?? 0
    const likely = pop >= PRECIP_SHOW_AT
    const timed = (likely && i < TIMED_DAYS && precipTier(codes[i]) > 0) || (today && fallingNow)
    const { when = null, to = null, turn = null } = (timed && wetSpan(hourly, date, today ? Number(hourStr) : null, today ? fallingNow : null)) || {}
    // The official amount, on a day still to come.
    const official = !today && date === snowDate ? snowWords : null
    // The mark goes by the day's own name, as its icon does, so the two can't disagree. An
    // official snow total is always snow, and so is snow falling now on a day that's otherwise dry.
    // A small chance on a dry day is of snow when it never gets above freezing.
    const dryDay = precipTier(codes[i]) === 0
    const snowy = SNOW_CODES.has(today && fallingNow && dryDay ? liveCode : codes[i]) || (dryDay && !(today && fallingNow) && maxTemps[i] <= 32)
    const amount = official ?? (when && i < TIMED_DAYS ? kindAmount({
      precip: today ? leftToday('precipitation') : daily.precipitation_sum?.[i],
      snow: today ? leftToday('snowfall') : daily.snowfall_sum?.[i],
    }, snowy, units) : null)
    // On a day that changes, the amount beside the first kind is only that kind's. An official
    // total is the snow's, so it stays when the snow comes first.
    const pageAmount = !today && turn && !(official && turn === 'rain')
      ? kindAmount({ precip: fellUntil('precipitation', date, to), snow: fellUntil('snowfall', date, to) }, turn === 'rain', units)
      : today && to != null
      ? kindAmount({ precip: leftUntil('precipitation', to), snow: leftUntil('snowfall', to) }, turn ? turn === 'rain' : snowy, units)
      : amount
    const popShown = today && popsLeft.length ? Math.max(...popsLeft) : pop
    const chance = popShown >= PRECIP_SHOW_AT ? `${Math.round(popShown)}%` : null
    return { when, to, turn, amount, pageAmount, official, chance, brief: official ?? chance ?? amount ?? when, Icon: official != null || snowy ? Snowflake : Droplet }
  })
  const anyWet = rains.some(r => r.brief)
  // The day column fits the longest rain entry under it, so the icons and bars line up.
  const wetChars = Math.max(0, ...rains.slice(0, listed).map(r => (r.official ?? r.chance ?? r.amount ?? '').length))

  const dayLabel = (date, i) => {
    const { when, amount, chance } = rains[i]
    const { name, sub } = dayTitle(date, todayStr)
    return [
      name, sub, infos[i].label,
      date === todayStr && Number.isFinite(nowTemp) && `now ${toTemp(nowTemp, unit)}°`,
      `high ${toTemp(maxTemps[i], unit)}°`, `low ${toTemp(minTemps[i], unit)}°`,
      chance && `${chance} chance of precipitation`, when && when[0].toLowerCase() + when.slice(1), amount,
    ].filter(Boolean).join(', ')
  }

  // One day on a phone: a row, with its low and high on either side of its bar.
  const dayRow = (date, i) => {
    const low = minTemps[i]
    const high = maxTemps[i]
    const { official, amount, chance, Icon } = rains[i]
    const wet = official ?? chance ?? amount
    const today = date === todayStr
    return (
      <button
        key={date}
        type="button"
        className="daily-row"
        onClick={() => openDay(date)}
        aria-haspopup="dialog"
        aria-label={dayLabel(date, i)}
      >
        <span className="daily-when">
          <span className="daily-day">
            {today ? 'Today' : dayTitle(date, todayStr).name.slice(0, 3)}
            {i >= DAYS_LISTED && <span className="daily-date">{Number(date.slice(8))}</span>}
          </span>
          {wet && (
            <span className="daily-precip-badge"><Icon size="1em" strokeWidth={2.4} aria-hidden="true" />{wet}</span>
          )}
        </span>
        <LandingIcon className="daily-icon" id={infos[i].icon} hat={isChristmas(date)} />
        <span className="daily-lo">{toTemp(low, unit)}°</span>
        <span className="daily-bar">
          <span className="daily-bar-span" style={{ '--at': (low - weekMin) / range, '--len': (high - low) / range }}>
            {colorCoding && barGlows(low, high, glow, frost).map(g => (
              <span key={g.id} className={`daily-glow daily-glow--${g.id}`} style={g.style} />
            ))}
            <span className="daily-pill" style={colorCoding ? { background: tempInk((low + high) / 2) } : undefined} />
            {today && Number.isFinite(nowTemp) && (
              <span className="daily-bar-now" style={{ '--now': Math.max(0, Math.min(1, (nowTemp - low) / (high - low || 1))) }} />
            )}
          </span>
        </span>
        <span className="daily-hi">{toTemp(high, unit)}°</span>
      </button>
    )
  }

  // One day on a tablet: its name, sky and rain, then its high and low at the two ends of a
  // track. The track is the scale they all share; the pill is this day's part of it.
  const dayColumn = (date, i) => {
    const info = infos[i]
    const high = toTemp(maxTemps[i], unit)
    const low = toTemp(minTemps[i], unit)
    const { brief, Icon } = rains[i]
    const { name } = dayTitle(date, todayStr)
    const today = date === todayStr
    const nowHere = today && Number.isFinite(nowTemp)
    return (
      <button
        key={date}
        type="button"
        className={`daily-col${today ? ' daily-col--today' : ''}${starts.includes(i) ? ' daily-col--stop' : ''}`}
        onClick={() => openDay(date)}
        aria-haspopup="dialog"
        aria-label={dayLabel(date, i)}
      >
        <span className="daily-day">
          {today ? name : <>{name.slice(0, 3)}<span className="daily-date">{Number(date.slice(8))}</span></>}
        </span>
        <LandingIcon className="daily-icon" id={info.icon} hat={isChristmas(date)} />
        <span className="daily-event">{dayEvent(codes[i])}</span>
        {anyWet && (
          <span className="daily-precip-badge">
            {brief && <><Icon size="1em" strokeWidth={2.4} aria-hidden="true" />{brief}</>}
          </span>
        )}
        <span className="daily-hi">{high}°</span>
        <span className="daily-track">
          <span
            className="daily-span"
            style={{ '--at': (weekMax - maxTemps[i]) / range, '--len': (maxTemps[i] - minTemps[i]) / range }}
          >
            {colorCoding && barGlows(minTemps[i], maxTemps[i], glow, frost).map(g => (
              <span key={g.id} className={`daily-glow daily-glow--${g.id}`} style={g.style} />
            ))}
            <span className="daily-pill" style={colorCoding ? { background: tempRamp(minTemps[i], maxTemps[i]) } : undefined} />
            {nowHere && (
              <span
                className="daily-now"
                style={{ '--now': Math.max(0, Math.min(1, (maxTemps[i] - nowTemp) / (maxTemps[i] - minTemps[i] || 1))) }}
              />
            )}
          </span>
        </span>
        <span className="daily-lo">{low}°</span>
      </button>
    )
  }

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
  const openRain = di !== -1 ? rains[di] : null
  const openInfo = di !== -1 ? infos[di] : null
  // "Thunderstorm, all day, 53.8 mm". A shower now on a day that's otherwise dry goes without the name.
  const openWet = di !== -1 && precipTier(codes[di]) > 0
  // Rain that turns to snow is named by what's falling first, whichever the day's own name is.
  const openEvent = di === -1 ? null
    : openRain.turn && SNOW_CODES.has(codes[di]) === (openRain.turn === 'snow') ? (openRain.turn === 'snow' ? 'Rain' : 'Snow')
    : openWet || !openRain.when ? spellEvent(hourly, expanded, codes[di], expanded === todayStr ? Number(hourStr) : null, openRain.to) : null
  const openLine = di === -1 ? '' : wetLine({ event: openEvent, when: openRain.when, amount: openRain.pageAmount, turn: openRain.turn })
  const openIdx = di !== -1 ? dayIndices(expanded) : []
  const isToday = di !== -1 && expanded === todayStr

  const openWin = di !== -1 ? dayWindow(hourly, expanded, todayStr, hourStr) : null
  // The hours on show: a whole day, or today from now on (never fewer than six).
  const ahead = isToday && openWin && openWin.label !== 'Daytime'
  const first = ahead ? openWin.start : openIdx[0] ?? 0
  const count = ahead ? openWin.end - openWin.start : openIdx.length
  const step = count <= HOURLY_ROWS ? 1 : 2
  const metrics = count ? hourMetrics(hourly, first, count, step) : []
  const metric = metrics.find(m => m.id === picked) ?? metrics[0]

  // The figures behind each reading, over the hours on show. A whole day uses the
  // forecast's own totals, so they match the list.
  let note = null
  let openPop = null
  if (metric) {
    const over = (key, from = first) => (hourly[key] ?? []).slice(from, from + count).filter(Number.isFinite)
    const most = (key) => { const v = over(key); return v.length ? Math.max(...v) : null }
    const total = (key) => { const v = over(key, first + 1); return v.length ? v.reduce((a, b) => a + b, 0) : null }
    const whole = (key) => (ahead ? null : daily[key]?.[di])
    openPop = whole('precipitation_probability_max') ?? most('precipitation_probability')
    note = dayNote(metric.id, {
      official: openRain.official,
      rainy: precipTier(codes[di]) > 0 && !SNOW_CODES.has(codes[di]),
      pop: openPop,
      precip: whole('precipitation_sum') ?? total('precipitation'),
      snow: whole('snowfall_sum') ?? total('snowfall'),
      wind: whole('wind_speed_10m_max') ?? most('wind_speed_10m'),
      gust: most('wind_gusts_10m'),
      uv: whole('uv_index_max') ?? most('uv_index'),
    }, units)
  }

  const showPop = openPop > 0 && (openPop >= PRECIP_SHOW_AT || precipTier(codes[di]) > 0)
  const title = di !== -1 ? dayTitle(expanded, todayStr) : null
  const sunrise = di !== -1 ? clockText(daily.sunrise?.[di]) : null
  const sunset = di !== -1 ? clockText(daily.sunset?.[di]) : null

  return (
    <div className="card card--daily">
      <div className="section-label">Daily forecast</div>
      {tablet ? (
        <>
          <div className="daily-days" style={{ '--shown': shown }} ref={daysRef} onScroll={onDaysScroll}>
            {daily.time.map(dayColumn)}
          </div>
          {starts.length > 1 && (
            <div className="daily-dots" role="group" aria-label="Days shown">
              {starts.map(start => (
                <button
                  key={start}
                  type="button"
                  className="daily-dot"
                  onClick={() => showFrom(start)}
                  aria-label={`${dayTitle(daily.time[start]).sub} to ${dayTitle(daily.time[start + shown - 1]).sub}`}
                  aria-current={start === pageStart ? 'true' : undefined}
                />
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="daily-list" style={{ '--wet': wetChars }}>
            {daily.time.slice(0, listed).map(dayRow)}
          </div>
          {dayCount > DAYS_LISTED && (
            <button type="button" className="daily-more" onClick={() => setAllDays(v => !v)} aria-expanded={allDays}>
              {allDays ? `Show ${DAYS_LISTED} days` : `Show ${dayCount} days`}
            </button>
          )}
        </>
      )}

      {expanded && di !== -1 && (
        <DetailCover
          variant="daily"
          closing={closing}
          title={`${title.name}, ${title.sub}`}
          barTitle={title}
          barAside={(
            <div className="day-hero">
              <span className="day-hero-sky">
                <span className="day-hero-icon"><WeatherIcon id={openInfo.icon} alt={openInfo.label} hat={isChristmas(daily.time[di])} /></span>
                {showPop && (
                  <span className="day-hero-pop" role="img" aria-label={`${Math.round(openPop)}% chance of precipitation`}>
                    {Math.round(openPop)}%
                  </span>
                )}
              </span>
              <span className="day-hero-temps">
                <span className="day-hero-hi">{toTemp(maxTemps[di], unit)}°</span>
                <span className="day-hero-lo">{toTemp(minTemps[di], unit)}°</span>
              </span>
            </div>
          )}
          onClose={dismissDay}
          bodyClass="day-cover-body"
        >
          {hoursReady && metric && (
            <div className="day-hours">
              <p className="day-wet">
                {(openWet || openRain.when) && <openRain.Icon size={16} aria-hidden="true" />}
                {openLine}
              </p>
              {metrics.length > 1 && (
                <HourMetricChips className={`day-metrics${note ? '' : ' day-metrics--bare'}`} metrics={metrics} metric={metric} onPick={setPicked} unit={unit} units={units} />
              )}
              {note && <p className="day-note" aria-live="polite">{note}</p>}
              <HourTimeline
                hourly={hourly} start={first} count={count} step={step} live={!!ahead} metric={metric}
                unit={unit} units={units} colorCoding={pageColors} skyColors={skyColors} glow={glow} frost={frost}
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
