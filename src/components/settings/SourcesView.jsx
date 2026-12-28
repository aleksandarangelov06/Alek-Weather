import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Check, Undo2 } from 'lucide-react'
import { AUTO_SOURCE, compareSources, FORECAST_SOURCES, sourceNow } from '../../utils/forecastSource'
import { getWeatherInfo, toTemp } from '../../utils/weatherCodes'
import { codeBeforeRadar } from '../../utils/radarReading'
import { haptic } from '../../utils/haptics'
import { hasNwsAlerts } from '../../utils/worldAlerts'
import { loadForecast } from '../../hooks/useWeather'
import { leaders, loadSourceScores, NEAR_F, SCORE_DAYS } from '../../utils/sourceScores'
import { WeatherIcon } from '../WeatherIcon'

// Settings > Sources: pick a forecast, seeing what each one says it's like here now. How often
// each has been right lately is on the back of its card. Under the cards is how far the radar
// corrects the current weather.

// In the US, Automatic is the NWS, which the comparison doesn't have. Only asked for while
// something else is chosen: otherwise it's what the app already shows.
async function automaticForecast(loc) {
  const { data, nwsLate } = await loadForecast(loc, { source: AUTO_SOURCE })
  const weather = (await nwsLate)?.data ?? data
  return { ...asRead(weather), now: automaticNow(weather) }
}

// Automatic also goes by the stations, so its weather now is the app's own, short of the radar.
// It then matches the readout under Enhanced accuracy. A model speaks for itself.
function automaticNow(weather) {
  const temp = weather?.current?.temperature_2m
  return temp == null || weather.current.weather_code == null ? null : { temp, code: codeBeforeRadar(weather) }
}

const asRead = (weather) => ({ hourly: weather?.hourly, timezone: weather?.timezone })

