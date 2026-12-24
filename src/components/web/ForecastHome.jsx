import { useMemo } from 'react'
import { Droplets } from 'lucide-react'
import { PrecipNowcast } from '../PrecipNowcast'
import { SourceNote } from '../SourceNote'
import { WeatherIcon } from '../WeatherIcon'
import { WeatherRadar } from '../WeatherRadarLazy'
import { FallingNow } from './FallingNow'
import { ForecastOverlay } from './ForecastOverlay'
import { HourGraph } from './HomeHours'
import { RainAhead } from './RainAhead'
import { DetailTiles, NowPanel } from './TodayPage'
import { useForecastOverlay } from './useForecastOverlay'
import { buildBriefing, placeNow } from '../../utils/briefing'
import { isSnowing } from '../../utils/conditions'
import { dayChange } from '../../utils/dayChange'
import { getWeatherInfo, liveWeatherCode, precipTier, tempInk, tempStyle, THUNDER_CODES, toTemp } from '../../utils/weatherCodes'
import { currentHourIndex, dayRange, localNow, weekdayLabel } from './webData'
import './HomePage.css'
import './MapHome.css'
import './ForecastHome.css'

const DAYS = 7
const GRAPH_HOURS = 25 // the same hour tomorrow closes it

// A headline that already covers the rain or snow.
const SAYS_WET = /rain|shower|drizzle|storm|snow/i

const sentence = (label) => label.charAt(0) + label.slice(1).toLowerCase()

// The day in words, beside the reading.
function DayInWords({ weather, unit, units, words, radarClear, onOpen }) {
  const { hourly, daily, current, timezone, yesterday } = weather
  const liveCode = liveWeatherCode(current, weather.minutely_15, radarClear)
  const brief = useMemo(() => {
    const { todayStr, hourStr } = placeNow(timezone)
    return buildBriefing({
      hourly, daily, current, todayStr, yesterday, nowHour: Number(hourStr),
      day: 'today', liveCode, fmt: (f) => `${toTemp(f, unit)}°`,
    })
  }, [hourly, daily, current, timezone, yesterday, unit, liveCode])
  // Only what the headline hasn't said: not its rain, nor a high it already gives.
  const said = brief?.headline ?? ''
  const rest = words.rest.replace(/^(?:Warming|Cooling) to (-?\d+°) by [^.]*\.\s*/, (all, t) => (said.includes(` ${t}`) ? '' : all))
  // Storms in the headline, under a reading of plain rain: say how the two fit.
  const calmer = /storms/i.test(said) && precipTier(liveCode) > 0 && !THUNDER_CODES.has(liveCode)
  const forNow = calmer && `${sentence(getWeatherInfo(liveCode, !current.is_day).label)} for now.`
  const line = [forNow, !SAYS_WET.test(said) && words.wet, rest].filter(Boolean).join(' ')

  return (
    <div className="fh-day-ahead">
      <div className="fh-words">
        <h2 className="fh-lead">{brief?.headline ?? line}</h2>
        {brief && line && <p className="fh-line">{line}</p>}
        {/* The words themselves open the briefing. */}
        <button type="button" className="fh-words-open" onClick={onOpen} aria-label="Open the full briefing" title="Full briefing" />
      </div>
      <RainAhead weather={weather} unit={unit} units={units} radarClear={radarClear} />
    </div>
  )
}

// What's left of today once the sun is down: the hours to 6 AM, not the day that's over.
function tonight({ hourly, current, timezone }, liveCode) {
  const start = currentHourIndex(hourly, timezone)
  let code = liveCode
  let low = current.temperature_2m
  let chance = 0
  for (let i = start; i < hourly.time.length; i++) {
    if (i > start && +hourly.time[i].slice(11, 13) === 6) break
    if (precipTier(hourly.weather_code[i]) > precipTier(code)) code = hourly.weather_code[i]
    low = Math.min(low ?? Infinity, hourly.temperature_2m[i])
    chance = Math.max(chance, hourly.precipitation_probability?.[i] ?? 0)
  }
  return { code, low, chance }
}

