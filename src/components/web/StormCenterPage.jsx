import { useEffect, useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowRight, BatteryCharging, CalendarClock, BriefcaseMedical, CloudRain, CloudSun, DoorClosed, Droplets, Eye,
  Flashlight, Fuel, GlassWater, Leaf, ShoppingCart, Map as MapIcon, Armchair, Backpack, Pill, Radio, RefreshCw,
  Sandwich, ShieldCheck, Shirt, Shovel, Snowflake, Sun, Sunrise, Sunset, TriangleAlert, Waves, Wind, Zap,
} from 'lucide-react'
import { AlertModal } from '../WeatherAlerts'
import { AlertAreaMap } from '../AlertAreaMapLazy'
import { PrecipNowcast } from '../PrecipNowcast'
import { WeatherIcon } from '../WeatherIcon'
import { WeatherRadar } from '../WeatherRadarLazy'
import { UpdatedText } from '../CurrentWeather'
import { SourceNote } from '../SourceNote'
import { resolveStyle } from '../../utils/alertStyle'
import { getAQIInfo, isSnowing } from '../../utils/conditions'
import {
  activeAlerts, alertFacts, alertTier, analyzeStorm, HAZARDS, isStormAlert, outlookName, outlookNote,
  stormOutlook, stormPhases, stormPrecip, stormTint, whenText,
} from '../../utils/stormCenter'
import { stormLevel, stormNote, STORM_KIND_NAME } from '../../utils/stormRisk'
import { preparedness } from '../../utils/preparedness'
import { alertAgency } from '../../utils/worldAlerts'
import { getUVLabel, getWeatherInfo, getWindDirection, liveWeatherCode, SNOW_CODES, toTemp } from '../../utils/weatherCodes'
import { formatPrecip, formatVisibility, formatWind, snowText, unitSuffix, unitText } from '../../utils/units'
import { formatMinutes, isoMinutes } from '../../utils/sunTimes'
import { currentHourIndex, hourLabel, localNow, METERS_PER_MILE, naiveMinutes, weekdayLabel } from './webData'
import './StormCenter.css'

const LEVEL_COLORS = ['#8a8f98', '#9cc97a', '#e7c449', '#ec9346', '#ec5f56']

const HAZARD_META = {
  thunder: { name: 'Lightning', Icon: Zap },
  rain:    { name: 'Rain and flooding', Icon: CloudRain },
  wind:    { name: 'Wind', Icon: Wind },
  snow:    { name: 'Snow and ice', Icon: Snowflake },
}

const PREP_ICONS = {
  shelter: DoorClosed, alerts: Radio, charge: BatteryCharging, flashlight: Flashlight, firstaid: BriefcaseMedical,
  water: GlassWater, groceries: ShoppingCart, food: Sandwich, meds: Pill, outdoor: Armchair, route: Waves, gobag: Backpack, fuel: Fuel,
  shovel: Shovel, warm: Shirt, cool: Sun,
}

const TIER_NAME = ['Warning', 'Watch', 'Advisory', 'Statement']

// Re-renders every `ms`.
function useClock(ms) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

// "45 min", "2h 10m", "1 day 3h".
function spanText(ms) {
  const mins = Math.max(0, Math.round(ms / 60000))
  if (mins < 60) return `${Math.max(1, mins)} min`
  const h = Math.floor(mins / 60)
  if (h < 24) return `${h}h ${String(mins % 60).padStart(2, '0')}m`
  const d = Math.floor(h / 24)
  return `${d} ${d === 1 ? 'day' : 'days'} ${h % 24}h`
}

function alertTime(iso, timezone) {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(+d)) return null
  const tz = timezone ? { timeZone: timezone } : {}
  const day = (x) => x.toLocaleDateString('en-CA', tz)
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', ...tz })
  return day(d) === day(new Date()) ? time : `${d.toLocaleDateString('en-US', { weekday: 'short', ...tz })} ${time}`
}

