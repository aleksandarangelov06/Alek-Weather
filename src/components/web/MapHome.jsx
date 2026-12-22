import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import L from 'leaflet'
import {
  CalendarDays, ChevronLeft, ChevronRight, CloudRain, Droplets, Gauge, Layers, LineChart, Maximize2, Newspaper,
  RadioTower, Snowflake, Thermometer, TriangleAlert, X, Zap,
} from 'lucide-react'
import { WeatherRadar } from '../WeatherRadarLazy'
import { BriefingCard } from '../BriefingCard'
import { PrecipNowcast } from '../PrecipNowcast'
import { PrecipTotals } from '../PrecipTotals'
import { WeatherAlerts, AlertModal } from '../WeatherAlerts'
import { WeatherIcon } from '../WeatherIcon'
import { SourceNote } from '../SourceNote'
import { HelpTip } from './HelpTip'
import { DailyPage } from './DailyPage'
import { DetailsPage } from './DetailsPage'
import { HoursExplorer } from './HoursExplorer'
import { DetailTiles, NowPanel } from './TodayPage'
import { buildBriefing, briefingDay, placeNow } from '../../utils/briefing'
import { isSnowing } from '../../utils/conditions'
import { resolveStyle } from '../../utils/alertStyle'
import { getWeatherInfo, liveWeatherCode, tempInk, toTemp } from '../../utils/weatherCodes'
import { niceBounds, smoothPath, useMeasure } from './chartUtils'
import {
  OUTLOOK_LEVELS, alertsMapLayer, fetchAlertTypesIn, fetchAlertsAt, fetchOutlook, fetchRadarSites, outlookLayer,
} from '../../utils/mapLayers'
import { inMrmsDomain } from '../../utils/mrms'
import { localNow, weekdayLabel } from './webData'
import './HomePage.css'
import './MapHome.css'

const LAYERS_KEY = 'alek-weather-map-layers'
const DOCK_KEY = 'alek-weather-map-dock'
const PANEL_KEY = 'alek-weather-map-layer-panel'
const DEFAULT_LAYERS = { alerts: true, stations: true, outlook: 0 }
const DOCK_DAYS = 3
// The radar map's starting zoom (HOME_ZOOM in WeatherRadar.jsx).
const HOME_ZOOM = 8
// The dock's cards, as the folded rail shows them.
const DOCK_CARDS = [
  { id: 'now', title: 'Right now', icon: Thermometer },
  { id: 'hours', title: '48-hour graph', icon: LineChart },
  { id: 'briefing', title: 'Briefing', icon: Newspaper },
  { id: 'daily', title: '10-day forecast', icon: CalendarDays },
  { id: 'details', title: 'Conditions', icon: Gauge },
]
const OVERLAY_OUT_MS = 160
// Below this zoom the radar site labels shrink, so the country isn't buried in them.
const SITES_SMALL_ZOOM = 6

// The map's own panes, between the basemap (200) and the radar (250).
const PANES = [['wm-outlook', 230], ['wm-alerts', 240]]

const DETAIL_TITLES = {
  precip: 'Precipitation', wind: 'Wind', humidity: 'Humidity', uv: 'UV index',
  air: 'Air quality', visibility: 'Visibility', sun: 'Sun and moon',
}

function readStored(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    if (raw == null) return fallback
    const v = JSON.parse(raw)
    return fallback && typeof fallback === 'object' ? { ...fallback, ...v } : v
  } catch { return fallback }
}

function useStored(key, fallback) {
  const [value, setValue] = useState(() => readStored(key, fallback))
  const set = useCallback((next) => {
    setValue((prev) => {
      const v = typeof next === 'function' ? next(prev) : next
      try { localStorage.setItem(key, JSON.stringify(v)) } catch { /* storage off */ }
      return v
    })
  }, [key])
  return [value, set]
}

const placeName = (p) => [p.name, p.admin1 && p.admin1 !== p.name ? p.admin1 : null].filter(Boolean).join(', ')

// ---- Map layers ------------------------------------------------------------