function WeekList({ weather, unit, colorCoding, liveCode, nowIso, onOpenDay, onOpenAll }) {
  const { daily, timezone } = weather
  const n = Math.min(DAYS, daily.time.length)
  const night = daily.sunset?.[0] && nowIso > daily.sunset[0] ? tonight(weather, liveCode) : null
  const days = daily.time.slice(0, n).map((date, i) => {
    if (i === 0 && night) {
      return { date, name: 'Tonight', info: getWeatherInfo(night.code, true), lo: night.low, hi: null, chance: night.chance }
    }
    const { lo, hi } = dayRange(weather, i)
    return {
      date, lo, hi,
      name: i === 0 ? 'Today' : weekdayLabel(date, timezone),
      info: getWeatherInfo(daily.weather_code[i], false),
      // A day that goes from rain to snow says both.
      sky: dayChange(weather.hourly, date, i === 0 ? nowIso.slice(0, 13) : ''),
      chance: daily.precipitation_probability_max?.[i] ?? 0,
    }
  })
  const temps = days.flatMap((d) => [d.lo, d.hi]).filter(Number.isFinite)
  const min = Math.min(...temps)
  const span = Math.max(...temps) - min || 1
  const pos = (f) => ((f - min) / span) * 100
  const cc = colorCoding.daily

  return (
    <section className="card wh-panel fh-week" aria-labelledby="fh-week-title">
      <div className="wh-head">
        <h2 id="fh-week-title" className="wh-title">{n}-day forecast</h2>
        <button type="button" className="wh-link" onClick={onOpenAll}>
          More days
        </button>
      </div>
      <ol className="fh-days">
        {days.map((d, i) => (
          <li key={d.date}>
            <button
              type="button"
              className="fh-day"
              onClick={() => onOpenDay(i)}
              aria-label={`${d.name}: ${d.sky ?? d.info.label}, ${d.hi != null ? `high ${toTemp(d.hi, unit)}°, ` : ''}low ${toTemp(d.lo, unit)}°, ${d.chance}% chance of precipitation. Open`}
            >
              <span className="fh-day-name">{d.name}</span>
              <span className="wh-day-icon"><WeatherIcon id={d.info.icon} alt="" /></span>
              <span className="fh-day-sky">{d.sky ?? d.info.label}</span>
              <span className={`fh-day-chance${d.chance >= 10 ? '' : ' is-low'}`}><Droplets size={12} aria-hidden="true" />{d.chance}%</span>
              <span className="fh-day-lo" style={tempStyle(d.lo, cc, 0.35, colorCoding.glow, colorCoding.frost)}>{toTemp(d.lo, unit)}°</span>
              <span className="fh-day-track">
                {d.hi != null && (
                  <span style={{
                    left: `${pos(d.lo)}%`,
                    width: `${Math.max(pos(d.hi) - pos(d.lo), 4)}%`,
                    background: cc ? `linear-gradient(90deg, ${tempInk(d.lo)}, ${tempInk(d.hi)})` : 'var(--graph-line)',
                  }} />
                )}
              </span>
              <span className="fh-day-hi" style={d.hi != null ? tempStyle(d.hi, cc, 0.35, colorCoding.glow, colorCoding.frost) : undefined}>
                {d.hi != null ? `${toTemp(d.hi, unit)}°` : ''}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}

// Home in the Forecast layout: the answer first, then the hours, then the week beside a small
// radar. The full map is the Radar tab, and the alerts are beside the logo (WebAlertPill).
export function ForecastHome(props) {
  const {
    weather, location, unit, units, radarClear, radarTrend, airQuality, colorCoding, nowcastMode,
    radarSource, weatherAnimations, active = true, openRequest = null, onNavigate,
  } = props
  const { current, timezone } = weather
  const liveCode = liveWeatherCode(current, weather.minutely_15, radarClear)
  const nowIso = localNow(timezone)
  const { overlay, closing, openOverlay, closeOverlay } = useForecastOverlay({ active, openRequest })

  return (
    <>
      <div className="web-page wh fh">
        <NowPanel
          weather={weather} unit={unit} units={units} colorCoding={colorCoding} liveCode={liveCode} hours={false}
          aside={(words) => (
            <DayInWords
              weather={weather} unit={unit} units={units} words={words} radarClear={radarClear}
              onOpen={() => openOverlay('briefing')}
            />
          )}
        />

        {/* One card, only while rain or snow is falling or on its way: hidden when empty. */}
        <section className="card wh-panel fh-falling" aria-label="Rain and snow now">
          <PrecipNowcast
            minutely={weather.minutely_15}
            currentTime={current.time}
            mode={nowcastMode}
            current={current}
            radarClear={radarClear}
            radarTrend={radarTrend}
            title="Next hour"
            wide
          />
          {/* While it falls: how much is down. Until then the top card has the totals. */}
          {precipTier(liveCode) > 0 && <FallingNow weather={weather} units={units} />}
        </section>

        <section className="card wh-panel wh-hours" aria-labelledby="fh-hours-title">
          <div className="wh-head">
            <h2 id="fh-hours-title" className="wh-title">Next 24 hours</h2>
            <div className="wh-legend" aria-hidden="true">
              <span><i className="wh-legend-line" />Temperature</span>
              <span><i className="wh-legend-bar" />Chance of precipitation</span>
              <span className="wh-legend-night"><i />Night</span>
            </div>
            <button type="button" className="wh-link" onClick={() => openOverlay('hours')}>
              48 hours
            </button>
          </div>
          <HourGraph weather={weather} unit={unit} units={units} colorCoding={colorCoding} radarClear={radarClear} limit={GRAPH_HOURS} icons />
        </section>

        <div className="fh-split">
          <WeekList
            weather={weather} unit={unit} colorCoding={colorCoding} liveCode={liveCode} nowIso={nowIso}
            onOpenDay={(day) => openOverlay('daily', { day })}
            onOpenAll={() => openOverlay('daily')}
          />
          <section className="card wh-panel wh-radar" aria-label="Radar">
            <WeatherRadar
              location={location}
              timezone={timezone}
              source={radarSource}
              rainFx={weatherAnimations}
              snow={isSnowing(current)}
              onOpen={() => onNavigate('radar')}
            />
          </section>
        </div>

        <DetailTiles
          weather={weather} unit={unit} units={units} airQuality={airQuality} colorCoding={colorCoding} nowIso={nowIso}
          onOpenDetail={(id) => openOverlay(`detail:${id}`)}
        />

        <footer className="wh-foot">
          <SourceNote current={current} minutely={weather.minutely_15} radarClear={radarClear} />
        </footer>
      </div>

      {overlay && (
        <div className={`wm fh-over${closing ? ' is-closing' : ''}`} onClick={(e) => { if (e.target === e.currentTarget) closeOverlay() }}>
          <ForecastOverlay {...props} overlay={overlay} closing={closing} onClose={closeOverlay} liveCode={liveCode} />
        </div>
      )}
    </>
  )
}