function Countdown({ to }) {
  const now = useClock(1000)
  const ms = Math.max(0, to - now)
  const s = Math.floor(ms / 1000)
  const pad = (n) => String(n).padStart(2, '0')
  const h = Math.floor(s / 3600)
  const text = h >= 24
    ? `${Math.floor(h / 24)}d ${pad(h % 24)}h`
    : `${pad(h)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
  return <span className="sc-countdown" role="timer" aria-label={spanText(ms)}>{text}</span>
}

// Five steps, filled up to the level.
function RiskMeter({ index }) {
  return (
    <span className="sc-meter" aria-hidden="true">
      {LEVEL_COLORS.map((_, i) => (
        <span key={i} style={i <= index ? { background: LEVEL_COLORS[index] } : undefined} />
      ))}
    </span>
  )
}

function Backdrop({ tint, inline = false }) {
  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.storm = ''
    root.style.setProperty('--sc-tint', tint)
    return () => {
      delete root.dataset.storm
      root.style.removeProperty('--sc-tint')
    }
  }, [tint])

  const backdrop = <div className="sc-backdrop" aria-hidden="true" />
  return inline ? backdrop : createPortal(backdrop, document.body)
}

// The one time that matters most: the storm's arrival, or the lead alert starting or ending.
function keyClock(storm, clock, timezone, arrival) {
  if (arrival) return { label: 'Arrives in', at: arrival.at, sub: arrival.text, color: 'var(--sc-tint)' }
  const top = storm.leadAlert
  const startIso = top && (top.properties.onset ?? top.properties.effective)
  const endIso = top && (top.properties.ends ?? top.properties.expires)
  if (!endIso) return null
  const pending = startIso && +new Date(startIso) > clock
  return {
    label: pending ? 'Alert begins in' : 'Alert ends in',
    at: +new Date(pending ? startIso : endIso),
    sub: pending ? `Starts ${alertTime(startIso, timezone)}` : `Until ${alertTime(endIso, timezone)}`,
    color: resolveStyle(top.properties).color,
  }
}

// When the risk drops back to Minimal.
function calmLabel(storm) {
  const { calmIdx, hours } = storm
  if (calmIdx === 'quiet') return 'All day'
  if (calmIdx == null) return 'Not in the next day'
  return calmIdx === 0 ? 'Now' : hourLabel(hours[calmIdx].time)
}

// Visibility in words that fit a storm, where "fog" would mislead in snow or rain.
function visibilityLabel(miles) {
  if (miles < 0.25) return 'Near zero'
  if (miles < 1) return 'Poor'
  if (miles < 3) return 'Reduced'
  if (miles < 6) return 'Fair'
  return 'Good'
}

// The next sunrise or sunset still to come, on the place's own clock.
function nextSun(daily, nowIso) {
  for (let d = 0; d < (daily.time?.length ?? 0); d++) {
    for (const [kind, iso] of [['rise', daily.sunrise?.[d]], ['set', daily.sunset?.[d]]]) {
      if (iso && iso > nowIso) return { kind, iso }
    }
  }
  return null
}

function LiveBadge({ ahead }) {
  return ahead ? (
    <span className="sc-live sc-live--ahead"><CalendarClock size={13} aria-hidden="true" />Storm ahead</span>
  ) : (
    <span className="sc-live"><span className="sc-live-dot" aria-hidden="true" />Live</span>
  )
}

function AlertBanner({ alert, others, timezone, clock, onRead }) {
  const p = alert.properties
  const color = resolveStyle(p).color
  const startIso = p.onset ?? p.effective
  const endIso = p.ends ?? p.expires
  const pending = startIso && +new Date(startIso) > clock
  const when = pending
    ? `Starts ${alertTime(startIso, timezone)}${endIso ? `, until ${alertTime(endIso, timezone)}` : ''}`
    : endIso ? `In effect until ${alertTime(endIso, timezone)}` : 'In effect now'
  return (
    <section className="sc-banner" style={{ '--alert': color }} aria-label="Alert in effect">
      <TriangleAlert size={22} className="sc-banner-icon" aria-hidden="true" />
      <div className="sc-banner-text">
        <h2 className="sc-banner-title">{p.event}</h2>
        <p className="sc-banner-when">
          {when}
          {p.senderName && <span className="sc-banner-from"> · {p.senderName}</span>}
        </p>
        {others.length > 0 && (
          <p className="sc-banner-also">Also in effect: {others.map((a) => a.properties.event).join(', ')}</p>
        )}
      </div>
      <button type="button" className="sc-banner-btn" onClick={() => onRead(alert.id)}>
        Read the alert
      </button>
    </section>
  )
}

// 270 degrees of tick marks, lit up to the score in each band's colour.
function ThreatDial({ score, level, caption = 'Threat level' }) {
  const N = 45
  const CX = 130, R1 = 100, R2 = 118
  const lit = Math.round((Math.min(100, Math.max(0, score)) / 100) * N)
  const ticks = Array.from({ length: N }, (_, i) => {
    // From the lower left (225°) clockwise round to the lower right (-45°).
    const deg = 225 - (i / (N - 1)) * 270
    const rad = (deg * Math.PI) / 180
    const c = Math.cos(rad), s = Math.sin(rad)
    const band = Math.min(4, Math.floor((i / N) * 5))
    return {
      x1: CX + R1 * c, y1: CX - R1 * s, x2: CX + R2 * c, y2: CX - R2 * s,
      on: i < lit, color: LEVEL_COLORS[band],
    }
  })
  return (
    <div className="sc-dial" role="img" aria-label={`${caption} ${level.label}, ${Math.round(score)} out of 100`}>
      <svg viewBox="0 0 260 260" aria-hidden="true">
        {ticks.map((t, i) => (
          <line
            key={i}
            x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2}
            className={`sc-dial-tick${t.on ? ' is-on' : ''}`}
            style={t.on ? { stroke: t.color, '--d': `${i * 14}ms` } : undefined}
          />
        ))}
      </svg>
      <div className="sc-dial-read">
        <span className="sc-dial-score">{Math.round(score)}</span>
        <span className="sc-dial-level" style={{ color: LEVEL_COLORS[level.index] }}>{level.label}</span>
        <span className="sc-dial-cap">{caption}</span>
      </div>
    </div>
  )
}

function PlaceActions({ lastUpdated, loading, onRefresh, onClose }) {
  return (
    <div className="sc-actions">
      <span className="sc-updated">
        <UpdatedText date={lastUpdated} />
        <button
          type="button"
          className={`sc-refresh${loading ? ' is-spinning' : ''}`}
          onClick={onRefresh}
          disabled={loading}
          aria-label="Refresh weather"
          title="Refresh"
        >
          <RefreshCw size={14} />
        </button>
      </span>
      {onClose && (
        <button type="button" className="sc-forecast-btn" onClick={onClose} title="Leave Storm Center and show the regular forecast">
          <CloudSun size={15} aria-hidden="true" />
          Regular forecast
        </button>
      )}
    </div>
  )
}

function Hero({ place, title, note, storm, actions, ahead, dialScore, dialLevel }) {
  return (
    <header className="sc-hero">
      <div className="sc-hero-text">
        <p className="sc-kicker">
          <LiveBadge ahead={ahead} />
          <span className="sc-place">{place}</span>
        </p>
        <h1 className="sc-title">{title}</h1>
        <p className="sc-note">{note}</p>
        <PlaceActions {...actions} />
      </div>
      <ThreatDial score={dialScore ?? storm.threat.score} level={dialLevel ?? storm.threat.level} caption={ahead ? 'Expected peak' : 'Threat level'} />
    </header>
  )
}

function Facts({ storm, weather, info, unit, units, clock, arrival }) {
  const { current, timezone } = weather
  const key = keyClock(storm, clock, timezone, arrival)
  const quiet = storm.calmIdx === 'quiet'
  const gust = current.wind_gusts_10m
  const wintry = (storm.now?.hazard.snow ?? 0) > 0 || SNOW_CODES.has(storm.now?.code)

  return (
    <dl className="sc-facts-row" aria-label="Conditions now">
      <div>
        <dt>Now</dt>
        <dd className="sc-fact-now">
          <span className="sc-fact-icon"><WeatherIcon id={info.icon} alt="" /></span>
          {toTemp(current.temperature_2m, unit)}°
        </dd>
        <dd className="sc-fact-sub">{info.label}</dd>
      </div>
      <div>
        <dt>Wind</dt>
        <dd>{formatWind(current.wind_speed_10m, units)}</dd>
        <dd className="sc-fact-sub">
          {gust != null ? `Gusts ${formatWind(gust, units)}` : ''}
          {current.wind_direction_10m != null && `${gust != null ? ', ' : ''}from ${getWindDirection(current.wind_direction_10m)}`}
        </dd>
      </div>
      <div>
        <dt>{wintry ? 'Snow chance' : 'Rain chance'}</dt>
        <dd>{storm.now?.pop != null ? `${Math.round(storm.now.pop)}%` : '-'}</dd>
        <dd className="sc-fact-sub">
          {wintry
            ? (storm.detail.snowTotal >= 0.1 ? `${snowText(storm.detail.snowTotal, units)} in the next day` : 'This hour')
            : storm.detail.rainToday >= 0.01 ? `${formatPrecip(storm.detail.rainToday, units)} expected today` : 'This hour'}
        </dd>
      </div>
      {key ? (
        <div className="sc-fact-clock" style={{ '--alert': key.color }}>
          <dt>{key.label}</dt>
          <dd><Countdown to={key.at} /></dd>
          <dd className="sc-fact-sub">{key.sub}</dd>
        </div>
      ) : (
        <div>
          <dt>Peak threat</dt>
          <dd>{quiet ? 'None' : storm.peakIdx === 0 ? 'Now' : hourLabel(storm.peak.time)}</dd>
          <dd className="sc-fact-sub">{quiet ? 'Nothing stormy ahead' : `${storm.peak.level.label} risk`}</dd>
        </div>
      )}
    </dl>
  )
}

// ── Desktop only ──

// Where and when, with the place actions on the right.
function DeskBar({ ahead, place, timezone, actions }) {
  const date = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: timezone })
  return (
    <header className="sc-bar">
      <p className="sc-kicker">
        <LiveBadge ahead={ahead} />
        <span className="sc-place">{place}</span>
        <span className="sc-date">{date}</span>
      </p>
      <PlaceActions {...actions} />
    </header>
  )
}

// The headline, what it means, and the three times to know: the countdown, the peak, and when it calms down.
function DeskSummary({ title, note, storm, clock, timezone, arrival, ahead, dialScore, dialLevel }) {
  const key = keyClock(storm, clock, timezone, arrival)
  const { now, peak, peakIdx } = storm
  const quiet = storm.calmIdx === 'quiet'
  return (
    <section className="sc-top" aria-label="Storm summary">
      <div className="sc-top-text">
        <h1 className="sc-title">{title}</h1>
        <p className="sc-note">{note}</p>
        <dl className="sc-keys">
          {key ? (
            <div className="sc-key sc-key--clock" style={{ '--alert': key.color }}>
              <dt>{key.label}</dt>
              <dd><Countdown to={key.at} /></dd>
              <dd className="sc-key-sub">{key.sub}</dd>
            </div>
          ) : (
            <div className="sc-key">
              <dt>Right now</dt>
              <dd style={{ color: LEVEL_COLORS[now?.level.index ?? 0] }}>{now?.level.label ?? '-'}</dd>
              <dd className="sc-key-sub">{now?.kind ? STORM_KIND_NAME[now.kind] : 'Calm'}</dd>
            </div>
          )}
          <div className="sc-key">
            <dt>Peak threat</dt>
            <dd style={quiet ? undefined : { color: LEVEL_COLORS[peak.level.index] }}>
              {quiet ? 'None' : peakIdx === 0 ? 'Now' : hourLabel(peak.time)}
            </dd>
            <dd className="sc-key-sub">{quiet ? 'Nothing stormy ahead' : `${peak.level.label} risk`}</dd>
          </div>
          <div className="sc-key">
            <dt>Calm by</dt>
            <dd>{calmLabel(storm)}</dd>
            <dd className="sc-key-sub">{quiet ? 'Minimal risk' : 'Risk back to Minimal'}</dd>
          </div>
        </dl>
      </div>
      <ThreatDial score={dialScore} level={dialLevel} caption={ahead ? 'Expected peak' : 'Threat level'} />
    </section>
  )
}

// Everything the regular Home page shows about right now, in one card.
function NowPanel({ storm, weather, info, unit, units, airQuality, nowIso }) {
  const { current, daily } = weather
  const temp = current.temperature_2m
  const feels = current.apparent_temperature
  const hi = daily.temperature_2m_max?.[0]
  const lo = daily.temperature_2m_min?.[0]
  // Name the feels-like reading for what it is once it parts from the thermometer.
  const feelsName = feels != null && temp != null && temp - feels >= 3 && temp <= 50 ? 'Wind chill'
    : feels != null && temp != null && feels - temp >= 3 && temp >= 80 ? 'Heat index'
    : 'Feels like'
  const gust = current.wind_gusts_10m
  const wintry = (storm.now?.hazard.snow ?? 0) > 0 || SNOW_CODES.has(storm.now?.code)
  const visMi = current.visibility != null ? current.visibility / METERS_PER_MILE : null
  const aqi = airQuality?.us_aqi
  const sun = nextSun(daily, nowIso)
  const uv = getUVLabel(current.uv_index ?? 0)

  const stats = [
    {
      id: 'wind', Icon: Wind, label: 'Wind',
      value: formatWind(current.wind_speed_10m, units),
      sub: [gust != null && `Gusts ${formatWind(gust, units)}`, current.wind_direction_10m != null && `from ${getWindDirection(current.wind_direction_10m)}`]
        .filter(Boolean).join(', '),
      // 40 mph is gusty enough to notice, 58 is severe-thunderstorm strength.
      color: gust >= 58 ? 'var(--cond-red)' : gust >= 40 ? 'var(--cond-orange)' : null,
    },
    {
      id: 'precip', Icon: wintry ? Snowflake : CloudRain, label: wintry ? 'Snow chance' : 'Rain chance',
      value: storm.now?.pop != null ? `${Math.round(storm.now.pop)}%` : '-',
      sub: wintry
        ? (storm.detail.snowTotal >= 0.1 ? `${snowText(storm.detail.snowTotal, units)} in the next day` : 'This hour')
        : storm.detail.rainToday >= 0.01 ? `${formatPrecip(storm.detail.rainToday, units)} expected today` : 'This hour',
    },
    {
      id: 'humidity', Icon: Droplets, label: 'Humidity',
      value: current.relative_humidity_2m != null ? `${Math.round(current.relative_humidity_2m)}%` : '-',
      sub: current.dew_point_2m != null ? `Dew point ${toTemp(current.dew_point_2m, unit)}°` : '',
    },
    {
      id: 'vis', Icon: Eye, label: 'Visibility',
      value: formatVisibility(current.visibility, units),
      sub: visMi != null ? visibilityLabel(visMi) : '',
      color: visMi != null && visMi < 1 ? 'var(--cond-orange)' : null,
    },
    aqi != null ? {
      id: 'aqi', Icon: Leaf, label: 'Air quality',
      value: Math.round(aqi),
      sub: getAQIInfo(aqi).label,
      color: aqi > 100 ? getAQIInfo(aqi).color : null,
    } : {
      id: 'uv', Icon: Sun, label: 'UV index',
      value: Math.round(current.uv_index ?? 0),
      sub: uv.label,
    },
    sun && {
      id: 'sun', Icon: sun.kind === 'rise' ? Sunrise : Sunset, label: sun.kind === 'rise' ? 'Sunrise' : 'Sunset',
      value: formatMinutes(isoMinutes(sun.iso)),
      sub: `in ${spanText((naiveMinutes(sun.iso) - naiveMinutes(nowIso)) * 60000)}`,
    },
  ].filter(Boolean)

  return (
    <section className="sc-now" aria-labelledby="sc-now-title">
      <h2 id="sc-now-title" className="sc-now-title">Right now</h2>
      <div className="sc-now-main">
        <span className="sc-now-icon"><WeatherIcon id={info.icon} alt="" /></span>
        <div className="sc-now-read">
          <span className="sc-now-temp">{toTemp(temp, unit)}°</span>
          <span className="sc-now-cond">{info.label}</span>
        </div>
        <dl className="sc-now-day">
          <div>
            <dt>{feelsName}</dt>
            <dd className={feelsName !== 'Feels like' ? 'is-marked' : undefined}>{feels != null ? `${toTemp(feels, unit)}°` : '-'}</dd>
          </div>
          {hi != null && lo != null && (
            <div>
              <dt>High / Low</dt>
              <dd>{toTemp(hi, unit)}° <span className="sc-now-sep">/</span> {toTemp(lo, unit)}°</dd>
            </div>
          )}
        </dl>
      </div>
      <dl className="sc-now-stats">
        {stats.map(({ id, Icon, label, value, sub, color }) => (
          <div key={id} className="sc-now-stat">
            <dt><Icon size={14} aria-hidden="true" />{label}</dt>
            <dd style={color ? { color } : undefined}>{value}</dd>
            {sub && <dd className="sc-now-sub" title={sub}>{sub}</dd>}
          </div>
        ))}
      </dl>
    </section>
  )
}

const HEAVY_CODES = new Set([95, 96, 99])

// The week ahead, with the stormy days picked out.
function DayForecast({ weather, unit, units, onOpen }) {
  const { daily, timezone } = weather
  const days = daily.time ?? []
  const lows = (daily.temperature_2m_min ?? []).filter(Number.isFinite)
  const highs = (daily.temperature_2m_max ?? []).filter(Number.isFinite)
  if (!days.length || !lows.length || !highs.length) return null
  const min = Math.min(...lows)
  const span = Math.max(...highs) - min || 1
  const pos = (f) => Math.min(100, Math.max(0, ((f - min) / span) * 100))

  return (
    <Section
      id="sc-days"
      title={`Next ${days.length} days`}
      aside={onOpen && (
        <button type="button" className="sc-link" onClick={onOpen}>
          Full week
          <ArrowRight size={14} aria-hidden="true" />
        </button>
      )}
    >
      <ul className="sc-days">
        {days.map((date, i) => {
          const code = daily.weather_code?.[i]
          const info = getWeatherInfo(code, false)
          const lo = daily.temperature_2m_min?.[i]
          const hi = daily.temperature_2m_max?.[i]
          const snow = daily.snowfall_sum?.[i] ?? 0
          const rain = daily.precipitation_sum?.[i] ?? 0
          const pop = daily.precipitation_probability_max?.[i] ?? 0
          const heavy = snow >= 1 || rain >= 0.5 || HEAVY_CODES.has(code)
          const name = i === 0 ? 'Today' : weekdayLabel(date, timezone)
          const amount = snow >= 0.1 ? snowText(snow, units) : pop >= 10 ? `${Math.round(pop)}%` : ''
          const left = Number.isFinite(lo) ? pos(lo) : 0
          const width = Number.isFinite(hi) ? Math.max(pos(hi) - left, 3) : 0
          return (
            <li
              key={date}
              className={`sc-day${heavy ? ' is-heavy' : ''}${i === 0 ? ' is-today' : ''}`}
              title={info.label}
              aria-label={`${name}: ${info.label}, high ${toTemp(hi, unit)}°, low ${toTemp(lo, unit)}°${
                snow >= 0.1 ? `, ${snowText(snow, units)} of snow` : pop >= 10 ? `, ${Math.round(pop)}% chance of precipitation` : ''}`}
            >
              <span className="sc-day-name" aria-hidden="true">{name}</span>
              <span className="sc-day-icon" aria-hidden="true"><WeatherIcon id={info.icon} alt="" /></span>
              <span className="sc-day-amt" aria-hidden="true">
                {amount && <>{snow >= 0.1 ? <Snowflake size={12} /> : <Droplets size={12} />}{amount}</>}
              </span>
              <span className="sc-day-lo" aria-hidden="true">{toTemp(lo, unit)}°</span>
              <span className="sc-day-track" aria-hidden="true">
                <span className="sc-day-bar" style={{ left: `${left}%`, width: `${width}%` }} />
              </span>
              <span className="sc-day-hi" aria-hidden="true">{toTemp(hi, unit)}°</span>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

function stormWindow({ outlook, alerts, clock, timezone }) {
  const nowIso = localNow(timezone)
  const at = (iso) => clock + (naiveMinutes(iso) - naiveMinutes(nowIso)) * 60000
  const outlookEnd = outlook ? (outlook.endTime ?? outlook.lastTime) : null

  const warning = alerts.find((a) => isStormAlert(a) && alertTier(a.properties) === 0)
  const p = warning?.properties
  const startIso = p && (p.onset ?? p.effective ?? p.sent)
  const endIso = p && (p.ends ?? p.expires)
  const start = startIso ? +new Date(startIso) : NaN
  const alertEnd = endIso ? +new Date(endIso) : NaN
  // No end on the alert: the forecast's end of the storm stands in.
  const end = Number.isFinite(alertEnd) ? alertEnd : outlookEnd ? at(outlookEnd) : NaN
  if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
    return {
      name: p.event,
      // The alert that set the window, so it isn't listed again under it.
      alert: warning,
      start,
      end,
      openEnded: !Number.isFinite(alertEnd) && !outlook?.endTime,
    }
  }

  if (!outlook) return null
  return {
    name: outlookName(outlook),
    alert: null,
    start: at(outlook.beganTime ?? outlook.startTime),
    end: at(outlookEnd),
    openEnded: !outlook.endTime,
  }
}

const PHASE_META = {
  thunder: { name: 'Thunderstorms', Icon: Zap, color: '#ffc533' },
  snow: { name: 'Snow', Icon: Snowflake, color: '#cfe6fb' },
  ice: { name: 'Freezing rain', Icon: CloudRain, color: '#c59cff' },
  rain: { name: 'Rain', Icon: CloudRain, color: '#5fb2ff' },
  wind: { name: 'Strong winds', Icon: Wind, color: '#8fd6c4' },
}

function clockParts(ms, timezone) {
  const d = new Date(ms)
  const tz = timezone ? { timeZone: timezone } : {}
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', ...tz }).replace(':00 ', ' ')
  const dayNo = (x) => Math.round(Date.parse(`${x.toLocaleDateString('en-CA', tz)}T00:00:00Z`) / 86400000)
  const diff = dayNo(d) - dayNo(new Date())
  const day = diff === 0 ? '' : diff === -1 ? 'Yesterday' : diff === 1 ? 'Tomorrow'
    : d.toLocaleDateString('en-US', { weekday: 'short', ...tz })
  return { day, time }
}

// "3 AM", "Yesterday 3:40 AM", "Sat 3 AM".
function clockAt(ms, timezone) {
  const { day, time } = clockParts(ms, timezone)
  return day ? `${day} ${time}` : time
}

// The same, inside a sentence: "today 1 PM", "yesterday 5 AM", "Sat 3 AM".
function clockIn(ms, timezone) {
  const { day, time } = clockParts(ms, timezone)
  return `${day ? day.replace(/^(Yesterday|Tomorrow)$/, (m) => m.toLowerCase()) : 'today'} ${time}`
}

function phaseWhen(spans, w, clock, timezone) {
  const one = (s) => {
    const end = clockAt(s.to, timezone)
    if (s.from <= clock && clock < s.to) return `Now until ${end}`
    if (s.to >= w.end && w.openEnded) return `From ${clockAt(s.from, timezone)}`
    const a = clockParts(s.from, timezone)
    const b = clockParts(s.to, timezone)
    if (a.day === b.day) {
      const sameHalf = a.time.slice(-2) === b.time.slice(-2)
      const from = sameHalf ? a.time.slice(0, -3) : a.time
      return `${a.day ? `${a.day} ` : ''}${from} to ${b.time}`
    }
    return `${clockAt(s.from, timezone)} to ${end}`
  }
  const shown = spans.slice(0, 2).map(one).join(', ')
  return spans.length > 2 ? `${shown}, and later` : shown
}

function StormPhases({ phases, window: w, clock, timezone }) {
  if (!phases.length) return null
  return (
    <ul className="sc-phases" aria-label="What happens when">
      {phases.map((lane) => {
        const meta = lane.kind === 'alert'
          ? { name: lane.alert.properties.event, Icon: TriangleAlert, color: resolveStyle(lane.alert.properties).color }
          : PHASE_META[lane.id]
        const now = lane.spans.some((s) => s.from <= clock && clock < s.to)
        const { Icon } = meta
        return (
          <li key={lane.id} className={`sc-phase${now ? ' is-now' : ''}`} style={{ '--phase': meta.color }}>
            <span className="sc-phase-name"><Icon size={14} aria-hidden="true" />{meta.name}</span>
            <span className="sc-phase-when">{phaseWhen(lane.spans, w, clock, timezone)}</span>
          </li>
        )
      })}
    </ul>
  )
}

function StormProgress({ storm: w, clock, phases = [], timezone }) {
  const frac = Math.min(1, Math.max(0, (clock - w.start) / (w.end - w.start)))
  const pct = Math.round(frac * 100)
  const before = clock < w.start
  const status = before ? `Starts in ${spanText(w.start - clock)}`
    : clock >= w.end ? (w.openEnded ? 'Still going' : 'Wrapping up')
    : w.openEnded ? 'Under way'
    : `Ends in ${spanText(w.end - clock)}`

  return (
    <section className="sc-progress" aria-label="Storm progress">
      <div className="sc-progress-head">
        <span className="sc-progress-name">{w.name}</span>
        <span className="sc-progress-status">{status}</span>
      </div>
      <div
        className="sc-progress-track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={status}
      >
        <span className="sc-progress-fill" style={{ width: `${frac * 100}%` }} />
        {frac > 0 && frac < 1 && <span className="sc-progress-now" style={{ left: `${frac * 100}%` }} aria-hidden="true" />}
      </div>
      <div className="sc-progress-ends">
        <span>{before ? 'Starts' : 'Began'} {clockIn(w.start, timezone)}</span>
        <span>{w.openEnded ? 'Lasts past the next 3 days' : `Ends ${clockIn(w.end, timezone)}`}</span>
      </div>
      <StormPhases phases={phases} window={w} clock={clock} timezone={timezone} />
    </section>
  )
}

// How much rain and snow the whole storm is expected to bring.
function StormTotals({ precip, window: w, clock, units }) {
  const totals = [
    precip.rain && { id: 'rain', name: 'Rain', Icon: CloudRain, fmt: (x) => formatPrecip(x, units), ...precip.rain },
    precip.snow && { id: 'snow', name: 'Snow', Icon: Snowflake, fmt: (x) => snowText(x, units), ...precip.snow },
  ].filter(Boolean)
  if (!totals.length) return null
  return (
    <section className="sc-accum" aria-label="Rain and snow expected this storm">
      <div className="sc-totals">
        {totals.map((t) => {
          const left = Math.max(0, t.total - t.fallen)
          const status = clock < w.start ? 'Expected over the whole storm'
            : clock >= w.end ? (w.openEnded ? 'And possibly more after that' : 'All of it has fallen')
            : t.fmt(left) === t.fmt(0) ? 'Nearly all of it has fallen'
            : `About ${t.fmt(left)} still to come`
          const { Icon } = t
          return (
            <div key={t.id} className={`sc-total sc-total--${t.id}`}>
              <span className="sc-total-kind"><Icon size={15} aria-hidden="true" />{t.name} this storm</span>
              <span className="sc-total-amount">
                {w.openEnded && <span className="sc-total-pre">At least </span>}
                <strong>{t.fmt(t.total)}</strong>
              </span>
              <span className="sc-total-status">{status}</span>
            </div>
          )
        })}
      </div>
      <p className="sc-accum-note">Estimated from the forecast model&apos;s hourly amounts.</p>
    </section>
  )
}

function Section({ id, title, aside, className = '', children }) {
  return (
    <section className={`sc-section${className ? ` ${className}` : ''}`} aria-labelledby={id}>
      <header className="sc-section-head">
        <h2 id={id}>{title}</h2>
        {aside != null && <span className="sc-section-aside">{aside}</span>}
      </header>
      {children}
    </section>
  )
}

function RadarSection({ location, weather, radarMode, radarSource, weatherAnimations, onOpenRadar, mobile }) {
  return (
    <Section id="sc-radar-title" title="Radar" className="sc-radar">
      <div className="sc-radar-frame">
        <WeatherRadar
          location={location}
          timezone={weather.timezone}
          mode={radarMode}
          source={radarSource}
          rainFx={weatherAnimations}
          snow={isSnowing(weather.current)}
          onOpen={mobile ? null : onOpenRadar}
        />
      </div>
    </Section>
  )
}

// A smooth line through the points (Catmull-Rom as cubic Béziers).
function smoothPath(pts) {
  if (pts.length < 2) return ''
  let d = `M ${pts[0][0]} ${pts[0][1]}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]
    d += ` C ${c1[0].toFixed(1)} ${c1[1].toFixed(1)}, ${c2[0].toFixed(1)} ${c2[1].toFixed(1)}, ${p2[0]} ${p2[1]}`
  }
  return d
}

