import { memo, useState, useRef, useEffect } from 'react'
import { Droplets, Eye, Footprints, Gauge, Moon, Sun, Sunrise, Sunset, Leaf, AlertTriangle, ShieldAlert, ChevronDown, ChevronUp, Navigation2, Shirt, CloudRain, CloudLightning, CloudSnow, History, SunMoon, Wind } from 'lucide-react'
import { ClimateView } from './ClimateView'
import { useClimateGlance } from '../utils/climate'
import { DEFAULT_TILE_ORDER } from '../utils/detailTiles'
import { WindTurbine } from './WindTurbine'
import { hourlyAsNow, getWindDirection, getUVLabel, formatTime, formatHour, toTemp, sunColor, SUN_ORANGE, MOON_TINT } from '../utils/weatherCodes'
import {
  detailSeverity, dewPointF, getAQIInfo, getAQINote, getHumidityInfo, getHumidityNote, getPrecipInfo, getPressureInfo, getPressureTrend, pressureHours, pressureNow,
  getUVNote, getVisibilityInfo, getVisibilityNote, getWindInfo, getWindNote, SEVERITY,
} from '../utils/conditions'
import { detailColor } from '../utils/colorCoding'
import { formatPrecip, formatPressure, formatUnitDelta, formatVisibility, formatWind, unitSuffix, unitText, visibilityNow } from '../utils/units'
import { leaveCover, useCoverHistory } from '../utils/detailCover'
import { DetailCover } from './DetailCover'
import { HourChart, LevelWeek } from './ChipCharts'
import { ChipDetails } from './startupParts'
import { ActivitiesPage } from './ActivitiesPage'
import { activityWindow, rateActivities, scoreColor, scoreLabel } from '../utils/todayOutlook'
import { PieceIcon } from './ClothingPieces'
import { buildBriefing, outfitPieces, outfitWords, placeNow, OUTFIT_SHORT, PIECE_LABELS } from '../utils/briefing'
import { preloadStormCenter } from './stormCenterChunk'
import { aqiDriver, pollutantReadings } from '../utils/airQuality'
import { STORM_KIND_NAME, STORM_THRESHOLDS, stormHours, stormLevel, stormNote, stormPeak } from '../utils/stormRisk'
import { smoothPath, useMeasure } from './web/chartUtils'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { formatMinutes, formatSpan, isoMinutes, sunTimes } from '../utils/sunTimes'
import { getMoonInfo } from '../utils/moon'
import { DetailedMoon } from './DetailedMoon'
import { SunPath } from './SunPath'

const METERS_PER_MILE = 1609.34

function DetailSummary({ value, unit, label, note, color }) {
  return (
    <div className="detail-summary">
      <div className="detail-summary-val" style={color ? { color } : undefined}>
        {value}
        {unit && <span className="detail-summary-unit">{unit}</span>}
      </div>
      <div className="detail-summary-text">
        {label && <div className="detail-summary-label" style={color ? { color } : undefined}>{label}</div>}
        <div className="detail-summary-note">{note}</div>
      </div>
    </div>
  )
}

// The opening of a page in the clothing page's style: the reading in a sentence, then what it means.
function Lead({ text, note }) {
  return (
    <section>
      <p className="wear-lead">{text}</p>
      {note && <p className="wear-note">{note}</p>}
    </section>
  )
}

function Facts({ items }) {
  const shown = items.filter(it => it.value != null)
  if (!shown.length) return null
  return (
    <dl className="detail-facts">
      {shown.map(it => <div key={it.label}><dt>{it.label}</dt><dd>{it.value}</dd>{it.sub && <dd className="detail-facts-sub">{it.sub}</dd>}</div>)}
    </dl>
  )
}

// Row of secondary facts under the hero (dew point, gusts, pressure trend…).
function DetailStats({ items }) {
  const shown = items.filter(it => it && it.value != null)
  if (!shown.length) return null
  return (
    <div className="detail-stats">
      {shown.map(it => (
        <div key={it.label} className="detail-stat">
          <span className="detail-stat-label">{it.label}</span>
          <span className="detail-stat-value" style={it.color ? { color: it.color } : undefined}>{it.value}</span>
        </div>
      ))}
    </div>
  )
}

// A stretch of hours at one storm level goes by its worst weather.
const STORM_ICONS = { thunder: CloudLightning, rain: CloudRain, snow: CloudSnow, wind: Wind }
const stormIconOf = (hours) => {
  const peak = stormPeak(hours)
  if (hours.some(h => h.thunderCode)) return CloudLightning
  return peak?.level.index > 0 ? STORM_ICONS[peak.kind] : null
}

// Minimal is one level, so its bars all sit at the same stub: a longer bar always means a higher level.
const stormBarPct = (h) => (h.level.index > 0 ? Math.max(h.score, 3) : 3)

const AQI_BOUNDS = [50, 100, 150, 200, 300]

