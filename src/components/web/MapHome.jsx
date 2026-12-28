import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import L from 'leaflet'
import {
  CalendarDays, ChevronLeft, ChevronRight, CloudRain, Droplets, Gauge, Info, MoveUpRight, Layers, LineChart, Maximize2, Newspaper,
  RadioTower, Snowflake, Thermometer, TriangleAlert, Waves, X, Zap,
} from 'lucide-react'
import { WeatherRadar } from '../WeatherRadarLazy'
import { PrecipNowcast } from '../PrecipNowcast'
import { WeatherAlerts, AlertModal } from '../WeatherAlerts'
import { WeatherIcon } from '../WeatherIcon'
import { HelpTip } from './HelpTip'
import { ForecastOverlay } from './ForecastOverlay'
import { useForecastOverlay } from './useForecastOverlay'
import { DetailTiles, NowPanel } from './TodayPage'
import { isChristmas } from '../../utils/christmas'
import { buildBriefing, placeNow } from '../../utils/briefing'
import { isSnowing } from '../../utils/conditions'
import { resolveStyle } from '../../utils/alertStyle'
import { dayRain, getDayInfo, withWind, liveWeatherCode, tempInk, toTemp } from '../../utils/weatherCodes'
import { rainEnds } from '../../utils/rainSoon'
import { niceBounds, smoothPath, useMeasure } from './chartUtils'
import {
  OUTLOOK_LEVELS, alertsMapLayer, fetchAlertTypesIn, fetchAlertsAt, fetchOutlook, fetchRadarSites, outlookLayer,
} from '../../utils/mapLayers'
import { isMarineAlert, isMinorAlert } from '../../utils/alertTypes'
import { inMrmsDomain } from '../../utils/mrms'
import { RADAR_CHOICES, sitesNear } from '../../utils/radarCoverage'
import { dayRange, localNow, weekdayLabel } from './webData'
import './HomePage.css'
import './MapHome.css'

const LAYERS_KEY = 'alek-weather-map-layers'
const DOCK_KEY = 'alek-weather-map-dock'
const PANEL_KEY = 'alek-weather-map-layer-panel'
const DEFAULT_LAYERS = { alerts: true, stations: true, storms: true, outlook: 0, marine: true, advisories: true }
// The Radar tab starts quieter: the alerts that matter on land, and no radar site labels.
const RADAR_TAB_LAYERS_KEY = 'alek-weather-radar-tab-layers'
const RADAR_TAB_LAYERS = { alerts: true, stations: false, storms: true, outlook: 0, marine: false, advisories: false }
const STATIONS_LISTED = 3

// Whether the layers leave an alert type off the map.
const isHidden = (name, { marine, advisories }) => (
  (!marine && isMarineAlert(name)) || (!advisories && isMinorAlert(name))
)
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
// Below this zoom the radar site labels shrink, so the country isn't buried in them.
const SITES_SMALL_ZOOM = 6

// The map's own panes, between the basemap (200) and the radar (250).
const PANES = [['wm-outlook', 230], ['wm-alerts', 240]]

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

// ---- Map layers ------------------------------------------------------------