function Timeline({ storm, stats = true }) {
  const { hours, peak, peakIdx, calmIdx, now } = storm
  if (hours.length < 2) return null
  const W = 1000, H = 200
  const quiet = calmIdx === 'quiet'
  const x = (k) => (k / (hours.length - 1)) * W
  const y = (s) => H - Math.max(2, Math.min(100, s)) * (H / 100) * 0.92
  const pts = hours.map((h, k) => [+x(k).toFixed(1), +y(h.score).toFixed(1)])
  const line = smoothPath(pts)
  const area = `${line} L ${W} ${H} L 0 ${H} Z`
  const kindName = (k) => (k ? STORM_KIND_NAME[k].toLowerCase() : 'calm')

  return (
    <Section id="sc-timeline" title="24-hour threat timeline" aside="Storm risk by hour">
      <div className="sc-chart">
        <div className="sc-chart-plot">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="sc-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" style={{ stopColor: 'var(--sc-tint)', stopOpacity: 0.4 }} />
                <stop offset="100%" style={{ stopColor: 'var(--sc-tint)', stopOpacity: 0 }} />
              </linearGradient>
            </defs>
            {[20, 40, 60, 80].map((s) => (
              <line key={s} className="sc-chart-band" x1="0" x2={W} y1={y(s)} y2={y(s)} vectorEffect="non-scaling-stroke" />
            ))}
            <path d={area} fill="url(#sc-area)" />
            <path className="sc-chart-line" d={line} vectorEffect="non-scaling-stroke" />
          </svg>
          <span className="sc-chart-now" aria-hidden="true">Now</span>
          {!quiet && (
            <span
              className={`sc-chart-peak${peakIdx <= 3 ? ' is-start' : peakIdx >= hours.length - 4 ? ' is-end' : ''}`}
              style={{ left: `${(x(peakIdx) / W) * 100}%`, top: `${(y(peak.score) / H) * 100}%`, '--lvl': LEVEL_COLORS[peak.level.index] }}
              aria-hidden="true"
            >
              <span className="sc-chart-peak-tag">Peak {peakIdx === 0 ? 'now' : hourLabel(peak.time)}</span>
            </span>
          )}
        </div>
        <ol className="sc-heat" aria-label="Storm risk for each of the next 24 hours">
          {hours.map((h, k) => (
            <li
              key={h.time}
              style={{ background: LEVEL_COLORS[h.level.index], opacity: h.level.index === 0 ? 0.3 : 1 }}
              title={`${k === 0 ? 'Now' : hourLabel(h.time)}: ${h.level.label}${h.kind ? `, ${kindName(h.kind)}` : ''}`}
              aria-label={`${k === 0 ? 'Now' : hourLabel(h.time)}: ${h.level.label}`}
            />
          ))}
        </ol>
        <div className="sc-hours" aria-hidden="true">
          {hours.map((h, k) => (
            <span key={h.time}>{k % 6 === 0 ? (k === 0 ? 'Now' : hourLabel(h.time)) : ''}</span>
          ))}
        </div>
      </div>

      {stats && <dl className="sc-stats">
        <div>
          <dt>Right now</dt>
          <dd style={{ color: LEVEL_COLORS[now.level.index] }}>{now.level.label}</dd>
          <dd className="sc-stats-sub">{now.kind ? STORM_KIND_NAME[now.kind] : 'Calm'}</dd>
        </div>
        <div>
          <dt>Peak</dt>
          <dd style={quiet ? undefined : { color: LEVEL_COLORS[peak.level.index] }}>{quiet ? 'None' : peak.level.label}</dd>
          <dd className="sc-stats-sub">
            {quiet ? 'Nothing stormy ahead' : `${peakIdx === 0 ? 'Now' : hourLabel(peak.time)}, ${kindName(peak.kind)}`}
          </dd>
        </div>
        <div>
          <dt>Calm by</dt>
          <dd>{calmLabel(storm)}</dd>
          <dd className="sc-stats-sub">{quiet ? 'Minimal risk' : 'Risk back to Minimal'}</dd>
        </div>
      </dl>}
    </Section>
  )
}

