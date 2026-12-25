import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft, CloudFog, CloudLightning, CloudRain, Flame, MapPin, RefreshCw, Snowflake, Tornado, Wind,
} from 'lucide-react'
import { PlaceGlance, PlaceRow, PlaceSection } from './PlaceRows'
import { getWeatherInfo, toTemp } from '../utils/weatherCodes'
import { formatWind } from '../utils/units'
import { useGrow } from '../hooks/useGrow'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { alertPlace, CATEGORIES, ExploreLimitError, fetchLiveConditions, fetchNotableAlerts, PLACES } from '../utils/explore'
import { WeatherFinder } from './WeatherFinder'
import './ExplorePage.css'

const CAT = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]))
const CAT_ICON = {
  severe: CloudLightning, winter: Snowflake, flood: CloudRain, tropical: Tornado,
  heat: Flame, wind: Wind, fog: CloudFog,
}
const ALERTS_SHOWN = 5
// Wide enough for the alerts to take two columns beside the world's weather.
const TWO_ALERT_COLUMNS_MQ = '(min-width: 1000px)'

// The alert groups in columns of about the same height, each going to the shorter so far.
function inColumns(groups, n) {
  const columns = Array.from({ length: Math.min(n, groups.length) }, () => ({ rows: 0, groups: [] }))
  for (const group of groups) {
    const shortest = columns.reduce((a, b) => (b.rows < a.rows ? b : a))
    shortest.groups.push(group)
    shortest.rows += 1 + Math.min(group[1].length, ALERTS_SHOWN + 1)
  }
  return columns.map((c) => c.groups)
}

let regionNames = null
function countryName(code) {
  try {
    regionNames ??= new Intl.DisplayNames(['en'], { type: 'region' })
    return regionNames.of(code) ?? code
  } catch {
    return code
  }
}

const placeLine = (p) => (p.country_code === 'US' ? p.admin1 : countryName(p.country_code))

function endsText(iso) {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(+d)) return null
  const today = d.toDateString() === new Date().toDateString()
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  return `Until ${today ? time : `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${time}`}`
}

function areaText(areas) {
  if (!areas.length) return ''
  const shown = areas.slice(0, 2).join(', ')
  return areas.length > 2 ? `${shown} +${areas.length - 2} more` : shown
}

function useLoad(load) {
  const [state, setState] = useState({ status: 'loading', data: null })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let live = true
    load().then(
      (data) => { if (live) setState({ status: 'ok', data }) },
      (error) => { if (live) setState((s) => ({ status: 'error', data: s.data, error })) },
    )
    return () => { live = false }
  }, [load, tick])
  const reload = useCallback(() => {
    setState((s) => ({ status: 'loading', data: s.data }))
    setTick((t) => t + 1)
  }, [])
  return [state, reload]
}

function SectionError({ text, onRetry }) {
  return (
    <div className="explore-line" role="alert">
      <span>{text}</span>
      <button type="button" className="ss-chip explore-chip" onClick={onRetry}>Try again</button>
    </div>
  )
}

function Checking({ text }) {
  return (
    <div className="ss-status explore-status" role="status">
      <span className="spinner ss-spinner" aria-hidden="true" />
      {text}
    </div>
  )
}

const GUSTY = 20

// A place and what it's like there now. `event` is why it's listed; a found place goes by its weather.
function LiveRow({ reading, unit, units, onGo }) {
  const { place, current, event } = reading
  const Icon = CAT_ICON[event?.category] ?? MapPin
  const gusts = current.wind_gusts_10m >= GUSTY ? `gusts ${formatWind(current.wind_gusts_10m, units)}` : null
  return (
    <PlaceRow
      icon={Icon}
      name={place.name}
      sub={placeLine(place)}
      note={[event?.label ?? getWeatherInfo(current.weather_code, !current.is_day).label, gusts].filter(Boolean).join(', ')}
      badge={<PlaceGlance glance={{ temp: current.temperature_2m, code: current.weather_code, isDay: current.is_day }} unit={unit} />}
      onSelect={() => onGo(place)}
    />
  )
}

const EXTREMES = [
  { key: 'hottest', label: 'Hottest', Icon: Flame, category: 'heat' },
  { key: 'coldest', label: 'Coldest', Icon: Snowflake, category: 'winter' },
  { key: 'windiest', label: 'Windiest', Icon: Wind, category: 'wind' },
]