function AqiOutlookChart({ series, dayName, ink }) {
  const [ref, width] = useMeasure()
  const H = 92
  const TOP = 12   // room for the top boundary's label
  const BASE = 72
  const PAD = 4    // keeps the "now" dot inside the card
  const peak = Math.max(...series.map(([, v]) => v))
  const ceiling = Math.max(150, Math.ceil(peak / 50) * 50)
  const x = (i) => PAD + (i / (series.length - 1)) * (width - PAD * 2)
  const y = (v) => TOP + (1 - v / ceiling) * (BASE - TOP)

  const pts = series.map(([, v], i) => [x(i), y(v)])
  const line = smoothPath(pts)
  const area = `${line} L ${pts[pts.length - 1][0]} ${BASE} L ${pts[0][0]} ${BASE} Z`

  // Hard colour stops at each boundary below the ceiling, bottom to top.
  const stops = [[0, getAQIInfo(0).color]]
  AQI_BOUNDS.filter(b => b < ceiling).forEach(b => {
    stops.push([b / ceiling, getAQIInfo(b).color], [b / ceiling, getAQIInfo(b + 1).color])
  })
  stops.push([1, getAQIInfo(ceiling).color])

  const grid = []
  for (const b of AQI_BOUNDS.filter(b => b <= ceiling)) {
    const prev = grid[grid.length - 1]
    grid.push({ b, labelled: !prev || !prev.labelled || prev.y - y(b) >= 12, y: y(b) })
  }

  const LABEL_W = 30
  const days = []
  let lastEnd = PAD + LABEL_W
  for (let i = 1; i < series.length; i++) {
    const date = series[i][0].slice(0, 10)
    if (date === series[i - 1][0].slice(0, 10)) continue
    const lx = x(i) + 4
    days.push({ i, label: lx >= lastEnd ? dayName(date) : null })
    if (lx >= lastEnd) lastEnd = lx + LABEL_W
  }

  return (
    <div className="aqi-outlook" ref={ref}>
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label={`Air quality index forecast, peaking at ${Math.round(peak)}`}>
          <defs>
            <linearGradient id="aqi-outlook-ink" gradientUnits="userSpaceOnUse" x1="0" y1={BASE} x2="0" y2={TOP}>
              {stops.map(([offset, color], i) => <stop key={i} offset={offset} stopColor={ink(color)} />)}
            </linearGradient>
          </defs>

          {grid.map(g => (
            <g key={g.b}>
              <line className="aqi-outlook-grid" x1={PAD} y1={g.y} x2={width - PAD} y2={g.y} stroke={ink(getAQIInfo(g.b).color)} />
              {g.labelled && <text className="aqi-outlook-text aqi-outlook-text--grid" x={width - PAD} y={g.y - 3}>{g.b}</text>}
            </g>
          ))}

          {days.map(d => (
            <g key={d.i}>
              <line className="aqi-outlook-divider" x1={x(d.i)} y1={TOP} x2={x(d.i)} y2={BASE} />
              {d.label && <text className="aqi-outlook-text" x={x(d.i) + 4} y={H - 4}>{d.label}</text>}
            </g>
          ))}

          <path d={area} fill="url(#aqi-outlook-ink)" fillOpacity="0.16" stroke="none" />
          <path d={line} fill="none" stroke="url(#aqi-outlook-ink)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx={pts[0][0]} cy={pts[0][1]} r="4" fill={ink(getAQIInfo(series[0][1]).color)} />
          <text className="aqi-outlook-text" x={PAD - 4} y={H - 4}>Now</text>
        </svg>
      )}
    </div>
  )
}

export function SunDial({ progress, sunFill }) {
  const t = Math.min(1, Math.max(0, progress))
  const g = { w: 64, h: 27, pad: 3, base: 22, peak: -6, r: 3.5 }
  const x = (1 - t) ** 2 * g.pad  + 2 * (1 - t) * t * (g.w / 2) + t ** 2 * (g.w - g.pad)
  const y = (1 - t) ** 2 * g.base + 2 * (1 - t) * t * g.peak    + t ** 2 * g.base
  const isUp = progress >= 0 && progress <= 1
  return (
    <svg
      className="sun-dial"
      viewBox={`0 0 ${g.w} ${g.h}`}
      aria-hidden="true"
    >
      <line className="sun-dial-horizon" x1="0" y1={g.base + 0.5} x2={g.w} y2={g.base + 0.5} />
      <path className="sun-dial-arc" d={`M${g.pad} ${g.base} Q${g.w / 2} ${g.peak} ${g.w - g.pad} ${g.base}`} />
      <circle className={`sun-dial-sun${isUp ? '' : ' sun-dial-sun--down'}`} cx={x} cy={y} r={g.r} style={sunFill ? { fill: sunFill } : undefined} />
    </svg>
  )
}

// A tablet held upright, whose one column is the width of the screen.
const THREE_TILES_MQ = '(min-width: 740px) and (max-width: 899.98px)'

// One reading in the Details list, a pill: its name, then the value with a short note after it.
// `tint` is its level's color, the same one its opened page uses, or nothing for plain text
// (see detailColor). The note is left out where there's no room for it. `span` is how many
// columns it takes. `severity`, 1 to 3, fills the tile, so what's wrong shows at a glance.
function DetailRow({ label, value, note, tint, Icon, pieces, spoken, span = 1, severity = 0, onClick }) {
  return (
    <button
      type="button"
      className={`detail-row${severity ? ` detail-row--${SEVERITY[severity]}` : ''}`}
      style={span > 1 ? { gridColumn: `span ${span}` } : undefined}
      onClick={onClick}
      aria-haspopup="dialog"
      aria-label={spoken && `${label}: ${spoken}`}
    >
      <span className="detail-row-text">
        <span className="detail-row-label">{label}</span>
        <span className="detail-row-value" style={tint ? { color: tint } : undefined}>
          <span className="detail-row-main">
            {Icon && <Icon size={17} className="detail-row-icon" aria-hidden="true" />}
            {pieces && <span className="detail-row-pieces">{pieces.map(id => <PieceIcon key={id} id={id} size={19} />)}</span>}
            {value}
          </span>
          {note != null && note !== '' && <span className="detail-row-note"> {note}</span>}
        </span>
      </span>
      {severity === 3 && <AlertTriangle size={20} className="detail-row-warn" role="img" aria-label="Severe" />}
    </button>
  )
}

// The storm row's name says which kind of storm its level is about.
const STORM_ROW_LABEL = {
  thunder: 'Thunderstorm risk', rain: 'Rainstorm risk', snow: 'Snowstorm risk', wind: 'Windstorm risk',
}

const COVER_OUT_MS = 400