const SNOW_IMPACT = [
  'barely enough to notice here',
  'light for this area',
  'enough to slow travel here',
  'heavy for this area',
  'extreme for this area',
]

function hazardDetail(id, storm, units) {
  const { detail, hours } = storm
  const at = (k) => (k <= 0 ? 'now' : `around ${hourLabel(hours[k].time)}`)
  switch (id) {
    case 'thunder':
      if (detail.thunderAt >= 0) return `Thunder is in the forecast ${at(detail.thunderAt)}.`
      if (detail.capeMax >= 300) return 'The air is unstable enough for storms to form.'
      return 'No thunder expected.'
    case 'rain':
      if (detail.rainToday >= 0.01) return `${formatPrecip(detail.rainToday, units)} of rain expected today.`
      if (detail.popMax >= 10) return `Up to a ${Math.round(detail.popMax)}% chance of rain.`
      return 'Staying dry.'
    case 'wind':
      if (detail.gustMax >= 20) return `Gusts up to ${formatWind(detail.gustMax, units)} ${at(detail.gustAt)}.`
      return 'Light winds.'
    default:
      if (detail.snowTotal >= 0.1) {
        return `${snowText(detail.snowTotal, units)} of snow in the next 24 hours, ${SNOW_IMPACT[detail.snowDay.index]}.`
      }
      if (detail.freezing) return 'An icy mix is possible.'
      return 'No snow or ice expected.'
  }
}