function useComparison(location, source) {
  const [got, setGot] = useState({ key: null })
  const [tries, setTries] = useState(0)
  const { latitude, longitude } = location ?? {}
  const needsNws = !!location && source !== AUTO_SOURCE && hasNwsAlerts(location)
  const key = location ? `${latitude},${longitude}|${needsNws}|${tries}` : null
  useEffect(() => {
    if (!key) return
    let live = true
    // One after the other: the service turns away several requests at once.
    compareSources(location).then(async (all) => {
      if (!needsNws) return all
      const read = { ...all }
      delete read[AUTO_SOURCE]
      if (live) setGot({ key, read, more: true })
      return { ...read, [AUTO_SOURCE]: await automaticForecast(location).catch(() => null) }
    }).then(
      (read) => { if (live) setGot({ key, read }) },
      () => { if (live) setGot({ key, failed: true }) },
    )
    return () => { live = false }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps -- key holds the place
  const mine = got.key === key ? got : {}
  return { read: mine.read ?? null, failed: !!mine.failed, more: !!mine.more, retry: () => setTries((n) => n + 1) }
}

// `ready`: once the comparison is in or has failed, so the requests go out one at a time.
function useScores(location, elevation, ready) {
  const [got, setGot] = useState({ key: null })
  const key = location && hasNwsAlerts(location) ? `${location.latitude},${location.longitude}` : null
  useEffect(() => {
    if (!key || !ready) return
    let live = true
    loadSourceScores(location, elevation).catch(() => null)
      .then((result) => { if (live) setGot({ key, result }) })
    return () => { live = false }
  }, [key, ready]) // eslint-disable-line react-hooks/exhaustive-deps -- key holds the place
  const done = key != null && got.key === key
  return { result: done ? got.result : null, checking: key != null && !done }
}

/** What a source says the weather is right now. */
function NowCell({ now, night, unit, waiting }) {
  const info = now && getWeatherInfo(now.code, night)
  return (
    <span className="source-now">
      <span className="source-now-icon">{info && <WeatherIcon id={info.icon} />}</span>
      <span className="source-now-text">
        <b>{now ? `${toTemp(now.temp, unit)}°` : waiting ? '\u00a0' : '–'}</b>
        <span>{info ? info.label : waiting ? '\u00a0' : 'No report'}</span>
      </span>
    </span>
  )
}

// Automatic, unless one source clearly beats it at both temperature and rain.
const recommended = ({ clear: { temp, rain } }) => (temp && temp === rain ? temp : AUTO_SOURCE)

// Its place among the sources, by the whole percent shown: "1st of 6".
const PLACES = ['1st', '2nd', '3rd', '4th', '5th', '6th']
function placeOf(id, percents) {
  const all = Object.values(percents).filter((p) => p != null)
  return `${PLACES[all.filter((p) => p > percents[id]).length]} of ${all.length}`
}

const tempShare = (score) => score?.temp ?? null
const rainShare = (score) => score?.rain?.skill ?? null
const inPercent = (share) => (share == null ? null : Math.round(share * 100))

const RING = 2 * Math.PI * 15

/** The button that turns a card over: a ring filled to how often the temperature was right. */
function AccuracyRing({ percent }) {
  return (
    <svg className="source-ring" viewBox="0 0 36 36" aria-hidden="true">
      <circle cx="18" cy="18" r="15" />
      {percent != null && <circle className="source-ring-fill" cx="18" cy="18" r="15" strokeDasharray={`${(percent / 100) * RING} ${RING}`} />}
      <text x="18" y="18" dy="0.36em" textAnchor="middle">{percent == null ? '–' : `${percent}%`}</text>
    </svg>
  )
}

/** The back of a card: how often its source was right. */
function SourceAccuracy({ id, scored, unit }) {
  if (!scored) return <span className="source-score-note">Checking the last {SCORE_DAYS} days…</span>
  const { scores, badGauge } = scored
  const near = unit === 'C' ? (NEAR_F / 1.8).toFixed(1) : NEAR_F
  const kinds = [
    { label: 'Temperature', share: tempShare, none: 'Not enough reports' },
    { label: 'Rain', share: rainShare, none: badGauge ? 'Rain gauge isn’t reliable here' : 'Not enough rain lately' },
  ]
  return (
    <>
      {kinds.map(({ label, share, none }) => {
        const percents = Object.fromEntries(Object.entries(scores).map(([k, s]) => [k, inPercent(share(s))]))
        const percent = percents[id]
        return (
          <span key={label} className="source-score">
            <b>{label}</b>
            {percent == null ? <span className="source-score-none">{none}</span> : (
              <>
                <b>{percent}%</b>
                <span className="source-bar"><span style={{ width: `${percent}%` }} /></span>
                <span className="source-score-none">{placeOf(id, percents)}{share === tempShare && `, within ${near}°`}</span>
              </>
            )}
          </span>
        )
      })}
      <span className="source-score-note">Last {SCORE_DAYS} days{id === AUTO_SOURCE && ', estimated'}</span>
    </>
  )
}

/** One source: its forecast on the front, and on the back how accurate it has been. `judged`: it has a back. */
function SourceCard({ id, name, from, on, badge, judged, scored, unit, now, onChoose }) {
  const [turned, setTurned] = useState(false)
  const flipped = turned && judged
  const ringRef = useRef(null)
  const backRef = useRef(null)
  const turn = (over) => {
    haptic('tap')
    // The side in view takes the focus, once the other can no longer hold it.
    flushSync(() => setTurned(over))
    ;(over ? backRef : ringRef).current?.focus({ preventScroll: true })
  }
  return (
    <div className={`source-card${on ? ' is-on' : ''}${flipped ? ' is-flipped' : ''}`}>
      <div className="source-turn">
        <div className="card settings-card source-face" inert={flipped}>
          <button type="button" role="radio" aria-checked={on} className="source-front" onClick={onChoose}>
            <span className="source-check" aria-hidden="true">{on && <Check size={14} strokeWidth={3} />}</span>
            <span className="source-name">
              {name}
              {from && <small>{from}</small>}
              {badge && <span className="source-badge">Recommended</span>}
            </span>
            {now}
          </button>
          {judged && (
            <button ref={ringRef} type="button" className="source-target" onClick={() => turn(true)} aria-label={`${name}: accuracy`} title="Accuracy">
              <AccuracyRing percent={inPercent(tempShare(scored?.scores[id]))} />
            </button>
          )}
        </div>
        {judged && (
          <div className="card settings-card source-face source-face--back" inert={!flipped}>
            <button ref={backRef} type="button" className="source-back" onClick={() => turn(false)} title="Turn back over">
              <span className="source-back-name">{name}<Undo2 size={16} aria-hidden="true" /></span>
              <SourceAccuracy id={id} scored={scored} unit={unit} />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

/** `children`: the radar's part of the page. `columns`: that beside the forecasts, for the Web settings. `state`: 'ready', 'loading' while a newly chosen source is fetched, or 'failed'. */
export function SourcesView({ source, onSourceChange, state, weather, location, unit, columns = false, children }) {
  const { read, failed, more, retry } = useComparison(location, source)
  const { result: scored, checking } = useScores(location, weather?.elevation, failed || (!!read && !more))
  const best = leaders(scored?.scores)
  const pick = recommended(best)
  const current = weather?.current
  const shown = { ...asRead(weather), now: source === AUTO_SOURCE ? automaticNow(weather) : null }
  const night = current?.is_day === 0
  const note = state === 'loading' ? 'Getting this forecast…'
    : state === 'failed' ? 'Couldn’t get this forecast. The app is still showing the last one.'
    : current?.source_missed ? 'It didn’t answer, so this is Open-Meteo’s forecast for now.' : null
  const status = note && <p className="color-coding-desc" role="status">{note}</p>
  // Nowhere near a station to judge by, there's nothing to open.
  const judged = !!scored || checking
  const list = (
    <>
      <div className="source-grid" role="radiogroup" aria-label="Forecast source">
        {FORECAST_SOURCES.map(({ id, name, made }) => {
          const on = id === source
          // The one in use reads as it does on the forecast.
          const own = on && state === 'ready' && !current?.source_missed && current && !current.test ? shown : read?.[id]
          const waiting = !failed && (!read || (more && id === AUTO_SOURCE))
          return (
            <SourceCard
              key={id} id={id} name={name} on={on} badge={id === pick} judged={judged} scored={scored} unit={unit}
              from={made ?? (!location ? null : hasNwsAlerts(location) ? 'National Weather Service' : 'Open-Meteo')}
              onChoose={() => onSourceChange(id)}
              now={location && <NowCell now={own?.now ?? sourceNow(own?.hourly, own?.timezone)} night={night} unit={unit} waiting={waiting} />}
            />
          )
        })}
      </div>
      {failed && (
        <div className="source-failed">
          <span>Couldn’t load the comparison.</span>
          <button type="button" className="chunk-error-btn" onClick={retry}>Try again</button>
        </div>
      )}
    </>
  )

  if (columns) {
    return (
      <div className="ws-cols">
        <section className="ws-section ws-legacy ws-sources-list">
          <h4 className="ws-group-title">Forecast</h4>
          {status}
          {list}
        </section>
        <div className="ws-col">{children}</div>
      </div>
    )
  }
  return (
    <>
      {status}
      {list}
      {children}
    </>
  )
}
