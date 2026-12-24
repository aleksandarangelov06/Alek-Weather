import { useEffect, useState } from 'react'
import { ArrowLeft, Check, ChevronDown } from 'lucide-react'
import { SHOW_APP_SETTINGS } from '../../utils/devShell'
import { AUTO_SOURCE, compareSources, FORECAST_SOURCES, sourceDays, sourceInfo } from '../../utils/forecastSource'
import { getWeatherInfo, liveWeatherCode, liveWeatherSource, toTemp } from '../../utils/weatherCodes'
import { hasNwsAlerts } from '../../utils/worldAlerts'
import { loadForecast } from '../../hooks/useWeather'
import { leaders, loadSourceScores, NEAR_F, SCORE_DAYS } from '../../utils/sourceScores'
import { WeatherIcon } from '../WeatherIcon'
import { conditionLine } from '../sourceWords'
import { SegmentedControl } from './controls'

// Settings > Sources: pick a forecast, seeing what each one says for this place. How often
// each has been right lately is folded away under it.

// In the US, Automatic is the NWS, which the comparison doesn't have. Only asked for while
// something else is chosen: otherwise it's what the app already shows.
async function automaticDays(loc) {
  const { data, nwsLate } = await loadForecast(loc, { source: AUTO_SOURCE })
  return sourceDays(((await nwsLate)?.data ?? data).daily)
}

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
      const days = { ...all }
      delete days[AUTO_SOURCE]
      if (live) setGot({ key, days, more: true })
      return { ...days, [AUTO_SOURCE]: await automaticDays(location).catch(() => ({})) }
    }).then(
      (days) => { if (live) setGot({ key, days }) },
      () => { if (live) setGot({ key, failed: true }) },
    )
    return () => { live = false }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps -- key holds the place
  const mine = got.key === key ? got : {}
  return { days: mine.days ?? null, failed: !!mine.failed, more: !!mine.more, retry: () => setTries((n) => n + 1) }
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

function DayCell({ day, unit, waiting }) {
  if (!day) return <span className="source-day source-day--none">{waiting ? '' : '–'}</span>
  return (
    <span className="source-day">
      <span className="source-day-icon"><WeatherIcon id={getWeatherInfo(day.code).icon} /></span>
      <span>{toTemp(day.max, unit)}° <span className="source-day-low">{toTemp(day.min, unit)}°</span></span>
    </span>
  )
}

// Automatic, unless one source clearly beats it at both temperature and rain.
const recommended = ({ clear: { temp, rain } }) => (temp && temp === rain ? temp : AUTO_SOURCE)

const KINDS = [{ value: 'temp', label: 'Temperature' }, { value: 'rain', label: 'Rain' }]

/** How often each source was right, best first, with the one in use in color. The rows stay in list order for screen readers and move by --at. */
function ScoreChart({ scored: { scores, station, badGauge }, source, unit }) {
  const [kind, setKind] = useState('temp')
  const share = (id) => (kind === 'temp' ? scores[id]?.temp : scores[id]?.rain?.skill) ?? null
  const ranked = FORECAST_SOURCES.filter(({ id }) => share(id) != null).sort((a, b) => share(b.id) - share(a.id))
  const near = unit === 'C' ? (NEAR_F / 1.8).toFixed(1) : NEAR_F
  return (
    <div className="card settings-card source-chart">
      <SegmentedControl options={KINDS} value={kind} onChange={setKind} />
      <p className="source-chart-about">
        {!ranked.length ? (badGauge ? 'The rain gauge here isn’t reliable enough to tell.' : 'Not enough rain lately to tell.')
          : kind === 'temp' ? `How often it was within ${near}°` : 'How often it was right about rain'}
      </p>
      {ranked.length > 0 && (
        <ul className="source-bars" style={{ '--rows': ranked.length }}>
          {FORECAST_SOURCES.filter((s) => ranked.includes(s)).map((s) => {
            const at = ranked.indexOf(s)
            const percent = `${Math.round(share(s.id) * 100)}%`
            return (
              <li key={s.id} className={s.id === source ? 'is-on' : undefined} style={{ '--at': at }}>
                <span>{s.name}</span>
                <span className="source-bar"><span style={{ width: percent }} /></span>
                <span className="source-bar-value">{percent}</span>
              </li>
            )
          })}
        </ul>
      )}
      <p className="source-chart-from">Day-ahead forecasts, last {SCORE_DAYS} days at {station}. Automatic is an estimate.</p>
    </div>
  )
}