function Hazards({ storm, units }) {
  return (
    <Section id="sc-hazards" title="What to expect" aside="Next 12 hours">
      <ul className="sc-hazards">
        {HAZARDS.map((id) => {
          const h = storm.hazards[id]
          const { name, Icon } = HAZARD_META[id]
          return (
            <li key={id} className="sc-hazard">
              <Icon size={20} className="sc-hazard-icon" aria-hidden="true" />
              <div className="sc-hazard-text">
                <span className="sc-hazard-name">{name}</span>
                <span className="sc-hazard-detail">{hazardDetail(id, storm, units)}</span>
                {h.alert && (
                  <span className="sc-hazard-alert">
                    <span style={{ color: resolveStyle(h.alert.properties).color }}>{h.alert.properties.event}</span>
                    {h.alertZone && <span className="sc-hazard-scope"> for the wider area</span>}
                  </span>
                )}
              </div>
              <div className="sc-hazard-level">
                <span style={{ color: h.level.index > 0 ? LEVEL_COLORS[h.level.index] : undefined }}>{h.level.label}</span>
                <RiskMeter index={h.level.index} />
              </div>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

function Outlook({ outlook, units }) {
  const o = outlook
  const at = (iso) => {
    const w = whenText(iso, o.nowTime).replace(/^by .*/, 'today')
    return w.charAt(0).toUpperCase() + w.slice(1)
  }
  const brings = []
  if (o.snowTotal >= 0.1) {
    const impact = o.settling && o.snowLevel.index === 0 ? 'enough to settle on the ground' : SNOW_IMPACT[o.snowLevel.index]
    brings.push(`${snowText(o.snowTotal, units)} of snow, ${impact}`)
  }
  if (o.freezing) brings.push('freezing rain and icy roads')
  if (o.thunder) brings.push('thunder and lightning')
  if (o.gustMax >= 30) brings.push(`gusts up to ${formatWind(o.gustMax, units)}`)
  return (
    <Section id="sc-outlook" title="Storm outlook" aside="Next 3 days">
      <p className="sc-outlook-name">
        <span style={{ color: LEVEL_COLORS[o.level.index] }}>{o.level.label}</span>
        {' '}{outlookName(o).toLowerCase()}
      </p>
      <dl className="sc-stats">
        <div>
          <dt>Begins</dt>
          <dd>{o.startIdx === 0 ? 'Now' : hourLabel(o.startTime)}</dd>
          <dd className="sc-stats-sub">{o.startIdx === 0 ? 'Under way' : at(o.startTime)}</dd>
        </div>
        <div>
          <dt>Worst</dt>
          <dd>{o.peakIdx === 0 ? 'Now' : hourLabel(o.peakTime)}</dd>
          <dd className="sc-stats-sub">{o.peakIdx === 0 ? `${o.level.label} risk` : at(o.peakTime)}</dd>
        </div>
        <div>
          <dt>Ends</dt>
          <dd>{o.endTime ? hourLabel(o.endTime) : 'Later'}</dd>
          <dd className="sc-stats-sub">{o.endTime ? at(o.endTime) : 'Past the next 3 days'}</dd>
        </div>
      </dl>
      {brings.length > 0 && (
        <p className="sc-outlook-brings">Expect {brings.join(', ')}.</p>
      )}
    </Section>
  )
}

function Tips({ storm, current, outlook, title = 'Tips' }) {
  const { level, items } = preparedness(storm, current.temperature_2m, outlook)
  if (!items.length) return null
  return (
    <Section
      id="sc-tips"
      title={title}
      aside={<span className={`sc-tips-level sc-tips-level--${level.id}`}>{level.label}</span>}
    >
      <ul className="sc-tips">
        {items.map((item) => {
          const Icon = PREP_ICONS[item.id]
          return (
            <li key={item.id} className="sc-tip">
              <span className="sc-tip-icon" aria-hidden="true"><Icon size={20} /></span>
              <span className="sc-tip-words">
                <span className="sc-tip-label">{item.label}</span>
                <span className="sc-tip-why">{item.why}</span>
              </span>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

function Alerts({ storm, timezone, clock, agency, onRead, onMap }) {
  const { alerts } = storm
  return (
    <Section id="sc-alerts" title="Alerts in effect" aside={agency.name}>
      {alerts.length === 0 ? (
        <p className="sc-empty">
          <ShieldCheck size={18} aria-hidden="true" />
          No watches, warnings or advisories are in effect here.
        </p>
      ) : (
        <div className="sc-alert-list">
          {alerts.map((a) => {
            const p = a.properties
            const tier = alertTier(p)
            const facts = alertFacts(p.description)
            const startIso = p.onset ?? p.effective ?? p.sent
            const endIso = p.ends ?? p.expires
            const start = startIso ? +new Date(startIso) : null
            const end = endIso ? +new Date(endIso) : null
            const pending = start != null && start > clock
            const areas = (p.areaDesc ?? '').split(';').map((s) => s.trim()).filter(Boolean)
            return (
              <article key={a.id} className="sc-alert" style={{ '--alert': resolveStyle(p).color }}>
                <header className="sc-alert-head">
                  <h3>{p.event}</h3>
                  <span className="sc-alert-tier">{TIER_NAME[tier]}</span>
                </header>
                <p className="sc-alert-when">
                  {pending ? `Starts ${alertTime(startIso, timezone)}` : 'In effect now'}
                  {endIso && `, until ${alertTime(endIso, timezone)}`}
                  {end != null && end > clock && (
                    <span className="sc-alert-left">
                      <Countdown to={pending ? start : end} /> {pending ? 'to go' : 'left'}
                    </span>
                  )}
                </p>
                {areas.length > 0 && (
                  <p className="sc-alert-area">
                    {areas.slice(0, 4).join(', ')}{areas.length > 4 ? ` and ${areas.length - 4} more` : ''}
                  </p>
                )}
                {facts.length > 0 ? (
                  <dl className="sc-alert-facts">
                    {facts.map((f) => (
                      <div key={f.label}>
                        <dt>{f.label}</dt>
                        <dd>{f.text}</dd>
                      </div>
                    ))}
                  </dl>
                ) : p.headline && <p className="sc-alert-headline">{p.headline}</p>}
                <div className="sc-alert-actions">
                  <button type="button" className="sc-btn" onClick={() => onRead(a.id)}>Read full alert</button>
                  <button type="button" className="sc-btn" onClick={() => onMap(a.id)}>
                    <MapIcon size={15} aria-hidden="true" />
                    Affected area
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </Section>
  )
}

const HOUR_ROWS = 6

function HourByHour({ storm, weather, start, unit, units, count = HOUR_ROWS, feels = false }) {
  const { hourly, current } = weather
  const rows = storm.hours.slice(0, count)
  if (!rows.length) return null
  const worst = rows.reduce((best, h, k) => (h.score > rows[best].score ? k : best), 0)
  const showWorst = rows[worst].level.index > 0
  const windSuffix = unitSuffix('wind', units)

  return (
    <Section
      id="sc-hbh"
      title={`Next ${rows.length} hours`}
      aside={showWorst ? `Worst ${worst === 0 ? 'now' : `at ${hourLabel(rows[worst].time)}`}` : null}
    >
      <table className="sc-hbh">
        <thead>
          <tr>
            <th scope="col">Time</th>
            <th scope="col" aria-label="Conditions" />
            <th scope="col">Rain</th>
            <th scope="col">Gusts</th>
            <th scope="col">Temp</th>
            {feels && <th scope="col">Feels</th>}
            <th scope="col">Risk</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((h, k) => {
            const i = start + k
            const info = getWeatherInfo(h.code, hourly.is_day?.[i] === 0)
            const temp = k === 0 ? current.temperature_2m : hourly.temperature_2m?.[i]
            const feel = k === 0 ? current.apparent_temperature : hourly.apparent_temperature?.[i]
            // 40 mph is gusty enough to notice, 58 is severe-thunderstorm strength.
            const gustTone = h.gust >= 58 ? ' is-severe' : h.gust >= 40 ? ' is-strong' : ''
            return (
              <tr key={h.time} className={k === worst && showWorst ? 'is-worst' : undefined}>
                <th scope="row">{k === 0 ? 'Now' : hourLabel(h.time)}</th>
                <td className="sc-hbh-icon" title={info.label}><WeatherIcon id={info.icon} alt={info.label} /></td>
                <td>{h.pop != null ? `${Math.round(h.pop)}%` : '-'}</td>
                <td className={`sc-hbh-gust${gustTone}`}>
                  {h.gust != null ? <>{unitText('wind', h.gust, units)}<small> {windSuffix}</small></> : '-'}
                </td>
                <td>{Number.isFinite(temp) ? `${toTemp(temp, unit)}°` : '-'}</td>
                {feels && <td className="sc-hbh-feels">{Number.isFinite(feel) ? `${toTemp(feel, unit)}°` : '-'}</td>}
                <td style={h.level.index > 0 ? { color: LEVEL_COLORS[h.level.index] } : undefined}>{h.level.label}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </Section>
  )
}

export function StormCenterPage({
  stormKind, stormLabel, stormPhase = null, stormScore = null, onStormClose = null,
  active = true, weather, location, alerts: allAlerts, unit, units, radarClear, radarTrend,
  nowcastMode, radarMode, radarSource, weatherAnimations, lastUpdated, loading, onRefresh, onNavigate,
  airQuality = null, mobile = false,
}) {
  const clock = useClock(30000)
  const [reading, setReading] = useState(null)
  const [mapped, setMapped] = useState(null)
  const { current, hourly, timezone } = weather
  const event = stormKind ? { kind: stormKind, label: stormLabel } : null
  const liveCode = liveWeatherCode(current, weather.minutely_15, radarClear)
  const start = currentHourIndex(hourly, timezone)
  // Only alerts still in effect: a cached feed can hold on to ended ones.
  const alerts = activeAlerts(allAlerts, clock)
  const agency = alertAgency(location, alerts)
  const storm = analyzeStorm({ weather, alerts, liveCode, start })
  const outlook = stormOutlook({ weather, alerts, liveCode, start })
  const ahead = stormPhase === 'ahead'
  const dialScore = Math.max(storm.threat.score, stormScore ?? 0)
  const dialLevel = dialScore > storm.threat.score && ahead && outlook ? outlook.level : stormLevel(dialScore)
  const tint = stormTint(storm.alerts.find(isStormAlert), event?.kind)
  // The radar lives on the Home map, behind the Storm Center.
  const onOpenRadar = () => onStormClose?.()
  const info = getWeatherInfo(liveCode ?? current.weather_code, !current.is_day, current.severe_storm)
  const place = [location.name, location.admin1 && location.admin1 !== location.name ? location.admin1 : null]
    .filter(Boolean).join(', ')

  // A warning names the page; otherwise the weather happening now does.
  const top = storm.leadAlert
  const title = event?.label ?? top?.properties?.event ?? 'All clear for now'
  const amounts = { snowText: (inches) => snowText(inches, units), gustText: (mph) => formatWind(mph, units) }
  const note = ahead && outlook ? outlookNote(outlook, amounts)
    : event || storm.threat.level.index > 0
      ? stormNote(storm.now, storm.peak, storm.peak ? hourLabel(storm.peak.time) : '')
      : 'Nothing stormy is happening here right now.'
  // How far through the storm we are (see StormProgress).
  const progress = stormWindow({ outlook, alerts: storm.alerts, clock, timezone })
  const showOutlook = !!outlook && !(outlook.startIdx === 0 && progress)
  // How much rain and snow it brings over that same window (StormTotals).
  const nowIso = localNow(timezone)
  const toMs = (iso) => clock + (naiveMinutes(iso) - naiveMinutes(nowIso)) * 60000
  const precip = progress ? stormPrecip({ hourly, toMs, start: progress.start, end: progress.end, now: clock }) : null
  // What happens when across it: snow, thunder, a tornado warning (stormPhases).
  const phases = progress ? stormPhases({
    hourly, liveCode, start, toMs, window: progress, alerts: storm.alerts, windowAlert: progress.alert,
  }) : []
  // A countdown to the storm's first hour, while it is still to come.
  const arrival = ahead && outlook && outlook.startIdx > 0 ? {
    at: clock + (naiveMinutes(outlook.startTime) - naiveMinutes(localNow(timezone))) * 60000,
    text: `${outlookName(outlook)} ${whenText(outlook.startTime, outlook.nowTime)}`,
  } : null

  const readingAlert = storm.alerts.find((a) => a.id === reading)
  const mappedAlert = storm.alerts.find((a) => a.id === mapped)
  const portal = () => document.getElementById('alert-portal-root') ?? document.body

  const banner = top && (
    <AlertBanner
      alert={top}
      others={storm.alerts.filter((a) => a !== top)}
      timezone={timezone}
      clock={clock}
      onRead={setReading}
    />
  )
  const radar = (
    <RadarSection
      location={location}
      weather={weather}
      radarMode={radarMode}
      radarSource={radarSource}
      weatherAnimations={weatherAnimations}
      onOpenRadar={onOpenRadar}
      mobile={mobile}
    />
  )
  const outlookSection = showOutlook && <Outlook outlook={outlook} units={units} />
  const alertList = agency && (
    <Alerts storm={storm} timezone={timezone} clock={clock} agency={agency} onRead={setReading} onMap={setMapped} />
  )
  const nowcast = nowcastMode !== 'off' && (
    <div className="sc-section sc-nowcast">
      <PrecipNowcast
        minutely={weather.minutely_15}
        currentTime={current.time}
        mode="always"
        current={current}
        radarClear={radarClear}
        radarTrend={radarTrend}
        wide
      />
    </div>
  )
  const progressBar = progress && <StormProgress storm={progress} clock={clock} phases={phases} timezone={timezone} />
  const gauges = precip && <StormTotals precip={precip} window={progress} clock={clock} units={units} />
  const hasGauges = !!precip && (!!precip.rain || !!precip.snow)
  const foot = (
    <footer className="sc-foot">
      <p>
        {agency
          ? <>Alerts come from {agency.the ? `the ${agency.name}` : agency.name}. Threat levels are Alek Weather&apos;s own reading of the forecast and the alerts in effect.</>
          : <>Official weather alerts aren&apos;t available for this area, so threat levels are Alek Weather&apos;s own reading of the forecast.</>}
        {' '}Always follow official guidance.
      </p>
      <SourceNote current={current} minutely={weather.minutely_15} radarClear={radarClear} />
    </footer>
  )
  const modals = (
    <>
      {readingAlert && createPortal(
        <AlertModal alert={readingAlert} location={location} onClose={() => setReading(null)} />,
        portal(),
      )}
      {mappedAlert && createPortal(
        <AlertAreaMap key={mappedAlert.id} alert={mappedAlert} location={location} onClose={() => setMapped(null)} />,
        portal(),
      )}
    </>
  )
  const actions = { lastUpdated, loading, onRefresh }

  if (mobile) {
    return (
      <>
        {active && <Backdrop tint={tint} inline />}
        <div className="sc sc--mobile" style={{ '--sc-tint': tint }}>
          {banner}

          <Hero
            place={place}
            title={title}
            note={note}
            storm={storm}
            ahead={ahead}
            dialScore={dialScore}
            dialLevel={dialLevel}
            actions={{ ...actions, onClose: null }}
          />

          <Facts storm={storm} weather={weather} info={info} unit={unit} units={units} clock={clock} arrival={arrival} />

          {progressBar}
          {gauges}

          <div className="sc-layout">
            <div className="sc-col">
              {/* Ahead of a storm the outlook leads; once it is here, the radar. */}
              {ahead && outlookSection}
              {radar}
              {!ahead && outlookSection}
              <Timeline storm={storm} />
              <Hazards storm={storm} units={units} />
              {alertList}
            </div>
            <div className="sc-col">
              <Tips storm={storm} current={current} outlook={outlook} />
              <HourByHour storm={storm} weather={weather} start={start} unit={unit} units={units} />
              {nowcast}
            </div>
          </div>

          {foot}
        </div>
        {modals}
      </>
    )
  }

  // Desktop reads top down as: where, what's in effect, how bad and when, right now, how far through,
  // then the detail. The main column is about the storm; the side column is what to do and what's next.
  return (
    <>
      {active && <Backdrop tint={tint} />}
      <div className="web-page sc sc--desk" style={{ '--sc-tint': tint }}>
        <DeskBar ahead={ahead} place={place} timezone={timezone} actions={{ ...actions, onClose: onStormClose }} />
        {banner}

        <DeskSummary
          title={title}
          note={note}
          storm={storm}
          clock={clock}
          timezone={timezone}
          arrival={arrival}
          ahead={ahead}
          dialScore={dialScore}
          dialLevel={dialLevel}
        />

        <NowPanel
          storm={storm}
          weather={weather}
          info={info}
          unit={unit}
          units={units}
          airQuality={airQuality}
          nowIso={nowIso}
        />

        {progress && (
          <div className={`sc-run${hasGauges ? ' has-gauges' : ''}`}>
            {progressBar}
            {gauges}
          </div>
        )}

        <div className="sc-layout">
          <div className="sc-col">
            {ahead && outlookSection}
            {radar}
            {!ahead && outlookSection}
            <Hazards storm={storm} units={units} />
            <Timeline storm={storm} stats={false} />
            {alertList}
          </div>
          <aside className="sc-col sc-side" aria-label="What to do and what's next">
            <Tips storm={storm} current={current} outlook={outlook} title="What to do" />
            <HourByHour storm={storm} weather={weather} start={start} unit={unit} units={units} count={12} feels />
            {nowcast}
            <DayForecast weather={weather} unit={unit} units={units} onOpen={onNavigate ? () => onNavigate('daily') : null} />
          </aside>
        </div>

        {foot}
      </div>
      {modals}
    </>
  )
}
