import { useMemo } from 'react'
import { RainSoonCard } from '../RainSoon'
import { SourceNote } from '../SourceNote'
import { WeatherRadar } from '../WeatherRadarLazy'
import { FallingNow } from './FallingNow'
import { ForecastOverlay } from './ForecastOverlay'
import { HourStrip } from './HourStrip'
import { DetailTiles, NowPanel } from './TodayPage'
import { WeekList } from './WeekList'
import { rainAhead } from './rainAhead'
import { useForecastOverlay } from './useForecastOverlay'
import { buildBriefing, placeNow } from '../../utils/briefing'
import { isSnowing } from '../../utils/conditions'
import { getWeatherInfo, liveWeatherCode, precipTier, THUNDER_CODES, toTemp } from '../../utils/weatherCodes'
import { rainEnds, rainShown, rainSoon } from '../../utils/rainSoon'
import { localNow } from './webData'
import './HomePage.css'
import './MapHome.css'
import './ForecastHome.css'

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
      day: 'today', liveCode, wetEnds: rainEnds(weather, liveCode), fmt: (f) => `${toTemp(f, unit)}°`,
    })
  }, [weather, hourly, daily, current, timezone, yesterday, unit, liveCode])
  // Only what the headline hasn't said: not its rain, nor a high it already gives.
  const said = brief?.headline ?? ''
  const rest = words.rest.replace(/^(?:Warming|Cooling) to (-?\d+°) by [^.]*\.\s*/, (all, t) => (said.includes(` ${t}`) ? '' : all))
  // Storms in the headline, under a reading of plain rain: say how the two fit.
  const calmer = /storms/i.test(said) && precipTier(liveCode) > 0 && !THUNDER_CODES.has(liveCode)
  const forNow = calmer && `${sentence(getWeatherInfo(liveCode, !current.is_day).label)} for now.`
  const wet = !SAYS_WET.test(said) && words.wet
  // While it falls, FallingNow has how much.
  const amounts = precipTier(liveCode) > 0 ? '' : rainAhead(weather, units, radarClear, `${said} ${wet || ''}`)
  const line = [forNow, wet, rest, amounts].filter(Boolean).join(' ')

  return (
    <div className="fh-words">
      <h2 className="fh-lead">{brief?.headline ?? line}</h2>
      {brief && line && <p className="fh-line">{line}</p>}
      {/* The words themselves open the briefing. */}
      <button type="button" className="fh-words-open" onClick={onOpen} aria-label="Open the full briefing" title="Full briefing" />
    </div>
  )
}

// Home in the Forecast layout: the answer first, then the hours, then the week beside a small
// radar, on the page itself: only the radar has a card. The full map is the Radar tab, and the alerts are beside the logo (WebAlertPill).
export function ForecastHome(props) {
  const {
    weather, location, unit, units, radarClear, radarTrend, airQuality, colorCoding, nowcastMode,
    radarSource, weatherAnimations, active = true, openRequest = null, onNavigate,
  } = props
  const { current, timezone } = weather
  const liveCode = liveWeatherCode(current, weather.minutely_15, radarClear)
  const nowIso = localNow(timezone)
  const soon = useMemo(() => rainShown(rainSoon({
    minutely: weather.minutely_15, hourly: weather.hourly, current, liveCode, radarClear, radarTrend,
  }), nowcastMode), [weather, current, liveCode, radarClear, radarTrend, nowcastMode])
  const { overlay, closing, openOverlay, closeOverlay } = useForecastOverlay({ active, openRequest })

  return (
    <>
      <div className="web-page wh fh fh-home">
        <NowPanel
          weather={weather} unit={unit} units={units} colorCoding={colorCoding} liveCode={liveCode} hours={false}
          aside={(words) => (
            <DayInWords
              weather={weather} unit={unit} units={units} words={words} radarClear={radarClear}
              onOpen={() => openOverlay('briefing')}
            />
          )}
        />

        {/* Only while rain or snow is falling or on its way: hidden when empty. */}
        <section className="fh-sec fh-falling" aria-label="Rain and snow now">
          {/* As on the phone, so both say the same. */}
          {soon && <RainSoonCard info={soon} timezone={timezone} />}
          {/* While it falls: how much is down. Until then the top card has the totals. */}
          {precipTier(liveCode) > 0 && <FallingNow weather={weather} units={units} endSaid={!!soon} />}
        </section>

        <HourStrip
          weather={weather} unit={unit} units={units} colorCoding={colorCoding} radarClear={radarClear}
          onOpenAll={() => openOverlay('hours')}
        />

        <div className="fh-split">
          <WeekList
            weather={weather} unit={unit} colorCoding={colorCoding} radarClear={radarClear} nowIso={nowIso}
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
              dry={precipTier(liveCode) === 0}
              onOpen={() => onNavigate('radar')}
            />
          </section>
        </div>

        <DetailTiles
          weather={weather} unit={unit} units={units} airQuality={airQuality} colorCoding={colorCoding} nowIso={nowIso} short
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