function Accuracy({ scored, checking, source, unit }) {
  const [open, setOpen] = useState(false)
  if (!scored && !checking) return null // nowhere near to judge by
  return (
    <>
      <div className="card settings-card source-more">
        <button type="button" className="settings-row about-row" aria-expanded={open} onClick={() => setOpen(!open)}>
          <div className="settings-row-label">How accurate is each one?</div>
          <ChevronDown size={16} className="about-chevron" aria-hidden="true" />
        </button>
      </div>
      {open && (scored ? <ScoreChart scored={scored} source={source} unit={unit} /> : <p className="color-coding-desc">Checking the last {SCORE_DAYS} days…</p>)}
    </>
  )
}

/** `columns`: the list beside the rest, for the Web settings. `state`: 'ready', 'loading' while a newly chosen source is fetched, or 'failed'. */
export function SourcesView({ source, onSourceChange, state, weather, radarClear, location, unit, onBack, columns = false }) {
  const { days, failed, more, retry } = useComparison(location, source)
  const { result: scored, checking } = useScores(location, weather?.elevation, failed || (!!days && !more))
  const best = leaders(scored?.scores)
  const pick = recommended(best)
  const current = weather?.current
  const [today, tomorrow] = weather?.daily?.time ?? []
  const readFrom = current && !current.test && liveWeatherSource(current, weather.minutely_15, radarClear)
  const shown = sourceDays(weather?.daily)
  const note = state === 'loading' ? 'Getting this forecast…'
    : state === 'failed' ? 'Couldn’t get this forecast. The app is still showing the last one.'
    : current?.source_missed ? 'It didn’t answer, so this is Open-Meteo’s forecast for now.' : null
  const reading = current && location && (
    <div className="card settings-card">
      <div className="radar-readout" aria-live="polite">
        <div className="radar-readout-title">{sourceInfo(source).name}{location.name ? ` in ${location.name}` : ''}</div>
        <div className="source-now">
          <span>{getWeatherInfo(liveWeatherCode(current, weather.minutely_15, radarClear)).label} now</span>
          <span className="source-now-temp">{toTemp(current.temperature_2m, unit)}°</span>
        </div>
        {readFrom && <p className="radar-readout-note">{conditionLine(readFrom, current)}</p>}
        {note && <p className="radar-readout-note">{note}</p>}
      </div>
    </div>
  )
  const advice = (
    <p className="color-coding-desc" id="sources-desc">
      {pick === AUTO_SOURCE ? 'Not sure? Automatic is the best choice for most places.'
        : `The ${sourceInfo(pick).name} has been the most accurate here lately.`}
    </p>
  )
  const list = (
    <div className="card settings-card source-list" role="radiogroup" aria-labelledby="sources-desc">
      {location && (
        <div className="source-head" aria-hidden="true"><span>Today</span><span>Tomorrow</span></div>
      )}
      {FORECAST_SOURCES.map(({ id, name }) => {
        const on = id === source
        // The one in use reads as it does on the forecast.
        const own = on && state === 'ready' && !current?.source_missed && current && !current.test ? shown : days?.[id]
        const waiting = !failed && (!days || (more && id === AUTO_SOURCE))
        return (
          <button key={id} type="button" role="radio" aria-checked={on} className="source-row" onClick={() => onSourceChange(id)}>
            <span className="source-check" aria-hidden="true">{on && <Check size={14} strokeWidth={3} />}</span>
            <span className="source-name">
              {name}
              {id === pick && <span className="source-badge">Recommended</span>}
            </span>
            {location && (
              <>
                <DayCell day={own?.[today]} unit={unit} waiting={waiting} />
                <DayCell day={own?.[tomorrow]} unit={unit} waiting={waiting} />
              </>
            )}
          </button>
        )
      })}
      {failed && (
        <div className="source-failed">
          <span>Couldn’t load the comparison.</span>
          <button type="button" className="chunk-error-btn" onClick={retry}>Try again</button>
        </div>
      )}
    </div>
  )
  const elsewhere = SHOW_APP_SETTINGS && source !== AUTO_SOURCE && (
    <p className="color-coding-desc">Widgets, notifications and the watch still use Automatic.</p>
  )
  const accuracy = <Accuracy scored={scored} checking={checking} source={source} unit={unit} />

  if (columns) {
    return (
      <div className="ws-cols">
        <div className="ws-col ws-legacy">{list}</div>
        <div className="ws-col ws-legacy">{reading}{advice}{elsewhere}{accuracy}</div>
      </div>
    )
  }
  return (
    <>
      {onBack && (
        <button className="back-btn color-coding-back" onClick={onBack} aria-label="Back to settings">
          <ArrowLeft size={18} />
          <span>Back</span>
        </button>
      )}
      {reading}
      {advice}
      {list}
      {elsewhere}
      {accuracy}
    </>
  )
}