function Extremes({ extremes, unit, units, filter, onGo, card }) {
  const shown = EXTREMES.filter((x) => extremes[x.key] && (filter === 'all' || filter === x.category))
  if (!shown.length) return null
  return (
    <PlaceSection title="Extremes right now" className={card}>
      {shown.map(({ key, label, Icon }) => {
        const { place, current } = extremes[key]
        return (
          <PlaceRow
            key={key}
            icon={Icon}
            name={label}
            sub={`${place.name}, ${placeLine(place)}`}
            badge={(
              <span className="place-glance">
                <span className="place-glance-temp">
                  {key === 'windiest' ? formatWind(current.wind_gusts_10m, units) : `${toTemp(current.temperature_2m, unit)}°`}
                </span>
              </span>
            )}
            onSelect={() => onGo(place)}
          />
        )
      })}
    </PlaceSection>
  )
}

const TIER_TONE = ['warning', 'watch']

function AlertGroup({ category, alerts, pendingId, onOpen, card }) {
  const [all, setAll] = useState(false)
  const shown = all ? alerts : alerts.slice(0, ALERTS_SHOWN)
  return (
    <PlaceSection title={`US alerts: ${CAT[category].label}`} aside={alerts.length} className={card}>
      {shown.map((a) => (
        <PlaceRow
          key={a.id}
          icon={CAT_ICON[category]}
          tone={TIER_TONE[a.tier]}
          name={a.event}
          sub={[areaText(a.areas), a.states.join(', ')].filter(Boolean).join(' · ')}
          note={endsText(a.ends)}
          badge={pendingId === a.id && <span className="spinner ss-spinner" role="status" aria-label="Finding the place" />}
          disabled={pendingId === a.id}
          onSelect={() => onOpen(a)}
        />
      ))}
      {alerts.length > ALERTS_SHOWN && (
        <div className="ss-row">
          <button type="button" className="ss-row-main explore-all" onClick={() => setAll(!all)}>
            {all ? 'Show fewer' : `Show all ${alerts.length}`}
          </button>
        </div>
      )}
    </PlaceSection>
  )
}

/**
 * Places by the weather they're having. On the phone it's drawn as the search page is, on
 * the same surface; `sky` and `backdrop` say what is behind it, as for search. On the web
 * (`page`) it's a page in the tab bar, on Home's cards.
 */