function useMapLayers({ map, layers, sites, site, autoSite, onSite }) {
  // Read at click time, so a new handler doesn't rebuild every label.
  const onSiteRef = useRef(onSite)
  useEffect(() => { onSiteRef.current = onSite })

  useEffect(() => {
    if (!map) return
    for (const [name, z] of PANES) {
      if (!map.getPane(name)) map.createPane(name).style.zIndex = String(z)
    }
  }, [map])

  useEffect(() => {
    if (!map || !layers.alerts) return
    const layer = alertsMapLayer('wm-alerts').addTo(map)
    return () => layer.remove()
  }, [map, layers.alerts])

  const [outlook, setOutlook] = useState({ day: 0, levels: [], failed: false })
  useEffect(() => {
    if (!map || !layers.outlook) return
    const day = layers.outlook
    let layer = null
    let gone = false
    fetchOutlook(day).then((geojson) => {
      if (gone) return
      layer = outlookLayer(geojson, 'wm-outlook').addTo(map)
      const found = new Set((geojson.features ?? []).map((f) => f.properties?.LABEL))
      setOutlook({ day, levels: OUTLOOK_LEVELS.filter((l) => found.has(l.id)), failed: false })
    }).catch(() => { if (!gone) setOutlook({ day, levels: [], failed: true }) })
    return () => {
      gone = true
      layer?.remove()
    }
  }, [map, layers.outlook])

  // The site Automatic is using, marked while no site is locked.
  const autoId = site ? null : autoSite
  useEffect(() => {
    if (!map || !layers.stations || !sites.length) return
    const group = L.layerGroup()
    for (const s of sites) {
      const on = site?.id === s.id
      const auto = autoId === s.id
      L.marker([s.lat, s.lon], {
        icon: L.divIcon({ className: `wm-site${on ? ' is-on' : auto ? ' is-auto' : ''}`, html: `<span class="aw-glass">${s.label}</span>`, iconSize: null }),
        title: on ? `${s.label}, ${s.name}. Click to go back to automatic`
          : auto ? `${s.label}, ${s.name}. In use (automatic). Click to lock onto it`
          : `${s.label}, ${s.name}`,
        keyboard: false,
        riseOnHover: true,
        zIndexOffset: on || auto ? 1000 : 0,
      }).on('click', () => onSiteRef.current(s)).addTo(group)
    }
    group.addTo(map)
    const container = map.getContainer()
    const size = () => container.classList.toggle('wm-sites--small', map.getZoom() < SITES_SMALL_ZOOM)
    size()
    map.on('zoomend', size)
    return () => {
      map.off('zoomend', size)
      container.classList.remove('wm-sites--small')
      group.remove()
    }
  }, [map, layers.stations, sites, site?.id, autoId])

  return outlook
}

// ---- The panel of layers ---------------------------------------------------