function useMapLayers({ map, layers, sites, site, autoSite, onSite }) {
  // Read at click time, so a new handler doesn't rebuild every label.
  const onSiteRef = useRef(onSite)
  useEffect(() => { onSiteRef.current = onSite })
  const alertLayer = useRef(null)

  useEffect(() => {
    if (!map) return
    for (const [name, z] of PANES) {
      if (!map.getPane(name)) map.createPane(name).style.zIndex = String(z)
    }
  }, [map])

  useEffect(() => {
    if (!map || !layers.alerts) return
    const layer = alertsMapLayer('wm-alerts').addTo(map)
    alertLayer.current = layer
    return () => { alertLayer.current = null; layer.remove() }
  }, [map, layers.alerts])
  const { marine, advisories } = layers
  useEffect(() => {
    alertLayer.current?.setHidden((name) => isHidden(name, { marine, advisories }))
  }, [map, layers.alerts, marine, advisories])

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
function AlertKey({ state, layers, onRetry }) {
  const [all, setAll] = useState(false)
  if (!state) return <p className="wm-layers-note">Finding the alerts in view</p>
  const { failed } = state
  const types = state.types.filter((t) => !isHidden(t.name, layers))
  const left = state.types.length - types.length
  if (!types.length && left) return <p className="wm-layers-note">Only hidden alerts in this part of the map.</p>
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

// The radar to use, which is saved, then the nearest stations to the middle of the map, to lock
// onto one for now. Outside the US there's only the world radar.
function RadarList({ map, place, sites, site, setting, inUs, onSource, onPick }) {
  const [spot] = useState(() => {
    if (!map) return { lat: place.latitude, lon: place.longitude }
    const c = map.getCenter().wrap()
    return { lat: c.lat, lon: c.lng }
  })
  const near = sitesNear(sites, spot, STATIONS_LISTED)
  // `world`: the world radar, taken from the map's prompt.
  const now = !site ? (inUs ? setting : 'auto') : site.world ? 'rainviewer' : null
  return (
    <div className="wm-stations" role="group" aria-label="Radars">
      {(inUs ? RADAR_CHOICES : RADAR_CHOICES.slice(0, 1)).map(({ id, label, note }) => (
        <button key={id} type="button" className={now === id ? 'is-on' : undefined} aria-pressed={now === id} onClick={() => onSource(inUs ? id : null)}>
          <b>{label}</b><small>{note}</small>
        </button>
      ))}
      <p className="wm-layers-note wm-stations-head">{near.length ? 'Stations nearby' : sites.length ? 'No US radar near this part of the map.' : 'Finding the nearest radars'}</p>
      {near.map(({ site: s }) => (
        <button key={s.id} type="button" className={site?.id === s.id ? 'is-on' : undefined} aria-pressed={site?.id === s.id} onClick={() => { if (site?.id !== s.id) onPick(s) }}>
          <b>{s.label}</b><small>{s.name}</small>
        </button>
      ))}
    </div>
  )
}

// The station Automatic is using: the NEXRAD site nearest the place, or a mosaic
// where there isn't one.
const MOSAIC_NAMES = { mrms: 'NOAA MRMS mosaic', rv: 'RainViewer mosaic' }

function autoSite({ source, sites, setting, place }) {
  const found = source?.site ? sites.find((s) => s.id === source.site) : null
  return {
    label: found?.label ?? source?.site ?? MOSAIC_NAMES[source?.mosaic] ?? 'Automatic',
    name: source?.site ? [found?.name, 'nearest'].filter(Boolean).join(' · ')
      : !source ? 'Finding the nearest radar'
      // Automatic only lands on a mosaic here when the nearest radar couldn't be read.
      : setting !== 'mrms' && source.mosaic !== 'rv' && inMrmsDomain(place.latitude, place.longitude) ? 'The nearest radar isn’t available right now'
      : 'A combined map of many radars',
  }
}

// The radar on the map. A click opens the others to choose from.
function RadarCard({ radar, picked, onOpen, onClear }) {
  return (
    <div className={`wm-site-pick${picked ? '' : ' wm-site-pick--auto'}`}>
      <button type="button" className="wm-site-open" onClick={onOpen} aria-label={`Radar: ${radar.label}. Change`} title="Change the radar">
        <RadioTower size={16} aria-hidden="true" />
        <span>
          <b>{radar.label}</b>
          <small>{radar.name}</small>
        </span>
        {!picked && <ChevronRight size={16} aria-hidden="true" />}
      </button>
      {picked && (
        <button type="button" className="wm-chip-x" onClick={onClear} aria-label="Stop using this station" title="Stop using this station">
          <X size={14} />
        </button>
      )}
    </div>
  )
}

function LayerPanel({ map, layers, setLayers, site, onClearSite, outlook, autoSource, radarSetting, onRadarSetting, place, sites, onPickSite }) {
  const [open, setOpen] = useStored(PANEL_KEY, true)
  const [listing, setListing] = useState(false)
  const [alertTypes, retryAlerts] = useAlertTypes(map, layers.alerts)
  const set = (k) => (v) => setLayers((l) => ({ ...l, [k]: v }))
  const known = layers.alerts && alertTypes && (alertTypes.types.length > 0 || !alertTypes.failed)
  const inView = known ? alertTypes.types.reduce((sum, t) => sum + (isHidden(t.name, layers) ? 0 : t.n), 0) : null
  const hidden = known ? alertTypes.types.reduce((sum, t) => sum + t.n, 0) - inView : 0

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
          onClick={() => { setOpen(!open); setListing(false) }}
          aria-expanded={open}
          aria-controls="wm-layers-body"
        >
          <Layers size={16} aria-hidden="true" />
          Layers
        </button>
      </div>

      {open && listing && (
        <div className="aw-glass wm-card wm-layers-body" id="wm-layers-body">
          <button type="button" className="wm-radars-back" onClick={() => setListing(false)} aria-label="Back to layers" autoFocus>
            <ChevronLeft size={16} aria-hidden="true" />
            Radar
          </button>
          <RadarList
            map={map}
            place={place}
            sites={sites}
            site={site}
            setting={radarSetting}
            inUs={inMrmsDomain(place.latitude, place.longitude)}
            onSource={(id) => { setListing(false); onClearSite(); if (id) onRadarSetting(id) }}
            onPick={(s) => { setListing(false); onPickSite(s) }}
          />
        </div>
      )}
      {open && !listing && (
        <div className="aw-glass wm-card wm-layers-body" id="wm-layers-body">
          <RadarCard
            radar={site ?? autoSite({ source: autoSource, sites, setting: radarSetting, place })}
            picked={!!site}
            onOpen={() => setListing(true)}
            onClear={onClearSite}
          />

          <Toggle on={layers.stations} onChange={set('stations')} icon={RadioTower} label="Radar sites" />
          <Toggle on={layers.storms} onChange={set('storms')} icon={MoveUpRight} label="Storm arrows" />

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
          {layers.alerts && (
            <>
              <AlertKey state={alertTypes} layers={layers} onRetry={retryAlerts} />
              {hidden > 0 && <p className="wm-layers-note">{inView} shown, {hidden} hidden</p>}
              <Toggle on={layers.marine} onChange={set('marine')} icon={Waves} label="Marine alerts" />
              <Toggle on={layers.advisories} onChange={set('advisories')} icon={Info} label="Advisories" />
            </>
          )}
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

function BriefLine({ weather, unit, liveCode }) {
  const { hourly, daily, current, timezone } = weather
  const brief = useMemo(() => {
    const { todayStr, hourStr } = placeNow(timezone)
    return buildBriefing({
      hourly, daily, current, todayStr, yesterday: weather.yesterday, nowHour: Number(hourStr),
      day: 'today', liveCode, wetEnds: rainEnds(weather, liveCode), fmt: (f) => `${toTemp(f, unit)}°`,
    })
  }, [weather, hourly, daily, current, timezone, unit, liveCode])
  if (!brief) return <p className="wm-tile-text">The day ahead, in words.</p>
  return (
    <p className="wm-tile-text">
      <b>Today</b> {brief.headline}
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
  const ranges = daily.time.slice(0, n).map((_, i) => dayRange(weather, i))
  const highs = ranges.map((r) => r.hi)
  const lows = ranges.map((r) => r.lo)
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
          const info = withWind(getDayInfo(daily.weather_code[i], i === 0 ? null : dayRain(daily, i)), daily.weather_code[i], daily.wind_speed_10m_max?.[i], daily.wind_gusts_10m_max?.[i])
          const chance = daily.precipitation_probability_max?.[i] ?? 0
          const name = i === 0 ? 'Today' : weekdayLabel(date, timezone)
          return (
            <li key={date}>
              <button
                type="button"
                className={i === 0 ? 'is-today' : undefined}
                aria-current={i === 0 ? 'date' : undefined}
                onClick={(e) => { e.stopPropagation(); onOpenDay(i) }}
                aria-label={`${name}: ${info.label}, high ${toTemp(highs[i], unit)}°, low ${toTemp(lows[i], unit)}°, ${chance}% chance of precipitation. Open`}
              >
                <span className="wm-day-name">{name}</span>
                <span className="wm-day-icon"><WeatherIcon id={info.icon} alt="" hat={isChristmas(date)} /></span>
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

// ---- The page ----------------------------------------------------------------

// `radarOnly` is the Radar tab: the map without the forecast beside it.
export function MapHome(props) {
  const {
    weather, location, alerts, unit, units, radarClear, radarTrend, airQuality, colorCoding, nowcastMode,
    radarSource, onRadarSourceChange, radarFx, active = true,
    openRequest = null, homeReset = 0, onOpenPlace, radarOnly = false,
    stormKind, stormLabel, stormColor,
  } = props
  const { current, timezone } = weather
  const liveCode = liveWeatherCode(current, weather.minutely_15, radarClear)
  const nowIso = localNow(timezone)

  const [map, setMap] = useState(null)
  const [layers, setLayers] = useStored(radarOnly ? RADAR_TAB_LAYERS_KEY : LAYERS_KEY, radarOnly ? RADAR_TAB_LAYERS : DEFAULT_LAYERS)
  const [dockSaved, setDockOpen] = useStored(DOCK_KEY, true)
  const dockOpen = dockSaved && !radarOnly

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
    if (sites.length) return
    let gone = false
    fetchRadarSites().then((list) => { if (!gone) setSites(list) }).catch(() => { /* no labels this time */ })
    return () => { gone = true }
  }, [sites.length])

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

  const { overlay, closing, openOverlay, closeOverlay, dropOverlay } = useForecastOverlay({ active, openRequest })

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
    dropOverlay()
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

  return (
    <div ref={rootRef} className={`web-page web-page--radar wm${dockOpen ? ' wm--dock-open' : ' wm--dock-closed'}${overlay ? ' wm--overlay' : ''}`}>
      <WeatherRadar
        location={location}
        timezone={timezone}
        source={site?.world ? 'rainviewer' : radarSource}
        site={site?.id ?? null}
        onRadarPick={setSite}
        rainFx={radarFx}
        snow={isSnowing(current)}
        onMap={setMap}
        active={active && !overlay}
        fill
        stormArrows={layers.storms}
        onSource={setRadarSource}
        unit={unit}
        onOpenPlace={onOpenPlace}
      />

      {dockOpen ? (
        <aside className="wm-dock" aria-label="Forecast" data-map-keys="off" ref={dockRef}>
          <WeatherAlerts alerts={alerts} location={location} timezone={timezone} unit={unit} units={units} />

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
            <BriefLine weather={weather} unit={unit} liveCode={liveCode} />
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

      {radarOnly ? null : dockOpen ? (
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
        onRadarSetting={onRadarSourceChange}
        place={location}
        sites={sites}
        outlook={outlook}
        onPickSite={pickSite}
      />

      {pop && (
        <AlertPop pop={pop} onOpen={(a) => setOpenAlert(a)} onClose={() => setPop(null)} />
      )}

      {overlay && (
        <ForecastOverlay {...props} overlay={overlay} closing={closing} onClose={closeOverlay} liveCode={liveCode} />
      )}

      {openAlert && createPortal(
        <AlertModal alert={openAlert} location={location} onClose={() => setOpenAlert(null)} />,
        document.getElementById('alert-portal-root') ?? document.body,
      )}
    </div>
  )
}