// `colorCoding` is false, 'alerts' (color only what's worth a look) or 'all'; the opened pages
// have a switch of their own, `pageColors`. `order` is the tiles' order, set in Settings > Detail tiles (see utils/detailTiles).
export const WeatherDetails = memo(function WeatherDetails({ latitude, longitude, current, liveCode = null, daily, hourly, timezone, unit, units, airQuality, colorCoding = 'alerts', pageColors = true, order = DEFAULT_TILE_ORDER, onStormCenter = null }) {
  const columns = useMediaQuery(THREE_TILES_MQ) ? 3 : 2
  const [expanded, setExpanded] = useState(null)
  const [closing, setClosing] = useState(false)
  // The day picked in the Storms view's week, to show its hours.
  const [stormDayOpen, setStormDayOpen] = useState(null)
  const closeTimer = useRef(null)

  const closeDetail = () => {
    setClosing(true)
    clearTimeout(closeTimer.current)
    closeTimer.current = setTimeout(() => { setExpanded(null); setClosing(false) }, COVER_OUT_MS)
  }

  const dismissDetail = useCoverHistory(expanded !== null && !closing, closeDetail)

  const openDetail = (key) => {
    if (expanded === key) { dismissDetail(); return }
    clearTimeout(closeTimer.current)
    setClosing(false)
    setStormDayOpen(null)
    setExpanded(key)
  }

  useEffect(() => () => clearTimeout(closeTimer.current), [])

  // Today's high against the normals for the date. They take 30 requests the first time at a
  // place, so they wait until the card is nearly in view.
  const cardRef = useRef(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    if (near || !cardRef.current) return
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) setNear(true) }, { rootMargin: '200px' })
    io.observe(cardRef.current)
    return () => io.disconnect()
  }, [near])
  const spot = `${latitude},${longitude}`
  const [nearSpot, setNearSpot] = useState(spot)
  if (spot !== nearSpot) { setNearSpot(spot); setNear(false) }
  const climate = useClimateGlance({ latitude, longitude, timezone, high: daily.temperature_2m_max?.[0], unit, fetch: near && order.includes('averages') })

  useEffect(() => {
    if (!expanded) return
    const onKey = (e) => { if (e.key === 'Escape') dismissDetail() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [expanded]) // eslint-disable-line react-hooks/exhaustive-deps

  const windDir = getWindDirection(current.wind_direction_10m)
  const visMi   = current.visibility / METERS_PER_MILE
  const sunrise = formatTime(daily.sunrise[0], timezone)
  const sunset  = formatTime(daily.sunset[0], timezone)

  const sunProgress = (() => {
    const toMinutes = (iso) => +iso.slice(11, 13) * 60 + +iso.slice(14, 16)
    const localNow = new Date().toLocaleString('sv', { timeZone: timezone })
    const nowMinutes = +localNow.slice(11, 13) * 60 + +localNow.slice(14, 16)
    const rise = toMinutes(daily.sunrise[0])
    const set  = toMinutes(daily.sunset[0])
    if (set <= rise) return 0 // polar day/night — no meaningful arc
    return (nowMinutes - rise) / (set - rise)
  })()

  const aqiInfo   = airQuality ? getAQIInfo(airQuality.us_aqi) : null
  const markerPct = airQuality ? Math.min((airQuality.us_aqi / 300) * 100, 100) : 0
  const aqiBad       = airQuality ? airQuality.us_aqi > 150 : false
  const aqiHazardous = airQuality ? airQuality.us_aqi > 200 : false
  const aqiMain = airQuality ? aqiDriver(airQuality) : null

  const aqiSeries = (() => {
    const times = airQuality?.hourly?.time ?? []
    const vals = airQuality?.hourly?.us_aqi ?? []
    const nowKey = new Date().toLocaleString('sv', { timeZone: timezone }).slice(0, 13).replace(' ', 'T')
    const from = times.findIndex(t => t.slice(0, 13) >= nowKey)
    if (from === -1) return []
    return times.slice(from).map((t, i) => [t, vals[from + i]]).filter(([, v]) => v != null)
  })()
  const aqiPeak = aqiSeries.reduce((best, p) => (!best || p[1] > best[1] ? p : best), null)

  const pollutants = pollutantReadings(airQuality)

  const dewNow   = current.dew_point_2m ?? dewPointF(current.temperature_2m, current.relative_humidity_2m)
  const humInfo  = getHumidityInfo(current.relative_humidity_2m, dewNow)
  const pressure = pressureNow(current)
  const presSeries = pressureHours(hourly)
  const presInfo = getPressureInfo(pressure)
  const visInfo  = getVisibilityInfo(visMi)
  const windInfo = getWindInfo(current.wind_speed_10m)

  // Hourly window
  const now = new Date()
  const currentHourStr = now.toLocaleString('en-CA', { hour: '2-digit', hour12: false, timeZone: timezone })
  const todayStr = now.toLocaleDateString('en-CA', { timeZone: timezone })
  const startIdx = hourly ? hourly.time.findIndex(t => t.startsWith(`${todayStr}T${currentHourStr}`)) : -1
  const hStart = startIdx === -1 ? 0 : startIdx

  const sliceNext = (arr, n) => (arr ?? []).slice(hStart, hStart + n)
  const hourlyTimes = hourly ? sliceNext(hourly.time, 24) : []

  // UV — daytime only
  const uvValues = hourly ? sliceNext(hourly.uv_index, 24) : []
  const uvIsDay  = hourly ? sliceNext(hourly.is_day, 24) : []
  const uvCurrent = uvValues.length > 0 ? (uvValues[0] ?? current.uv_index) : current.uv_index
  const uv = getUVLabel(uvCurrent)
  // UV > 7 is "Very High"/"Extreme" — swap the sun for a warning symbol.
  const uvHigh = uvCurrent > 7

  const sunTint = (p) => pageColors ? sunColor(p) : 'var(--text-primary)'
  const sunUp = sunProgress >= 0 && sunProgress <= 1
  const moonTint = pageColors ? MOON_TINT : 'var(--text-primary)'
  const sunBase = pageColors ? SUN_ORANGE : 'var(--text-primary)'
  // The Sun & Moon tile and its opened view follow the sky: the sun's colour by day (orange low, yellow
  // high), the moon's after sunset.
  const skyTint = sunUp ? sunTint(sunProgress) : moonTint

  const presTrend  = getPressureTrend(hourly, hStart)

  // The 24-hour window behind each cover's chart, and the extremes in it.
  const day = (arr) => sliceNext(arr, 24)
  const at = (time) => time === hourlyTimes[0] ? 'now' : `at ${formatHour(time, timezone)}`
  // Up to and including the hour the chart ends on, and from the reading now when there is one.
  const extreme = (arr, pick, nowValue = null) => sliceNext(arr, 25).reduce((best, hour, i) => {
    const v = i === 0 ? nowValue ?? hour : hour
    if (v == null || !Number.isFinite(v)) return best
    return !best || pick(v, best.v) ? { v, time: hourly.time[hStart + i] } : best
  }, null)
  const more = (a, b) => a > b
  const less = (a, b) => a < b
  const gustPeak = extreme(hourly?.wind_gusts_10m, (a, b) => a > b)
  // The chart colour follows the color coding of the pages.
  const ink = (c) => pageColors ? c : 'var(--text-primary)'

  const sun = sunTimes(daily.sunrise[0], daily.sunset[0], latitude ?? 0)
  const nowMin = (() => {
    const t = new Date().toLocaleString('sv', { timeZone: timezone })
    return +t.slice(11, 13) * 60 + +t.slice(14, 16)
  })()
  const riseTomorrow = daily.sunrise[1] ? isoMinutes(daily.sunrise[1]) : sun.rise
  const sunNext = nowMin < sun.rise ? { mins: sun.rise - nowMin, label: 'until sunrise' }
    : nowMin < sun.set ? { mins: sun.set - nowMin, label: 'until sunset' }
    : { mins: 1440 - nowMin + riseTomorrow, label: 'until sunrise' }
  const dayLen = sun.set - sun.rise
  const moon = getMoonInfo()
  const moonAge = Math.round(moon.phase * 29.53)
  const moonDate = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: timezone })
  const moonDays = (n) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`)
  const moonNote = moon.name === 'Full Moon' ? 'Full moon tonight.'
    : moon.name === 'New Moon' ? 'New moon, the darkest skies of the month.'
    : moon.waxing ? `Waxing, full moon ${moonDays(moon.daysToFull)}.`
    : `Waning, new moon ${moonDays(moon.daysToNew)}.`
  const sunNote = sun.goldenEvening != null && nowMin >= sun.goldenEvening && nowMin < sun.set
    ? 'Golden hour: the low, warm light lasts until sunset.'
    : sun.goldenMorning != null && nowMin >= sun.rise && nowMin < sun.goldenMorning
      ? `Morning golden hour, until ${formatMinutes(sun.goldenMorning)}.`
      : sun.dawn != null && nowMin >= sun.dawn && nowMin < sun.rise
        ? 'Dawn twilight: the sky is getting light.'
        : sun.dusk != null && nowMin >= sun.set && nowMin < sun.dusk
          ? `Dusk twilight; dark by ${formatMinutes(sun.dusk)}.`
          : nowMin >= sun.rise && nowMin < sun.noon
            ? `The sun is highest at ${formatMinutes(sun.noon)}.`
            : nowMin >= sun.noon && nowMin < sun.set && sun.goldenEvening != null
              ? `Golden hour starts at ${formatMinutes(sun.goldenEvening)}.`
              : sun.dawn != null
                ? `First light around ${formatMinutes(sun.dawn)}.`
                : 'The sun is below the horizon.'
  // UV over the next 24 hours, and its peak (at night, tomorrow's midday).
  const uvPeak = extreme(hourly?.uv_index, (a, b) => a > b)

  const popSeries = day(hourly?.precipitation_probability)
  const popNow    = popSeries[0] ?? 0
  const popInfo   = getPrecipInfo(popNow)
  const popPeak   = Math.max(0, ...popSeries.filter(v => v != null))
  const rainAt    = popSeries.findIndex(v => v != null && v >= 50)
  const precipNote = rainAt === 0 ? 'Rain is likely right now.'
    : rainAt > 0 ? `Rain likely from around ${formatHour(hourlyTimes[rainAt], timezone)}.`
    : popPeak >= 20 ? `A slight chance of showers; up to ${popPeak}% later.`
    : 'No rain expected in the next 24 hours.'
  const stormAll  = hourly ? stormHours(hourly, hStart, Infinity, current.severe_storm) : []
  const stormDay  = stormAll.slice(0, 24)
  const stormNow  = stormAll[0] ?? null
  const stormNext = stormPeak(stormDay)
  const stormWeek = (() => {
    const out = []
    for (const h of stormAll) {
      const date = h.time.slice(0, 10)
      let d = out[out.length - 1]
      if (!d || d.date !== date) { d = { date, peak: h, thunder: false }; out.push(d) }
      else if (h.score > d.peak.score) d.peak = h
      if (h.thunderCode) d.thunder = true
    }
    return out.filter(d => d.date >= todayStr).slice(0, 7)
  })()
  const weekDay = (date) => date === todayStr ? 'Today'
    : new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short' })
  const stormGust = current.wind_gusts_10m ?? hourly?.wind_gusts_10m?.[hStart] ?? null
  const stormDayQuiet = !stormNext || stormNext.level.index === 0
  // The first hour above Minimal this week, for the aside when the next 24 hours are quiet.
  const stormWeekEnd = stormWeek[stormWeek.length - 1]?.date
  const stormNextActive = stormAll.find(h => h.level.index > 0 && h.time.slice(0, 10) <= stormWeekEnd) ?? null
  const aqiPeakDay = aqiPeak ? weekDay(aqiPeak[0].slice(0, 10)) : null

  // What to wear now, dressed for the weather outside rather than the hour's forecast.
  const local = placeNow(timezone)
  const wearHourly = hourlyAsNow(hourly, startIdx, liveCode)
  const outfit = buildBriefing({ hourly: wearHourly, daily, todayStr: local.todayStr, nowHour: Number(local.hourStr), day: 'today' })?.outfit ?? null

  // What's left of today, or tomorrow once it's nearly over.
  const nowHour = Number(local.hourStr)
  const goWin = activityWindow(wearHourly, { todayStr: local.todayStr, nowHour })
    ?? activityWindow(wearHourly, { todayStr: local.todayStr, nowHour, tomorrow: true })
  const ratings = rateActivities(wearHourly, goWin, airQuality?.hourly)

  const cardDefs = {
    activities: ratings ? { icon: <Footprints size={19} />, label: 'Activities' } : null,
    wear: outfit ? { icon: <Shirt size={19} />, label: 'Clothing' } : null,
    precip: {
      icon: <CloudRain size={19} />, label: 'Precipitation',
      value: `${Math.round(popNow)}%`,
      sub: <span style={{ color: popInfo.color, fontWeight: 600 }}>{popInfo.label}</span>,
      color: popInfo.color,
    },
    storm: stormNow ? {
      icon: stormNow.level.index >= 3 ? <AlertTriangle size={19} /> : <CloudLightning size={19} />, label: 'Storms',
      value: stormNow.level.label,
      sub: stormNow.level.index > 0 ? STORM_KIND_NAME[stormNow.kind] : 'Quiet',
      color: stormNow.level.color,
    } : null,
    humidity:   {
      icon: <Droplets size={19} />, label: 'Humidity',
      value: `${Math.round(current.relative_humidity_2m)}%`,
      sub: <span style={{ color: humInfo.color, fontWeight: 600 }}>{humInfo.label}</span>,
      color: humInfo.color,
    },
    wind: {
      icon: <WindTurbine size={19} />, label: 'Wind',
      value: `${unitText('wind', current.wind_speed_10m, units)} ${unitSuffix('wind', units)}`,
      sub: windDir,
      color: windInfo.color,
    },
    pressure: {
      icon: <Gauge size={19} />, label: 'Pressure',
      // "29.92 inHg" is too wide for the tile at full size — shrink just the unit.
      value: <>{unitText('pressure', pressure, units)}<span className="detail-value-unit"> {unitSuffix('pressure', units)}</span></>,
      sub: <span style={{ color: presInfo.color, fontWeight: 600 }}>{presInfo.label}</span>,
      color: presInfo.color,
    },
    visibility: {
      icon: <Eye size={19} />, label: 'Visibility',
      value: `${visibilityNow(current, units)} ${unitSuffix('visibility', units)}`,
      sub: <span style={{ color: visInfo.color, fontWeight: 600 }}>{visInfo.label}</span>,
      color: visInfo.color,
    },
    sun: {
      icon: <SunMoon size={19} />, label: 'Sun & Moon',
      color: skyTint,
      content: (
        <div className="sun-body">
          <div className="sun-main">
            {/* The sun while it's up, the moon from sunset to sunrise; each turns into the other. */}
            <div className="detail-icon" style={{ color: skyTint }}>
              <span className={`sun-tile-icon${sunUp ? '' : ' sun-tile-icon--night'}`}>
                <Sun size={19} className="sun-tile-glyph sun-tile-glyph--sun" />
                <Moon size={19} className="sun-tile-glyph sun-tile-glyph--moon" />
              </span>
            </div>
            <div className="detail-label">Sun &amp; Moon</div>
            <div className="detail-value" style={{ color: skyTint }}>{formatSpan(sunNext.mins)}</div>
            <div className="detail-sub detail-sub--expand">
              <span>{sunNext.label}</span>
              {expanded === 'sun' ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
            </div>
          </div>
          <div className="sun-times" style={{ color: skyTint }}>
            <span className="sun-time">
              <Sunrise size={13} className="sun-time-icon" />{sunrise}
            </span>
            <SunDial progress={sunProgress} sunFill={skyTint} />
            <span className="sun-time">
              <Sunset size={13} className="sun-time-icon" />{sunset}
            </span>
          </div>
        </div>
      ),
    },
    uv: {
      icon: uvHigh ? <AlertTriangle size={19} /> : <Sun size={19} />, label: 'UV Index',
      value: Math.round(uvCurrent),
      sub: <span style={{ color: uv.color, fontWeight: 600 }}>{uv.label}</span>,
      color: uv.color,
    },
    aqi: airQuality ? {
      icon: aqiBad ? <AlertTriangle size={19} /> : <Leaf size={19} />, label: 'Air Quality',
      value: airQuality.us_aqi,
      sub: aqiInfo?.label,
      color: aqiInfo?.color,
    } : null,
    averages: latitude != null && longitude != null ? {
      icon: <History size={19} />, label: 'Averages',
      value: climate?.value ?? '30 yrs',
      sub: climate?.note ?? 'Compare with past years',
    } : null,
  }

  // The same readings as one-line rows for the Details list (see DetailRow).
  const tint = (c, calm) => detailColor(colorCoding, c, calm)
  const windMph = current.wind_speed_10m
  const gustMph = current.wind_gusts_10m
  const readings = {
    stormIndex: stormNow?.level.index, dewF: dewNow, windMph, gustMph, hpa: pressure, miles: visMi,
    uv: uvCurrent, aqi: airQuality?.us_aqi,
  }
  // A level's fill and its number's color. Yellow, orange and red are only for what's filled:
  // white words go on the two solid fills, and a fine reading is green, or plain in alerts.
  const level = (id) => {
    const severity = colorCoding ? detailSeverity(id, readings) : 0
    if (severity) return { severity, tint: severity === 1 ? 'var(--cond-yellow)' : undefined }
    return { tint: colorCoding === 'all' ? 'var(--cond-green)' : undefined }
  }
  const gustsLead = detailSeverity('wind', readings) > detailSeverity('wind', { windMph })
  // When the tiles don't fill their rows, clothing takes up what's left, or else the last one does.
  const shownTiles = order.filter(key => cardDefs[key] != null && (key !== 'averages' || climate))
  const leftOver = shownTiles.length % columns
  const wideTile = leftOver === 0 ? null : shownTiles.includes('wear') ? 'wear' : shownTiles.at(-1)
  const wearing = outfit ? outfitPieces(outfit.item, outfit.accessory) : []
  const rowDefs = {
    activities: ratings ? {
      label: 'Activities', value: ratings.overall, note: `${scoreLabel(ratings.overall)}${goWin.tomorrow ? ' tomorrow' : ''}`,
      tint: tint(scoreColor(ratings.overall)),
    } : null,
    wear: outfit ? {
      label: 'Clothing', pieces: wearing,
      // On a row of its own there's room to name them all.
      ...(wideTile === 'wear' ? { value: outfitWords(outfit.item, outfit.accessory) } : { note: OUTFIT_SHORT[outfit.item][0] }),
      spoken: wearing.map(id => PIECE_LABELS[id]).join(', '),
    } : null,
    precip: {
      label: 'Precipitation', value: `${Math.round(popNow)}%`, note: popInfo.label,
      tint: tint(popInfo.color),
    },
    storm: stormNow ? {
      label: (stormNow.level.index > 0 && STORM_ROW_LABEL[stormNow.kind]) || 'Storm risk',
      value: stormNow.level.label,
      ...level('storm'),
    } : null,
    humidity: {
      label: 'Humidity', value: `${Math.round(current.relative_humidity_2m)}%`, note: humInfo.label,
      ...level('humidity'),
    },
    wind: {
      label: 'Wind', value: `${unitText('wind', windMph, units)} ${unitSuffix('wind', units)}`,
      note: gustsLead ? `gusts ${unitText('wind', gustMph, units)}` : windMph >= 1 ? `from ${windDir}` : null,
      ...level('wind'),
    },
    pressure: {
      label: 'Pressure', value: unitText('pressure', pressure, units),
      // The unit is on the opened page; it only stands in here until there is a trend.
      note: presTrend?.label ?? unitSuffix('pressure', units),
      ...level('pressure'),
    },
    visibility: {
      label: 'Visibility', value: `${visibilityNow(current, units)?.replace(/\.0$/, '') ?? '-'} ${unitSuffix('visibility', units)}`,
      note: visInfo.label,
      ...level('visibility'),
    },
    sun: {
      label: sunNext.label === 'until sunset' ? 'Sunset' : 'Sunrise',
      value: sunNext.label === 'until sunset' ? sunset : (nowMin < sun.rise ? sunrise : formatTime(daily.sunrise[1] ?? daily.sunrise[0], timezone)),
      // To the hour: with the minutes it's too long for a pill. The page has them.
      note: `in ${sunNext.mins >= 60 ? `${Math.round(sunNext.mins / 60)}h` : formatSpan(sunNext.mins)}`,
      Icon: sunNext.label === 'until sunset' ? Sunset : Sunrise,
    },
    uv: {
      label: 'UV index', value: Math.round(uvCurrent), note: uv.label,
      ...level('uv'),
    },
    aqi: airQuality ? {
      label: 'Air quality', value: airQuality.us_aqi,
      // The full name of this level is too long for a pill.
      note: aqiInfo?.label === 'Unhealthy for Sensitive Groups' ? 'Unhealthy for some' : aqiInfo?.label,
      ...level('aqi'),
    } : null,
    // Left out until there is a figure to show.
    averages: climate ? {
      label: 'Versus normal', value: climate.diff === 0 ? 'Average' : climate.value,
      note: climate.diff === 0 ? null : climate.diff > 0 ? 'warmer' : 'cooler',
      tint: tint(climate.diff > 0 ? 'var(--warm)' : climate.diff < 0 ? 'var(--cond-info)' : 'var(--cond-green)'),
    } : null,
  }

  const pct = (v) => `${Math.round(v)}%`
  const longDay = (date) => new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' })
  // The next 24 hours of a reading for HourChart, each with its level's name and color.
  // The hour it is now shows the live reading, `nowValue`, as the sentence above the chart does.
  const hours = (series, infoOf, subOf, nowValue = null) => {
    const row = (i) => {
      const value = (i === hStart ? nowValue : null) ?? series?.[i] ?? null
      const info = value == null ? {} : infoOf(value, i)
      return {
        key: hourly.time[i], time: hourly.time[i], now: i === hStart, on: true, value, sub: subOf?.(i) ?? null,
        label: info.label, color: info.color && ink(info.color),
      }
    }
    const last = hStart + hourlyTimes.length
    return {
      rows: hourlyTimes.map((_, i) => row(hStart + i)),
      end: hourly?.time[last] ? row(last) : null,
      day: '',
    }
  }

  // An extreme as one of the figures under a chart: the reading, and when.
  const fact = (label, peak, format) => ({ label, value: peak ? format(peak.v) : null, sub: peak && at(peak.time) })
  const highLow = (series, format, nowValue) => [
    fact('Highest', extreme(series, more, nowValue), format),
    fact('Lowest', extreme(series, less, nowValue), format),
  ]
  const uvStrong = (() => {
    const list = sliceNext(hourly?.uv_index, 24)
    const first = list.findIndex(v => v >= 3)
    if (first === -1) return null
    const after = list.findIndex((v, i) => i > first && !(v >= 3))
    const until = hourly.time[hStart + (after === -1 ? list.length : after)]
    return `${first === 0 ? 'Now' : formatHour(hourlyTimes[first], timezone)}${until ? ` to ${formatHour(until, timezone)}` : ''}`
  })()

  const detailBody = (key) => {
    switch (key) {
      case 'precip':
        return (
          <>
            <Lead text={`${Math.round(popNow)}% chance right now.`} note={precipNote} />
            <HourChart
              title="Chance of rain or snow" max={100} format={pct} color={ink('var(--cond-blue)')}
              {...hours(hourly?.precipitation_probability, getPrecipInfo, i => hourly?.precipitation?.[i + 1] || null)}
              formatSub={v => formatPrecip(v, units)} amounts="Amount each hour"
            />
            <Facts items={[
              { label: 'Today’s total', value: daily.precipitation_sum?.[0] != null ? formatPrecip(daily.precipitation_sum[0], units) : null },
              { label: 'Highest chance', value: `${popPeak}%` },
            ]} />
          </>
        )

      case 'storm': {
        if (!stormNow) return null
        const open = stormWeek.find(d => d.date === stormDayOpen)
        const from = open ? stormAll.findIndex(h => h.time.startsWith(open.date)) : 0
        const shown = open ? stormAll.filter(h => h.time.startsWith(open.date)) : stormDay
        const stormRow = (h) => ({
          ...h, key: h.time, now: h === stormNow, on: true, value: h.score, label: h.level.label, color: ink(h.level.color),
          sub: h.level.index > 0 ? STORM_KIND_NAME[h.kind] : null,
        })
        const next = stormAll[from + shown.length]
        const nextRisk = stormDayQuiet && stormNextActive
          ? ` ${stormNextActive.level.label} risk ${weekDay(stormNextActive.time.slice(0, 10))} at ${formatHour(stormNextActive.time, timezone)}.` : ''
        return (
          <>
            <Lead
              text={`${stormNow.level.label} risk right now.`}
              note={stormNote(stormNow, stormNext, stormNext ? formatHour(stormNext.time, timezone) : '') + nextRisk}
            />
            <HourChart
              key={open?.date ?? 'next'}
              title={!open ? 'Next 24 hours' : open.date === todayStr ? 'Rest of today' : longDay(open.date)}
              rows={shown.map(stormRow)} end={next ? stormRow(next) : null} day=""
              max={100} format={v => stormLevel(v).label} short={null} formatSub={v => v} runIcon={stormIconOf}
            />
            {stormWeek.length > 1 && (
              <LevelWeek
                title="This week" picked={open?.date ?? null}
                onPick={date => setStormDayOpen(date === stormDayOpen ? null : date)}
                days={stormWeek.map(d => {
                  const dayHours = stormAll.filter(h => h.time.startsWith(d.date))
                  return {
                    key: d.date, name: weekDay(d.date), label: d.peak.level.label, index: d.peak.level.index,
                    note: d.thunder ? 'thunder' : d.peak.level.index > 0 ? STORM_KIND_NAME[d.peak.kind].toLowerCase() : null,
                    color: ink(d.peak.level.color), pct: stormBarPct(d.peak), Icon: stormIconOf(dayHours),
                    canOpen: dayHours.length > 1,
                  }
                })}
              />
            )}
            <Facts items={[
              { label: 'Rain now', value: `${Math.round(popNow)}%` },
              { label: 'Gusts now', value: stormGust != null ? formatWind(stormGust, units) : null },
              { label: 'Storm energy', value: stormNow.cape != null ? `${Math.round(stormNow.cape).toLocaleString('en-US')} J/kg` : null },
            ]} />
            <p className="detail-facts-note">
              Risk goes past Minimal at a {STORM_THRESHOLDS.pop}% chance of rain,
              gusts of {formatWind(STORM_THRESHOLDS.gustMph, units)} or {STORM_THRESHOLDS.cape} J/kg.
            </p>
            {onStormCenter && (
              <button type="button" className="storm-center-link" onPointerDown={preloadStormCenter} onClick={() => leaveCover(dismissDetail, onStormCenter)}>
                Open Storm Center
              </button>
            )}
          </>
        )
      }

      case 'humidity':
        return (
          <>
            <Lead
              text={`${Math.round(current.relative_humidity_2m)}% right now.`}
              note={getHumidityNote(current.relative_humidity_2m, dewNow)}
            />
            <HourChart
              title="Humidity" max={100} format={pct}
              {...hours(hourly?.relative_humidity_2m, (v, i) => getHumidityInfo(v, i === hStart ? dewNow : dewPointF(hourly.temperature_2m?.[i], v)), null, current.relative_humidity_2m)}
            />
            {/* Feels-like is left to the current-weather card, which leads with it. */}
            <Facts items={[
              { label: 'Dew point', value: dewNow != null ? `${toTemp(dewNow, unit)}°` : null, sub: 'now' },
              ...highLow(hourly?.relative_humidity_2m, pct, current.relative_humidity_2m),
            ]} />
          </>
        )

      case 'wind':
        return (
          <>
            <Lead
              text={current.wind_speed_10m < 1 ? 'Calm right now.' : `${formatWind(current.wind_speed_10m, units)} from the ${windDir}.`}
              note={getWindNote(current.wind_speed_10m)}
            />
            <HourChart
              title={`Wind (${unitSuffix('wind', units)})`} format={v => formatWind(v, units)} short={v => unitText('wind', v, units)}
              max={Math.max(25, current.wind_speed_10m, ...sliceNext(hourly?.wind_speed_10m, 25).filter(Number.isFinite))}
              {...hours(hourly?.wind_speed_10m, v => ({ color: getWindInfo(v).color }), i => (i === hStart ? current.wind_direction_10m : null) ?? hourly?.wind_direction_10m?.[i], current.wind_speed_10m)}
              formatSub={getWindDirection}
              mark={r => r.sub != null && (
                <>
                  <Navigation2 size={16} style={{ transform: `rotate(${r.sub}deg)` }} />
                  {getWindDirection(r.sub)}
                </>
              )}
            />
            <Facts items={[
              { label: 'Gusts now', value: current.wind_gusts_10m != null ? formatWind(current.wind_gusts_10m, units) : null },
              fact('Strongest gust', gustPeak, v => formatWind(v, units)),
            ]} />
          </>
        )

      case 'pressure':
        return (
          <>
            <Lead
              text={`${formatPressure(pressure, units)}${presTrend ? ` and ${presTrend.label.toLowerCase()}` : ' right now'}.`}
              note={presTrend?.note}
            />
            <HourChart
              title={`Pressure (${unitSuffix('pressure', units)})`} span={12}
              format={v => formatPressure(v, units)} short={v => unitText('pressure', v, units)}
              {...hours(presSeries, getPressureInfo, null, pressure)}
            />
            <Facts items={[
              { label: 'Past 3 hours', value: presTrend ? formatUnitDelta('pressure', presTrend.delta, units) : null },
              ...highLow(presSeries, v => formatPressure(v, units), pressure),
            ]} />
          </>
        )

      case 'visibility':
        return (
          <>
            <Lead text={`${visibilityNow(current, units) ?? '-'} ${unitSuffix('visibility', units)} right now.`} note={getVisibilityNote(visMi)} />
            <HourChart
              title={`Visibility (${unitSuffix('visibility', units)})`} max={10 * METERS_PER_MILE}
              format={v => formatVisibility(v, units)} short={v => unitText('visibility', v, units)}
              {...hours(hourly?.visibility, v => getVisibilityInfo(v / METERS_PER_MILE), null, current.visibility)}
            />
            <Facts items={highLow(hourly?.visibility, v => formatVisibility(v, units), current.visibility)} />
          </>
        )

      case 'sun':
        return (
          <>
            <div className="detail-section">
              <div className="detail-section-label">Sun</div>
              <DetailSummary
                value={formatSpan(sunNext.mins)}
                label={sunNext.label} color={skyTint}
                note={sunNote}
              />
              <div className="sun-dial-wrap" style={{ color: skyTint }}>
                <SunPath dateIso={daily.sunrise[0]} latitude={latitude} rise={sun.rise} set={sun.set} now={nowMin} mono={!pageColors} />
              </div>
              <div className="sun-cover-times">
                <span className="sun-cover-time"><Sunrise size={14} style={{ color: skyTint }} aria-hidden="true" />{sunrise}</span>
                <span className="sun-cover-daylight">{formatSpan(dayLen)} of daylight</span>
                <span className="sun-cover-time"><Sunset size={14} style={{ color: skyTint }} aria-hidden="true" />{sunset}</span>
              </div>
              <DetailStats items={[
                { label: 'First light', value: sun.dawn != null ? formatMinutes(sun.dawn) : null },
                { label: 'Golden hour', value: sun.goldenEvening != null ? formatMinutes(sun.goldenEvening) : null, color: sunBase },
                { label: 'Last light', value: sun.dusk != null ? formatMinutes(sun.dusk) : null },
              ]} />
            </div>

            <div className="detail-section">
              <div className="detail-section-label">Moon</div>
              <div className="moon-cover-main">
                <DetailedMoon phase={moon.phase} south={(latitude ?? 0) < 0} size={104} className="moon-cover-art" />
                <div className="detail-summary-text">
                  <div className="detail-summary-label">{moon.name}</div>
                  <div className="moon-cover-pct">
                    <span className="moon-cover-pct-val">{Math.round(moon.illumination * 100)}%</span> illuminated
                  </div>
                  <div className="detail-summary-note">{moonNote}</div>
                </div>
              </div>
              <DetailStats items={[
                { label: 'Next full moon', value: `${moonDate(moon.nextFull)}, ${moonDays(moon.daysToFull)}` },
                { label: 'Next new moon', value: `${moonDate(moon.nextNew)}, ${moonDays(moon.daysToNew)}` },
                { label: 'Moon age', value: `${moonAge} ${moonAge === 1 ? 'day' : 'days'}` },
              ]} />
            </div>
          </>
        )

      case 'uv':
        return (
          <>
            <Lead
              text={uvIsDay[0] === 0 ? 'No UV right now.' : `UV index ${Math.round(uvCurrent)} right now.`}
              note={uvIsDay[0] === 0 ? null : getUVNote(uvCurrent)}
            />
            <HourChart
              title="UV index" max={11} format={v => String(Math.round(v))}
              {...hours(hourly?.uv_index, getUVLabel)}
            />
            <Facts items={[
              fact('Peak', uvPeak?.v > 0 ? uvPeak : null, v => String(Math.round(v))),
              { label: '3 or higher', value: uvStrong ?? 'None' },
            ]} />
          </>
        )

      case 'aqi':
        return airQuality ? (
          <>
            <div className="aqi-main">
              <div className="aqi-number" style={{ color: aqiInfo.color }}>{airQuality.us_aqi}</div>
              <div className="aqi-info">
                <div className="aqi-status" style={{ color: aqiInfo.color }}>{aqiInfo.label}</div>
                <div className="aqi-sublabel">US AQI</div>
              </div>
              {aqiHazardous && (
                <ShieldAlert className="aqi-mask-icon" size={26} style={{ color: aqiInfo.color }} aria-label="Wear a mask outdoors">
                  <title>Wear a mask outdoors</title>
                </ShieldAlert>
              )}
            </div>
            <div className="aqi-scale">
              <div className="aqi-gradient-bar">
                <div className="aqi-marker" style={{ left: `${markerPct}%`, background: aqiInfo.color }} />
              </div>
            </div>
            <div className="detail-summary-note">{getAQINote(airQuality.us_aqi)}</div>
            {aqiMain && (
              <div className="aqi-driver">
                Driven mainly by <strong>{aqiMain.name}</strong>, {aqiMain.desc.toLowerCase()}.
              </div>
            )}
            {pollutants.length > 0 && (
              <div className="detail-section">
                <div className="detail-section-label">
                  Pollutants
                  <span className="detail-section-aside">µg/m³</span>
                </div>
                <div className="aqi-polls">
                  {pollutants.map(p => (
                    <div key={p.key} className="aqi-poll">
                      <div className="aqi-poll-top">
                        <span className="aqi-poll-name">{p.name}</span>
                        <span className="aqi-poll-val">{p.value >= 1000 ? Math.round(p.value) : p.value.toFixed(1)}</span>
                      </div>
                      <span className="aqi-poll-track">
                        <span
                          className="aqi-poll-fill"
                          style={{ width: `${Math.max(p.ratio * 100, 2)}%`, background: ink(getAQIInfo(p.aqi).color) }}
                        />
                      </span>
                      <span className="aqi-poll-desc">{p.desc}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {aqiSeries.length > 1 && (
              <div className="detail-section">
                <div className="detail-section-label">
                  AQI outlook
                  <span className="detail-section-aside">
                    Peak <span style={{ color: getAQIInfo(aqiPeak[1]).color, fontWeight: 600 }}>{Math.round(aqiPeak[1])}</span>
                    {aqiPeakDay === 'Today' ? ' today' : ` ${aqiPeakDay}`}
                  </span>
                </div>
                <AqiOutlookChart series={aqiSeries} dayName={weekDay} ink={ink} />
              </div>
            )}
          </>
        ) : null

      case 'wear':
        return (
          <ChipDetails
            snap={{ kind: 'wear', live: true, hourly: wearHourly, daily, fromHour: Number(local.hourStr), nowIso: local.nowIso }}
            unit={unit} units={units} mono={!pageColors}
          />
        )

      case 'activities':
        return <ActivitiesPage hourly={wearHourly} aqHourly={airQuality?.hourly} todayStr={local.todayStr} nowHour={nowHour} mono={!pageColors} />

      case 'averages':
        return (
          <ClimateView
            latitude={latitude}
            longitude={longitude}
            timezone={timezone}
            daily={daily}
            hourly={hourly}
            unit={unit}
            units={units}
            colorCoding={pageColors}
          />
        )

      default:
        return null
    }
  }

  const openDef = expanded ? cardDefs[expanded] : null

  return (
    <div ref={cardRef} className={`card card--details${colorCoding ? '' : ' card--details--mono'}`}>
      <div className="section-label">Details</div>
      <div className="details-list" style={{ '--detail-cols': columns }}>
        {shownTiles.map(key => (
            <DetailRow
              key={key}
              {...rowDefs[key]}
              span={key === wideTile ? columns - leftOver + 1 : 1}
              onClick={() => openDetail(key)}
            />
        ))}
      </div>

      {expanded && (
        <DetailCover
          variant="details"
          closing={closing}
          title={openDef?.label ?? 'Details'}
          icon={openDef?.icon}
          iconStyle={openDef?.color ? { color: openDef.color } : undefined}
          onClose={dismissDetail}
          bodyClass={`detail-cover-body--${expanded}`}
        >
          {detailBody(expanded)}
        </DetailCover>
      )}
    </div>
  )
})