function Toggle({ on, onChange, icon: Icon, label }) {
  return (
    <button type="button" className={`wm-toggle${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => onChange(!on)}>
      <Icon size={16} aria-hidden="true" />
      <span className="wm-toggle-label">{label}</span>
      <span className="wm-switch" aria-hidden="true"><i /></span>
    </button>
  )
}

// The alert types with an area in the map's view, looked up again after each pan or zoom.
function useAlertTypes(map, on) {
  const [state, setState] = useState(null) // { types, failed }
  const [tries, setTries] = useState(0)
  useEffect(() => {
    if (!map || !on) return
    let gone = false
    let timer = 0
    let asked = 0
    // `moved`: the last answer was for another view, so it doesn't stand in for this one.
    const load = (moved) => {
      const mine = ++asked
      fetchAlertTypesIn(map.getBounds())
        .then((types) => { if (!gone && mine === asked) setState({ types, failed: false }) })
        .catch(() => { if (!gone && mine === asked) setState((s) => ({ types: moved ? [] : s?.types ?? [], failed: true })) })
    }
    const later = () => { clearTimeout(timer); timer = setTimeout(() => load(true), 350) }
    load(true)
    map.on('moveend', later)
    const id = setInterval(() => load(false), 5 * 60 * 1000)
    return () => {
      gone = true
      clearTimeout(timer)
      clearInterval(id)
      map.off('moveend', later)
    }
  }, [map, on, tries])
  const retry = useCallback(() => { setState(null); setTries((n) => n + 1) }, [])
  return [state, retry]
}

const ALERT_KEY_ROWS = 4

// What each color on the map is: the alert types in view, most serious first.
function AlertKey({ state, onRetry }) {
  const [all, setAll] = useState(false)
  if (!state) return <p className="wm-layers-note">Finding the alerts in view</p>
  const { types, failed } = state
  if (!types.length) {
    return failed ? (
      <p className="wm-layers-note" role="alert">
        Couldn’t load the alerts in view.{' '}
        <button type="button" className="wm-retry" onClick={onRetry}>Try again</button>
      </p>
    ) : <p className="wm-layers-note">No alerts in this part of the map.</p>
  }
  const shown = all ? types : types.slice(0, ALERT_KEY_ROWS)
  return (
    <>
      <ul className="wm-legend wm-legend--alerts" aria-label="Alert types in view">
        {shown.map((t) => (
          <li key={t.name}><i style={{ background: t.color }} /><span>{t.name}</span></li>
        ))}
      </ul>
      {types.length > ALERT_KEY_ROWS && (
        <button type="button" className="wm-legend-more" onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? 'Show fewer' : `Show ${types.length - ALERT_KEY_ROWS} more`}
        </button>
      )}
      <p className="wm-layers-note wm-legend-hint">Click an area on the map for its details.</p>
    </>
  )
}

// The station Automatic is using: the NEXRAD site nearest the place, or a mosaic
// where there isn't one.
const MOSAIC_NAMES = { mrms: 'NOAA MRMS mosaic', rv: 'RainViewer mosaic' }

function AutoSite({ source, sites, setting, place }) {
  const found = source?.site ? sites.find((s) => s.id === source.site) : null
  const label = found?.label ?? source?.site ?? MOSAIC_NAMES[source?.mosaic] ?? 'Automatic'
  const picked = setting === 'rainviewer' || setting === 'mrms'
  const note = source?.site ? [found?.name, 'nearest radar'].filter(Boolean).join(' · ')
    : !source ? 'Finding the nearest radar'
    : picked ? 'Chosen in Settings, under Radar'
    // Automatic only lands on a mosaic here when the nearest radar couldn't be read.
    : inMrmsDomain(place.latitude, place.longitude) ? 'The nearest radar isn’t available right now'
    : 'A combined map of many radars'
  return (
    <div className="wm-site-pick wm-site-pick--auto" title="Click a site on the map to lock onto it">
      <RadioTower size={16} aria-hidden="true" />
      <span>
        <b>{label}</b>
        <small>{note}</small>
      </span>
    </div>
  )
}

function LayerPanel({ map, layers, setLayers, site, onClearSite, outlook, autoSource, radarSetting, place, sites }) {
  const [open, setOpen] = useStored(PANEL_KEY, true)
  const [alertTypes, retryAlerts] = useAlertTypes(map, layers.alerts)
  const set = (k) => (v) => setLayers((l) => ({ ...l, [k]: v }))
  const known = layers.alerts && alertTypes && (alertTypes.types.length > 0 || !alertTypes.failed)
  const inView = known ? alertTypes.types.reduce((sum, t) => sum + t.n, 0) : null

  return (
    <div className="wm-layers" data-map-keys="off">
      <div className="wm-layers-bar">
        <HelpTip className="aw-glass ht-btn--bar" />
        <button
          type="button"
          className={`aw-glass wm-count${layers.alerts ? ' is-on' : ''}`}
          onClick={() => set('alerts')(!layers.alerts)}
          aria-pressed={layers.alerts}
          title={!layers.alerts ? 'Show alerts on the map'
            : inView != null ? `${inView} ${inView === 1 ? 'alert' : 'alerts'} in view. Click to hide` : 'Hide alerts on the map'}
        >
          <TriangleAlert size={16} aria-hidden="true" />
          {inView != null && <span>{inView}</span>}
          <span className="wm-sr">{inView != null ? ` ${inView === 1 ? 'alert' : 'alerts'} in view` : 'Alerts'}</span>
        </button>
        <button
          type="button"
          className={`aw-glass wm-layers-btn${open ? ' is-open' : ''}`}
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls="wm-layers-body"
        >
          <Layers size={16} aria-hidden="true" />
          Layers
        </button>
      </div>

      {open && (
        <div className="aw-glass wm-card wm-layers-body" id="wm-layers-body">
          {site ? (
            <div className="wm-site-pick">
              <RadioTower size={16} aria-hidden="true" />
              <span>
                <b>{site.label}</b>
                <small>{site.name}</small>
              </span>
              <button type="button" className="wm-chip-x" onClick={onClearSite} aria-label="Go back to the automatic radar" title="Back to automatic">
                <X size={14} />
              </button>
            </div>
          ) : (
            <AutoSite source={autoSource} sites={sites} setting={radarSetting} place={place} />
          )}

          <Toggle on={layers.stations} onChange={set('stations')} icon={RadioTower} label="Radar sites" />

          <div className="wm-outlook-row">
            <Zap size={16} aria-hidden="true" />
            <span>Storm outlook</span>
            <div className="wm-seg" role="group" aria-label="Storm Prediction Center outlook, by day">
              {[0, 1, 2, 3].map((d) => (
                <button
                  key={d}
                  type="button"
                  className={layers.outlook === d ? 'is-on' : ''}
                  aria-pressed={layers.outlook === d}
                  aria-label={d === 0 ? 'Off' : `Day ${d}`}
                  title={['Off', 'Day 1: today', 'Day 2: tomorrow', 'Day 3'][d]}
                  onClick={() => set('outlook')(d)}
                >
                  {d === 0 ? 'Off' : d}
                </button>
              ))}
            </div>
          </div>
          {layers.outlook > 0 && outlook.day === layers.outlook && (
            outlook.failed ? (
              <p className="wm-layers-note">Couldn’t load the outlook. Try again in a bit.</p>
            ) : outlook.levels.length ? (
              <ul className="wm-legend" aria-label="Outlook categories on the map">
                {outlook.levels.map((l) => (
                  <li key={l.id}><i style={{ background: l.fill }} />{l.name}</li>
                ))}
              </ul>
            ) : (
              <p className="wm-layers-note">No thunderstorms expected on day {layers.outlook}.</p>
            )
          )}

          {/* Last: its key is the one part that grows. */}
          <Toggle on={layers.alerts} onChange={set('alerts')} icon={TriangleAlert} label="Alerts" />
          {layers.alerts && <AlertKey state={alertTypes} onRetry={retryAlerts} />}
        </div>
      )}
    </div>
  )
}

// ---- Alerts at a clicked spot ----------------------------------------------

function AlertPop({ pop, onOpen, onClose }) {
  return (
    <div className="aw-glass wm-card wm-pop" style={{ left: pop.x, top: pop.y }} role="dialog" aria-label="Alerts here" data-map-keys="off">
      <div className="wm-pop-head">
        <span>Alerts here</span>
        <button type="button" className="wm-chip-x" onClick={onClose} aria-label="Close"><X size={14} /></button>
      </div>
      {pop.state === 'loading' && <p className="wm-pop-note">Checking…</p>}
      {pop.state === 'failed' && <p className="wm-pop-note">Couldn’t check the NWS. Try again in a bit.</p>}
      {pop.state === 'done' && !pop.alerts.length && <p className="wm-pop-note">No alerts in effect here.</p>}
      {pop.state === 'done' && pop.alerts.length > 0 && (
        <ul className="wm-pop-list">
          {pop.alerts.map((a) => (
            <li key={a.id ?? a.properties?.id}>
              <button type="button" onClick={() => onOpen(a)} style={{ '--alert-color': resolveStyle(a.properties).color }}>
                <i aria-hidden="true" />
                <span>
                  <b>{a.properties.event}</b>
                  <small>{a.properties.areaDesc}</small>
                </span>
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ---- Tiles ------------------------------------------------------------------

// A card on the dock. Its head says what it is and opens it; a click anywhere
// else on the card that isn't on a control of its own does the same.
function DockCard({ id, title, icon: Icon, onOpen, className = '', foot = null, children }) {
  const open = () => onOpen(id)
  return (
    <section
      className={`aw-glass wm-card wm-tile ${className}`}
      aria-label={title}
      onClick={(e) => { if (!e.target.closest('button, a')) open() }}
    >
      <button type="button" className="wm-tile-head" onClick={open} aria-label={`${title}. Expand`}>
        <Icon size={14} aria-hidden="true" />
        <span>{title}</span>
        <Maximize2 size={13} className="wm-tile-grow" aria-hidden="true" />
      </button>
      {children}
      {foot}
    </section>
  )
}

function CardLink({ onClick, children }) {
  return (
    <button type="button" className="wm-card-link" onClick={onClick}>
      {children}
      <ChevronRight size={14} aria-hidden="true" />
    </button>
  )
}

function BriefLine({ weather, unit }) {
  const { hourly, daily, current, timezone } = weather
  const brief = useMemo(() => {
    const { todayStr, hourStr, nowIso } = placeNow(timezone)
    return buildBriefing({
      hourly, daily, current, todayStr, yesterday: weather.yesterday, nowHour: Number(hourStr),
      day: briefingDay({ daily, todayStr, nowIso }), fmt: (f) => `${toTemp(f, unit)}°`,
    })
  }, [hourly, daily, current, timezone, weather.yesterday, unit])
  if (!brief) return <p className="wm-tile-text">The day ahead, in words.</p>
  return (
    <p className="wm-tile-text">
      <b>{brief.day === 'tomorrow' ? 'Tomorrow' : 'Today'}</b> {brief.headline}
    </p>
  )
}

const STORM_ICON = { extreme: TriangleAlert, storm: Zap, rain: CloudRain, snow: Snowflake }

// The storm on now or on its way, above the day's words. The way in is the Storm Center tab.
function StormNote({ kind, label, color }) {
  const Icon = STORM_ICON[kind] ?? Zap
  return (
    <p className="wm-storm-note" style={{ '--storm': color }}>
      <Icon size={16} strokeWidth={2.3} aria-hidden="true" />
      <span>{label}</span>
    </p>
  )
}

// The plot's height and the space above and below its dots for the labels.
const DAYS_PLOT_H = 74
const DAYS_PLOT_PAD = 21

function DaysList({ weather, unit, colorCoding, onOpenDay }) {
  const { daily, timezone } = weather
  const n = Math.min(DOCK_DAYS, daily.time.length)
  const cc = colorCoding.daily
  const [ref, width] = useMeasure()

  // Highs and lows as two lines across the columns, as on the 10-day board.
  const highs = daily.temperature_2m_max.slice(0, n)
  const lows = daily.temperature_2m_min.slice(0, n)
  const { min, max } = niceBounds([...highs, ...lows], 1, 0)
  const col = n ? width / n : 0
  const x = (i) => (i + 0.5) * col
  const y = (t) => DAYS_PLOT_PAD + (1 - (t - min) / (max - min || 1)) * (DAYS_PLOT_H - DAYS_PLOT_PAD * 2)
  const highPts = highs.map((t, i) => [x(i), y(t)])
  const lowPts = lows.map((t, i) => [x(i), y(t)])
  const highLine = smoothPath(highPts)
  const lowLine = smoothPath(lowPts)
  const band = n > 1 ? `${highLine} ${smoothPath([...lowPts].reverse()).replace(/^M/, 'L')} Z` : ''
  const ink = (t, fallback) => (cc ? tempInk(t) : fallback)

  return (
    <div className="wm-days-wrap" ref={ref} style={{ '--wm-plot-h': `${DAYS_PLOT_H}px` }}>
      <ol className="wm-days">
        {daily.time.slice(0, n).map((date, i) => {
          const info = getWeatherInfo(daily.weather_code[i], false)
          const chance = daily.precipitation_probability_max?.[i] ?? 0
          const name = i === 0 ? 'Today' : weekdayLabel(date, timezone)
          return (
            <li key={date}>
              <button
                type="button"
                className={i === 0 ? 'is-today' : undefined}
                aria-current={i === 0 ? 'date' : undefined}
                onClick={(e) => { e.stopPropagation(); onOpenDay(i) }}
                aria-label={`${name}: ${info.label}, high ${toTemp(highs[i], unit)}°, low ${toTemp(lows[i], unit)}°, ${chance}% chance of rain. Open`}
              >
                <span className="wm-day-name">{name}</span>
                <span className="wm-day-icon"><WeatherIcon id={info.icon} alt="" /></span>
                <span className="wm-day-plot" aria-hidden="true" />
                <span className={`wm-day-chance${chance >= 10 ? '' : ' is-low'}`}>
                  <Droplets size={12} aria-hidden="true" />{chance}%
                </span>
              </button>
            </li>
          )
        })}
      </ol>
      {width > 0 && (
        <svg className="wm-days-plot" width={width} height={DAYS_PLOT_H} aria-hidden="true">
          <defs>
            <linearGradient id="wm-days-band" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: ink(max, 'var(--graph-line)') }} stopOpacity="0.24" />
              <stop offset="100%" style={{ stopColor: ink(min, 'var(--graph-line)') }} stopOpacity="0.06" />
            </linearGradient>
          </defs>
          {band && <path d={band} fill="url(#wm-days-band)" stroke="none" />}
          <path d={lowLine} fill="none" stroke="var(--graph-line)" strokeWidth="2" strokeOpacity="0.45" strokeLinecap="round" strokeDasharray="4 4" />
          <path d={highLine} fill="none" stroke="var(--graph-line)" strokeWidth="2.5" strokeLinecap="round" />
          {highPts.map(([px, py], i) => (
            <g key={`h${i}`}>
              <circle cx={px} cy={py} r="4" style={{ fill: ink(highs[i], 'var(--graph-line)') }} />
              <text className="wm-days-temp" x={px} y={py - 9} style={{ fill: ink(highs[i], 'var(--text-primary)') }}>{toTemp(highs[i], unit)}°</text>
            </g>
          ))}
          {lowPts.map(([px, py], i) => (
            <g key={`l${i}`}>
              <circle cx={px} cy={py} r="3.5" style={{ fill: ink(lows[i], 'var(--graph-line)') }} fillOpacity="0.75" />
              <text className="wm-days-temp wm-days-temp--low" x={px} y={py + 19} style={{ fill: ink(lows[i], 'var(--text-secondary)') }}>{toTemp(lows[i], unit)}°</text>
            </g>
          ))}
        </svg>
      )}
    </div>
  )
}

// ---- The overlay a tile opens into ----------------------------------------

function MapOverlay({ title, wide, closing, onClose, headRef, children }) {
  const closeRef = useRef(null)
  useEffect(() => { closeRef.current?.focus({ preventScroll: true }) }, [])
  return (
    <section
      className={`aw-glass wm-card wm-overlay${wide ? ' wm-overlay--wide' : ''}${closing ? ' is-closing' : ''}`}
      role="dialog"
      aria-label={title}
      data-map-keys="off"
    >
      <header className="wm-overlay-head">
        <h2>{title}</h2>
        {headRef && <div ref={headRef} className="wm-overlay-head-slot" />}
        <button ref={closeRef} type="button" className="wm-overlay-close" onClick={onClose} aria-label={`Close ${title}`} title="Close (Esc)">
          <X size={18} />
        </button>
      </header>
      <div className="wm-overlay-body">{children}</div>
    </section>
  )
}

// ---- The page ----------------------------------------------------------------

export function MapHome(props) {
  const {
    weather, location, alerts, unit, units, radarClear, radarTrend, airQuality, colorCoding, nowcastMode,
    radarMode, radarSource, weatherAnimations, active = true,
    openRequest = null, homeReset = 0, onOpenPlace,
    stormKind, stormLabel, stormColor,
  } = props
  const { current, hourly, daily, timezone } = weather
  const liveCode = liveWeatherCode(current, weather.minutely_15, radarClear)
  const nowIso = localNow(timezone)

  const [map, setMap] = useState(null)
  // Where an overlay's body can put controls of its own, up in the overlay's header.
  const [overlayHead, setOverlayHead] = useState(null)
  const [layers, setLayers] = useStored(LAYERS_KEY, DEFAULT_LAYERS)
  const [dockOpen, setDockOpen] = useStored(DOCK_KEY, true)

  // The picked radar site, dropped with the place it was picked for.
  const [site, setSite] = useState(null)
  const placeKey = `${location.latitude},${location.longitude}`
  const [siteFor, setSiteFor] = useState(placeKey)
  if (siteFor !== placeKey) {
    setSiteFor(placeKey)
    setSite(null)
  }

  const [sites, setSites] = useState([])
  // What Automatic is showing, as the radar reports it.
  const [radarSourceNow, setRadarSource] = useState(null)
  useEffect(() => {
    if (!layers.stations || sites.length) return
    let gone = false
    fetchRadarSites().then((list) => { if (!gone) setSites(list) }).catch(() => { /* no labels this time */ })
    return () => { gone = true }
  }, [layers.stations, sites.length])

  // A second click on the picked site goes back to automatic.
  const pickSite = (s) => {
    setSite((cur) => (cur?.id === s.id ? null : s))
    map?.flyTo([s.lat, s.lon], Math.max(map.getZoom(), 7), { duration: 0.8 })
  }

  const outlook = useMapLayers({ map, layers, sites, site, autoSite: radarSourceNow?.site ?? null, onSite: pickSite })

  // The player's height, so the layers panel can end above it.
  const rootRef = useRef(null)
  useEffect(() => {
    const root = rootRef.current
    const player = root?.querySelector('.radar-controls')
    if (!map || !player) return
    const ro = new ResizeObserver(() => root.style.setProperty('--wm-player-h', `${player.offsetHeight}px`))
    ro.observe(player)
    return () => ro.disconnect()
  }, [map])

  // ---- Overlays
  const [overlay, setOverlay] = useState(null) // { id, n, day? }
  const [closing, setClosing] = useState(false)
  const closeTimer = useRef(0)
  const openOverlay = useCallback((id, extra = {}) => {
    clearTimeout(closeTimer.current)
    setClosing(false)
    setOverlay((o) => ({ id, n: (o?.n ?? 0) + 1, ...extra }))
  }, [])
  const closeOverlay = useCallback(() => {
    if (!overlay || closing) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setOverlay(null); return }
    setClosing(true)
    closeTimer.current = setTimeout(() => { setOverlay(null); setClosing(false) }, OVERLAY_OUT_MS)
  }, [overlay, closing])
  useEffect(() => () => clearTimeout(closeTimer.current), [])

  // A card asked for from elsewhere (the Storm Center's 10-day link) opens on arrival.
  const [seenRequest, setSeenRequest] = useState(openRequest)
  if (openRequest !== seenRequest) {
    setSeenRequest(openRequest)
    if (openRequest) {
      setOverlay((o) => ({ id: openRequest.id, n: (o?.n ?? 0) + 1 }))
    }
  }

  useEffect(() => {
    if (!overlay || !active) return
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return
      e.preventDefault()
      closeOverlay()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [overlay, active, closeOverlay])

  // ---- The dock's faded edges: at the bottom while there's more below, at the top once scrolled.
  const dockRef = useRef(null)
  useEffect(() => {
    const dock = dockRef.current
    if (!dock) return
    const edges = () => {
      const max = dock.scrollHeight - dock.clientHeight
      dock.toggleAttribute('data-more-start', max > 1 && dock.scrollTop > 1)
      dock.toggleAttribute('data-more-end', max > 1 && dock.scrollTop < max - 1)
    }
    edges()
    const ro = new ResizeObserver(edges)
    ro.observe(dock)
    for (const card of dock.children) ro.observe(card)
    // Cards come and go (an alert): watch those too.
    const mo = new MutationObserver(() => {
      for (const card of dock.children) ro.observe(card)
      edges()
    })
    mo.observe(dock, { childList: true })
    dock.addEventListener('scroll', edges, { passive: true })
    return () => {
      ro.disconnect()
      mo.disconnect()
      dock.removeEventListener('scroll', edges)
    }
  }, [dockOpen])

  // ---- Alerts at a clicked spot
  const [pop, setPop] = useState(null)
  const [openAlert, setOpenAlert] = useState(null)
  const overlayRef = useRef(overlay)
  useEffect(() => { overlayRef.current = overlay })

  // The Alek Weather mark, clicked on Home: back to the start. Cards closed,
  // the forecast open beside the map, and the map on the place at its usual zoom.
  const [seenReset, setSeenReset] = useState(homeReset)
  if (homeReset !== seenReset) {
    setSeenReset(homeReset)
    setOverlay(null)
    setClosing(false)
    setPop(null)
    setDockOpen(true)
  }
  const flyHome = useEffectEvent(() => {
    map?.flyTo([location.latitude, location.longitude], HOME_ZOOM, { duration: 0.8 })
  })
  useEffect(() => { if (homeReset) flyHome() }, [homeReset])
  useEffect(() => {
    if (!map) return
    let token = 0
    const onClick = (e) => {
      if (overlayRef.current) { closeOverlay(); return }
      if (!layers.alerts) return
      const p = map.latLngToContainerPoint(e.latlng)
      const mine = ++token
      setPop({ x: p.x, y: p.y, state: 'loading', alerts: [] })
      fetchAlertsAt(e.latlng.lat, e.latlng.lng)
        .then((list) => { if (mine === token) setPop((cur) => cur && { ...cur, state: 'done', alerts: list }) })
        .catch(() => { if (mine === token) setPop((cur) => cur && { ...cur, state: 'failed' }) })
    }
    const drop = () => { token++; setPop(null) }
    map.on('click', onClick)
    map.on('movestart zoomstart placepick', drop)
    return () => {
      map.off('click', onClick)
      map.off('movestart zoomstart placepick', drop)
    }
  }, [map, layers.alerts, closeOverlay])

  const overlayView = () => {
    if (!overlay) return null
    const { id } = overlay
    if (id === 'now') {
      return {
        title: placeName(location),
        body: (
          <div className="wh wm-stack">
            <NowPanel
              weather={weather}
              unit={unit}
              units={units}
              colorCoding={colorCoding}
              liveCode={liveCode}
            />
            <div className="wh-precip">
              <PrecipNowcast
                minutely={weather.minutely_15}
                currentTime={current.time}
                mode={nowcastMode}
                current={current}
                radarClear={radarClear}
                radarTrend={radarTrend}
                wide
              />
              <PrecipTotals hourly={hourly} timezone={timezone} units={units} liveCode={liveCode} current={current} minutely={weather.minutely_15} radarClear={radarClear} />
            </div>
            <footer className="wh-foot">
              <SourceNote current={current} minutely={weather.minutely_15} radarClear={radarClear} />
            </footer>
          </div>
        ),
      }
    }
    if (id === 'briefing') {
      return {
        title: 'Briefing',
        wide: true,
        head: true,
        body: (
          <div className="wh wm-stack">
            <BriefingCard
              hourly={hourly}
              daily={daily}
              current={current}
              yesterday={weather.yesterday}
              timezone={timezone}
              unit={unit}
              units={units}
              airQuality={airQuality}
              colorCode={colorCoding.glance}
              className="wm-brief"
              headSlot={overlayHead}
              place={location}
            />
          </div>
        ),
      }
    }
    if (id === 'hours') {
      return {
        title: 'Next 48 hours',
        wide: true,
        body: (
          <HoursExplorer weather={weather} unit={unit} units={units} colorCoding={colorCoding} radarClear={radarClear} />
        ),
      }
    }
    if (id === 'daily') {
      return {
        title: 'This week',
        wide: true,
        body: (
          <DailyPage
            key={overlay.n}
            initialDay={overlay.day ?? 0}
            weather={weather}
            unit={unit}
            units={units}
            colorCoding={colorCoding}
            airQuality={airQuality}
          />
        ),
      }
    }
    if (id === 'details') {
      return {
        title: 'Details',
        wide: true,
        body: (
          <DetailsPage weather={weather} unit={unit} units={units} airQuality={airQuality} colorCoding={colorCoding} />
        ),
      }
    }
    if (id.startsWith('detail:')) {
      const reading = id.slice(7)
      return {
        title: DETAIL_TITLES[reading] ?? 'Details',
        wide: true,
        body: (
          <DetailsPage
            weather={weather}
            unit={unit}
            units={units}
            airQuality={airQuality}
            colorCoding={colorCoding}
            focus={{ n: overlay.n, id: reading }}
          />
        ),
      }
    }
    return null
  }
  const view = overlayView()

  return (
    <div ref={rootRef} className={`web-page web-page--radar wm${dockOpen ? '' : ' wm--dock-closed'}${view ? ' wm--overlay' : ''}`}>
      <WeatherRadar
        location={location}
        timezone={timezone}
        mode={radarMode}
        source={site?.world ? 'rainviewer' : radarSource}
        site={site?.id ?? null}
        onRadarPick={setSite}
        rainFx={weatherAnimations}
        snow={isSnowing(current)}
        onMap={setMap}
        active={active && !view}
        fill
        onSource={setRadarSource}
        unit={unit}
        onOpenPlace={onOpenPlace}
      />

      {dockOpen ? (
        <aside className="wm-dock" aria-label="Forecast" data-map-keys="off" ref={dockRef}>
          <WeatherAlerts alerts={alerts} location={location} />

          <DockCard
            id="now"
            title="Right now"
            icon={Thermometer}
            onOpen={openOverlay}
            className="wm-tile--now"
            foot={<CardLink onClick={() => openOverlay('hours')}><LineChart size={14} aria-hidden="true" />48-hour graph</CardLink>}
          >
            <NowPanel weather={weather} unit={unit} units={units} colorCoding={colorCoding} liveCode={liveCode} />
          </DockCard>

          <div className="wm-precip-slot">
            <PrecipNowcast
              minutely={weather.minutely_15}
              currentTime={current.time}
              mode={nowcastMode}
              current={current}
              radarClear={radarClear}
              radarTrend={radarTrend}
            />
          </div>

          <DockCard id="briefing" title="Briefing" icon={Newspaper} onOpen={openOverlay}>
            {stormLabel && <StormNote kind={stormKind} label={stormLabel} color={stormColor} />}
            <BriefLine weather={weather} unit={unit} />
          </DockCard>

          <DockCard
            id="daily"
            title="Forecast"
            icon={CalendarDays}
            onOpen={openOverlay}
          >
            <DaysList weather={weather} unit={unit} colorCoding={colorCoding} onOpenDay={(day) => openOverlay('daily', { day })} />
          </DockCard>

          <DockCard id="details" title="Conditions" icon={Gauge} onOpen={openOverlay} className="wm-tile--details">
            <div className="wh wm-details">
              <DetailTiles
                weather={weather}
                unit={unit}
                units={units}
                airQuality={airQuality}
                colorCoding={colorCoding}
                nowIso={nowIso}
                onOpenDetail={(id) => openOverlay(`detail:${id}`)}
              />
            </div>
          </DockCard>
        </aside>
      ) : null}

      {dockOpen ? (
        <button
          type="button"
          className="aw-glass wm-dock-toggle"
          onClick={() => setDockOpen(false)}
          aria-expanded="true"
          aria-label="Hide the forecast"
          title="Hide the forecast"
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
      ) : (
        // Folded, the dock leaves a rail of its cards: each opens straight into
        // its overlay, and the chevron brings the dock back.
        <nav className="aw-glass wm-rail" aria-label="Forecast" data-map-keys="off">
          {DOCK_CARDS.map(({ id, title, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={`wm-rail-btn${overlay?.id === id && !closing ? ' is-on' : ''}`}
              onClick={() => openOverlay(id)}
              aria-label={title}
              title={title}
            >
              <Icon size={17} aria-hidden="true" />
            </button>
          ))}
          <span className="wm-rail-sep" aria-hidden="true" />
          <button
            type="button"
            className="wm-rail-btn"
            onClick={() => setDockOpen(true)}
            aria-expanded="false"
            aria-label="Show the forecast"
            title="Show the forecast"
          >
            <ChevronRight size={17} aria-hidden="true" />
          </button>
        </nav>
      )}

      <LayerPanel
        map={map}
        layers={layers}
        setLayers={setLayers}
        site={site}
        onClearSite={() => setSite(null)}
        autoSource={radarSourceNow}
        radarSetting={radarSource}
        place={location}
        sites={sites}
        outlook={outlook}
      />

      {pop && (
        <AlertPop pop={pop} onOpen={(a) => setOpenAlert(a)} onClose={() => setPop(null)} />
      )}

      {view && (
        <MapOverlay key={overlay.id} title={view.title} wide={view.wide} closing={closing} onClose={closeOverlay} headRef={view.head ? setOverlayHead : undefined}>
          {view.body}
        </MapOverlay>
      )}

      {openAlert && createPortal(
        <AlertModal alert={openAlert} location={location} onClose={() => setOpenAlert(null)} />,
        document.getElementById('alert-portal-root') ?? document.body,
      )}
    </div>
  )
}