export function ExplorePage({ unit, units, onClose, onGo, page = false, sky = false, backdrop = false, closing = false }) {
  const ref = useRef(null)
  useGrow(ref, closing, { open: !page })
  const card = page ? ' card wh-panel' : ''
  const [live, reloadLive] = useLoad(fetchLiveConditions)
  const [nws, reloadNws] = useLoad(fetchNotableAlerts)
  const [filter, setFilter] = useState('all')
  const [pendingId, setPendingId] = useState(null)
  const [placeError, setPlaceError] = useState(null)

  const events = useMemo(() => live.data?.events ?? [], [live.data])
  const alerts = useMemo(() => nws.data ?? [], [nws.data])

  const counts = useMemo(() => {
    const c = Object.fromEntries(CATEGORIES.map((x) => [x.id, 0]))
    for (const e of events) c[e.event.category]++
    for (const a of alerts) c[a.category]++
    return c
  }, [events, alerts])

  const shownEvents = filter === 'all' ? events : events.filter((e) => e.event.category === filter)
  const groups = CATEGORIES
    .filter((c) => filter === 'all' || filter === c.id)
    .map((c) => [c.id, alerts.filter((a) => a.category === c.id)])
    .filter(([, list]) => list.length)

  const alertColumns = inColumns(groups, useMediaQuery(TWO_ALERT_COLUMNS_MQ) ? 2 : 1)

  const openAlert = async (alert) => {
    setPlaceError(null)
    setPendingId(alert.id)
    try {
      const place = await alertPlace(alert)
      if (place) onGo(place)
      else setPlaceError('That alert has no area on the map to open.')
    } catch {
      setPlaceError('Couldn’t find that alert’s area. Check your connection and try again.')
    } finally {
      setPendingId(null)
    }
  }

  const refreshing = live.status === 'loading' || nws.status === 'loading'
  const refresh = () => { reloadLive(); reloadNws() }
  const total = events.length + alerts.length

  const refreshButton = (size) => (
    <button
      type="button"
      className={`ss-back explore-refresh${refreshing ? ' is-spinning' : ''}`}
      onClick={refresh}
      disabled={refreshing}
      aria-label="Refresh"
    >
      <RefreshCw size={size} />
    </button>
  )

  const alertsState = (
    <>
      {placeError && <p className={`explore-line${groups.length ? card : ''}`} role="alert">{placeError}</p>}
      {nws.status === 'loading' && !nws.data ? (
        <Checking text="Checking US alerts…" />
      ) : nws.status === 'error' && !nws.data ? (
        <SectionError text="Couldn’t reach the National Weather Service." onRetry={reloadNws} />
      ) : groups.length ? (
        <div className="explore-alerts">
          {alertColumns.map((column) => (
            <div key={column[0][0]} className="explore-col">
              {column.map(([id, list]) => (
                <AlertGroup key={id} category={id} alerts={list} pendingId={pendingId} onOpen={openAlert} card={card} />
              ))}
            </div>
          ))}
        </div>
      ) : (
        <p className="explore-line">
          {filter === 'all' ? 'No notable alerts anywhere in the US right now.' : 'No US alerts of that kind right now.'}
        </p>
      )}
    </>
  )

  const top = (
    <>
      <WeatherFinder
        readings={live.data?.readings}
        ready={live.status !== 'loading' || !!live.data}
        card={card}
        renderPlace={(r) => (
          <LiveRow key={`${r.place.latitude},${r.place.longitude}`} reading={r} unit={unit} units={units} onGo={onGo} />
        )}
      />

      <section className={`ss-section explore-now${card}`} aria-labelledby="explore-now">
        <h2 id="explore-now" className="ss-section-title">
          Happening now
          <span className="ss-section-aside">{live.data?.checked ?? PLACES.length} places checked</span>
          {page && refreshButton(15)}
        </h2>
        <div className="explore-chips explore-chips--row" role="group" aria-label="Show">
          {[{ id: 'all', label: 'All' }, ...CATEGORIES].map((c) => {
            const n = c.id === 'all' ? total : counts[c.id]
            return (
              <button
                key={c.id}
                type="button"
                className={`ss-chip explore-chip${filter === c.id ? ' is-on' : ''}${n ? '' : ' is-empty'}`}
                aria-pressed={filter === c.id}
                onClick={() => setFilter(filter === c.id ? 'all' : c.id)}
              >
                {c.label}
                <span className="explore-chip-count">{n}</span>
              </button>
            )
          })}
        </div>
      </section>
    </>
  )

  const lists = (
    <>
      {/* One after the other on the phone, side by side where there is width for it. */}
      <div className="explore-cols">
        <div className="explore-col">
          <section className={`ss-section${card}`} aria-label="Places">
            <h3 className="ss-section-title explore-wide-title">Around the world</h3>
            {live.status === 'loading' && !live.data ? (
              <Checking text="Checking the world’s weather…" />
            ) : live.status === 'error' && !live.data ? (
              live.error instanceof ExploreLimitError ? (
                <p className="explore-line" role="alert">
                  The free weather service&apos;s request limit is used up for now, so the world check is
                  resting. Your own forecasts aren&apos;t affected. Try again in about half an hour.
                </p>
              ) : (
                <SectionError text="Couldn’t check the world’s weather right now." onRetry={reloadLive} />
              )
            ) : shownEvents.length ? (
              <div className="ss-group">
                {shownEvents.map((r) => (
                  <LiveRow key={r.place.name} reading={r} unit={unit} units={units} onGo={onGo} />
                ))}
              </div>
            ) : (
              <p className="explore-line">
                {filter === 'all'
                  ? 'Quiet skies everywhere on the list right now. Check back in a bit.'
                  : `Nothing like that at any of the ${live.data.checked} places right now.`}
              </p>
            )}
          </section>

          {live.data && <Extremes extremes={live.data.extremes} unit={unit} units={units} filter={filter} onGo={onGo} card={card} />}
        </div>

        <div className="explore-col">
          {page && !groups.length ? <section className={`ss-section${card}`} aria-label="US alerts">{alertsState}</section> : alertsState}
        </div>
      </div>

      <p className="explore-foot">
        Conditions from Open-Meteo, alerts from the National Weather Service.
      </p>
    </>
  )

  if (page) {
    return (
      <div className="web-page wh fh explore explore--page">
        <h1 className="explore-page-title">Explore</h1>
        <div className="explore-top">{top}</div>
        {lists}
      </div>
    )
  }

  return (
    <>
      {backdrop && <div className={`search-backdrop${closing ? ' closing' : ''}`} />}
      <div
        ref={ref}
        className={`explore search-overlay search-overlay--sheet${sky ? ' search-overlay--sky' : ''}${closing ? ' closing' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Explore the weather"
      >
        <div className="ss">
          <div className="ss-bar">
            <button type="button" className="ss-back" onClick={onClose} aria-label="Back">
              <ArrowLeft size={20} />
            </button>
            <h1 className="explore-title">Explore</h1>
            {refreshButton(18)}
          </div>

          <div className="ss-body">
            {top}
            {lists}
          </div>
        </div>
      </div>
    </>
  )
}
