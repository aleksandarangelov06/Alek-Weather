import { memo, useState, useRef, useEffect } from 'react'
import { Droplets, Eye, Flower2, Gauge, Moon, Sun, Sunrise, Sunset, Leaf, AlertTriangle, ShieldAlert, ChevronDown, ChevronUp, ChevronRight, Navigation2, CloudRain, CloudLightning, CloudMoon, CloudSnow, CloudSun, History, SunMoon, Wind } from 'lucide-react'
import { ClimateView } from './ClimateView'
import { useClimateGlance } from '../utils/climate'
import { DEFAULT_TILE_ORDER } from '../utils/detailTiles'
import { WindTurbine } from './WindTurbine'
import { getWindDirection, getUVLabel, formatTime, formatHour, toTemp, sunColor, SUN_ORANGE, MOON_TINT } from '../utils/weatherCodes'
import {
  getAQIInfo, getAQINote, getHumidityInfo, getHumidityNote, getPrecipInfo, getPressureInfo, getPressureTrend,
  getUVNote, getVisibilityInfo, getVisibilityNote, getWindInfo, getWindNote, getPollenInfo, pollenOutlook,
} from '../utils/conditions'
import { formatPrecip, formatUnitDelta, unitSuffix, unitText, unitValue } from '../utils/units'
import { coverAsPage, coverFrom, useCoverHistory } from '../utils/detailCover'
import { DetailCover } from './DetailCover'
import { aqiDriver, pollutantReadings } from '../utils/airQuality'
import { STORM_KIND_NAME, STORM_THRESHOLDS, stormHours, stormNote, stormPartColor, stormParts, stormPeak } from '../utils/stormRisk'
import { Sparkline } from './web/Sparkline'
import { smoothPath, useMeasure } from './web/chartUtils'
import { formatMinutes, formatSpan, isoMinutes, sunTimes } from '../utils/sunTimes'
import { getMoonInfo } from '../utils/moon'
import { DetailedMoon } from './DetailedMoon'
import { SunPath } from './SunPath'

const METERS_PER_MILE = 1609.34

const TIMELINE_HOURS = 8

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

function DetailChart({ values, times, timezone, color, step, format }) {
  const [ref, width] = useMeasure()
  const clean = values.filter(v => v != null && Number.isFinite(v))
  if (clean.length < 2 || Math.min(...clean) === Math.max(...clean)) return null
  return (
    <div className="detail-chart" ref={ref}>
      <Sparkline values={values} width={width} height={52} color={color} step={step} />
      <div className="detail-chart-axis">
        <span>Now</span>
        <span className="detail-chart-range">{format(Math.min(...clean))} – {format(Math.max(...clean))}</span>
        <span>{times.length ? formatHour(times[times.length - 1], timezone) : ''}</span>
      </div>
    </div>
  )
}

function StormIcon({ kind, quiet, isDay = true, size }) {
  if (quiet) return isDay ? <CloudSun size={size} /> : <CloudMoon size={size} />
  if (kind === 'rain') return <CloudRain size={size} />
  if (kind === 'snow') return <CloudSnow size={size} />
  if (kind === 'wind') return <Wind size={size} />
  return <CloudLightning size={size} />
}

// Minimal is one level, so its bars all sit at the same stub: a longer bar always means a higher level.
const stormBarPct = (h) => (h.level.index > 0 ? Math.max(h.score, 3) : 3)

function StormHourlyChart({ hours, timezone, ink, fromNow = true, label = 'Storm risk over the next 24 hours' }) {
  if (hours.length < 2) return null
  const last = hours.length - 1
  const name = (h, i) => (i === 0 && fromNow ? 'Now' : formatHour(h.time, timezone))
  // A label every six hours, and one on the last hour so the right edge has a time too;
  // any label too close to the next one is dropped.
  const marks = new Set([0])
  for (let i = 6; i <= last; i += 6) if (last - i >= 4) marks.add(i)
  if (last - Math.max(...marks) >= 4) marks.add(last)
  return (
    <div className="storm-chart" role="img" aria-label={label}>
      <div className="storm-chart-bars">
        {hours.map((h, i) => (
          <div
            key={h.time}
            className="storm-chart-col"
            title={`${name(h, i)}: ${h.level.label}${h.level.index > 0 ? `, ${STORM_KIND_NAME[h.kind].toLowerCase()}` : ''}`}
          >
            {h.thunderCode && <CloudLightning size={11} className="storm-chart-bolt" style={{ color: ink('var(--cond-orange)') }} />}
            <span className="storm-chart-bar" style={{ height: `${stormBarPct(h)}%`, background: ink(h.level.color) }} />
          </div>
        ))}
      </div>
      <div className="storm-chart-axis">
        {hours.map((h, i) => (
          <span key={h.time} className={i === last ? 'storm-chart-axis-end' : undefined}>
            {marks.has(i) ? name(h, i) : ''}
          </span>
        ))}
      </div>
    </div>
  )
}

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

// One reading in the Details list: its name, then the value with a short note after it.
// Color only marks a reading worth noticing (`tint`); the rest stay in the text color.
function DetailRow({ label, value, note, tint, onClick, isExpanded }) {
  return (
    <button
      type="button"
      className={`detail-row${isExpanded ? ' detail-row--active' : ''}`}
      onClick={onClick}
      aria-expanded={isExpanded}
    >
      <span className="detail-row-text">
        <span className="detail-row-label">{label}</span>
        <span className="detail-row-value" style={tint ? { color: tint } : undefined}>
          {value}
          {note != null && note !== '' && <span className="detail-row-note"> {note}</span>}
        </span>
      </span>
      <ChevronRight size={15} className="detail-row-chevron" aria-hidden="true" />
    </button>
  )
}

const COVER_OUT_MS = 400

// `order` is the tiles' order, set in Settings > Tiles > Details (see utils/detailTiles).
export const WeatherDetails = memo(function WeatherDetails({ latitude, longitude, current, daily, hourly, timezone, unit, units, airQuality, colorCoding = true, order = DEFAULT_TILE_ORDER }) {
  const [expanded, setExpanded] = useState(null)
  const [closing, setClosing] = useState(false)
  // The tapped tile's box, which the cover grows out of (see coverFrom).
  const [from, setFrom] = useState(() => coverFrom(null))
  const [asPage, setAsPage] = useState(false)
  // The day opened in the Storms view's week list, to show its hours.
  const [stormDayOpen, setStormDayOpen] = useState(null)
  const cardRef = useRef(null)
  const closeTimer = useRef(null)

  const closeDetail = () => {
    setClosing(true)
    clearTimeout(closeTimer.current)
    closeTimer.current = setTimeout(() => { setExpanded(null); setClosing(false) }, COVER_OUT_MS)
  }

  const dismissDetail = useCoverHistory(expanded !== null && !closing, closeDetail)

  const openDetail = (key, e) => {
    if (expanded === key) { dismissDetail(); return }
    setFrom(coverFrom(e?.currentTarget, '.card--details'))
    setAsPage(coverAsPage())
    clearTimeout(closeTimer.current)
    setClosing(false)
    setExpanded(key)
  }

  useEffect(() => () => clearTimeout(closeTimer.current), [])

  // Today's high against the stored normals, if this place has any yet (opening the tile loads them).
  const climate = useClimateGlance({ latitude, longitude, timezone, high: daily.temperature_2m_max?.[0], unit })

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

  // Pollen, only where it's published (Europe): its own tile, off the card elsewhere.
  const pollen = getPollenInfo(airQuality)

  const humInfo  = getHumidityInfo(current.relative_humidity_2m)
  const presInfo = getPressureInfo(current.surface_pressure)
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

  const fmt = (time, i) => i === 0 ? 'Now' : formatHour(time, timezone)

  // UV — daytime only
  const uvValues = hourly ? sliceNext(hourly.uv_index, 24) : []
  const uvIsDay  = hourly ? sliceNext(hourly.is_day, 24) : []
  const isCurrentDaytime = uvIsDay[0] === 1
  const uvDaytimeItems = hourlyTimes
    .map((time, i) => ({ time, uv: uvValues[i] ?? 0 }))
    .filter((_, i) => uvIsDay[i] === 1)
    .slice(0, 6)
  const uvCurrent = uvValues.length > 0 ? (uvValues[0] ?? current.uv_index) : current.uv_index
  const uv = getUVLabel(uvCurrent)
  // UV > 7 is "Very High"/"Extreme" — swap the sun for a warning symbol.
  const uvHigh = uvCurrent > 7

  const sunTint = (p) => colorCoding ? sunColor(p) : 'var(--text-primary)'
  const sunUp = sunProgress >= 0 && sunProgress <= 1
  const moonTint = colorCoding ? MOON_TINT : 'var(--text-primary)'
  const sunBase = colorCoding ? SUN_ORANGE : 'var(--text-primary)'
  // The Sun & Moon tile and its opened view follow the sky: the sun's colour by day (orange low, yellow
  // high), the moon's after sunset.
  const skyTint = sunUp ? sunTint(sunProgress) : moonTint

  // Wind
  const windSpeeds = hourly?.wind_speed_10m ? sliceNext(hourly.wind_speed_10m, TIMELINE_HOURS) : []
  const windDirs   = hourly?.wind_direction_10m ? sliceNext(hourly.wind_direction_10m, TIMELINE_HOURS) : []
  const windTimes  = windSpeeds.length > 0 ? sliceNext(hourly.time, TIMELINE_HOURS) : []

  // Humidity
  const humValues = hourly?.relative_humidity_2m ? sliceNext(hourly.relative_humidity_2m, TIMELINE_HOURS) : []
  const humTimes  = humValues.length > 0 ? sliceNext(hourly.time, TIMELINE_HOURS) : []

  const presValues = hourly?.surface_pressure ? sliceNext(hourly.surface_pressure, TIMELINE_HOURS) : []
  const presTimes  = presValues.length > 0 ? sliceNext(hourly.time, TIMELINE_HOURS) : []
  const presTrend  = getPressureTrend(hourly, hStart)

  // Visibility
  const visValues = hourly?.visibility ? sliceNext(hourly.visibility, TIMELINE_HOURS) : []
  const visTimes  = visValues.length > 0 ? sliceNext(hourly.time, TIMELINE_HOURS) : []

  // The 24-hour window behind each cover's chart, and the extremes in it.
  const day = (arr) => sliceNext(arr, 24)
  const at = (time) => time === hourlyTimes[0] ? 'now' : `at ${formatHour(time, timezone)}`
  const extreme = (arr, pick) => day(arr).reduce((best, v, i) => {
    if (v == null || !Number.isFinite(v)) return best
    return !best || pick(v, best.v) ? { v, time: hourlyTimes[i] } : best
  }, null)
  const gustPeak = extreme(hourly?.wind_gusts_10m, (a, b) => a > b)
  const visLow   = extreme(hourly?.visibility, (a, b) => a < b)
  // The chart colour follows colour coding like the rest of the card.
  const ink = (c) => colorCoding ? c : 'var(--text-primary)'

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
  const popTimes  = sliceNext(hourly?.time, TIMELINE_HOURS)
  const popNext   = sliceNext(hourly?.precipitation_probability, TIMELINE_HOURS)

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
  const thunderDays = stormWeek.filter(d => d.thunder)
  const stormiestDay = stormWeek.reduce((best, d) => (!best || d.peak.score > best.peak.score ? d : best), null)
  const stormGust = current.wind_gusts_10m ?? hourly?.wind_gusts_10m?.[hStart] ?? null
  const stormDayQuiet = !stormNext || stormNext.level.index === 0
  const stormDayEnd = stormDay[stormDay.length - 1]
  // The first hour above Minimal this week, for the aside when the next 24 hours are quiet.
  const stormWeekEnd = stormWeek[stormWeek.length - 1]?.date
  const stormNextActive = stormAll.find(h => h.level.index > 0 && h.time.slice(0, 10) <= stormWeekEnd) ?? null
  const weekIcons = stormWeek.some(d => d.peak.level.index > 0 || d.thunder)
  const aqiPeakDay = aqiPeak ? weekDay(aqiPeak[0].slice(0, 10)) : null

  const pollenDays = pollen ? pollenOutlook(airQuality?.hourly, todayStr) : []

  const cardDefs = {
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
      value: `${current.relative_humidity_2m}%`,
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
      value: <>{unitText('pressure', current.surface_pressure, units)}<span className="detail-value-unit"> {unitSuffix('pressure', units)}</span></>,
      sub: <span style={{ color: presInfo.color, fontWeight: 600 }}>{presInfo.label}</span>,
      color: presInfo.color,
    },
    visibility: {
      icon: <Eye size={19} />, label: 'Visibility',
      value: `${unitText('visibility', current.visibility, units)} ${unitSuffix('visibility', units)}`,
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
    pollen: pollen ? {
      icon: <Flower2 size={19} />, label: 'Pollen',
      value: pollen.worst.label,
      sub: pollen.worst.level > 0 ? pollen.worst.name : 'Nothing in the air',
      color: pollen.worst.color,
    } : null,
    averages: latitude != null && longitude != null ? {
      icon: <History size={19} />, label: 'Averages',
      value: climate?.value ?? '30 yrs',
      sub: climate?.note ?? 'Compare with past years',
    } : null,
  }

  // The same readings as one-line rows for the Details list (see DetailRow). A tint is
  // kept only past a level that changes plans, so the list isn't a wall of color.
  const notable = (on, c) => (colorCoding && on ? c : undefined)
  const windMph = current.wind_speed_10m
  const rowDefs = {
    precip: {
      label: 'Precipitation', value: `${Math.round(popNow)}%`, note: popInfo.label,
      tint: notable(popNow >= 30, popInfo.color),
    },
    storm: stormNow ? {
      label: 'Storms', value: stormNow.level.label,
      note: stormNow.level.index > 0 ? STORM_KIND_NAME[stormNow.kind] : null,
      tint: notable(stormNow.level.index > 0, stormNow.level.color),
    } : null,
    humidity: {
      label: 'Humidity', value: `${current.relative_humidity_2m}%`, note: null,
    },
    wind: {
      label: 'Wind', value: `${unitText('wind', windMph, units)} ${unitSuffix('wind', units)}`, note: windDir,
      tint: notable(windMph >= 20, windInfo.color),
    },
    pressure: {
      label: 'Pressure', value: unitText('pressure', current.surface_pressure, units),
      note: [unitSuffix('pressure', units), presTrend?.label?.toLowerCase()].filter(Boolean).join(', '),
    },
    visibility: {
      label: 'Visibility', value: `${unitText('visibility', current.visibility, units)} ${unitSuffix('visibility', units)}`,
      note: visMi < 3 ? visInfo.label : null,
      tint: notable(visMi < 3, visInfo.color),
    },
    sun: {
      label: sunNext.label === 'until sunset' ? 'Sunset' : 'Sunrise',
      value: sunNext.label === 'until sunset' ? sunset : (nowMin < sun.rise ? sunrise : formatTime(daily.sunrise[1] ?? daily.sunrise[0], timezone)),
      note: `in ${formatSpan(sunNext.mins)}`,
    },
    uv: {
      label: 'UV index', value: Math.round(uvCurrent), note: uv.label,
      tint: notable(uvCurrent >= 6, uv.color),
    },
    aqi: airQuality ? {
      label: 'Air quality', value: airQuality.us_aqi, note: aqiInfo?.label,
      tint: notable(airQuality.us_aqi > 50, aqiInfo?.color),
    } : null,
    pollen: pollen ? {
      label: 'Pollen', value: pollen.worst.label, note: pollen.worst.level > 0 ? pollen.worst.name : null,
      tint: notable(pollen.worst.level >= 2, pollen.worst.color),
    } : null,
    averages: latitude != null && longitude != null ? {
      label: 'Compared to normal', value: climate?.value ?? '30 yrs', note: climate?.note ? climate.note.toLowerCase() : 'past years',
    } : null,
  }

  const detailBody = (key) => {
    switch (key) {
      case 'precip':
        return (
          <>
            <DetailSummary
              value={Math.round(popNow)} unit="%"
              label={popInfo.label} color={popInfo.color}
              note={precipNote}
            />
            <DetailChart
              values={popSeries} times={hourlyTimes} timezone={timezone}
              color={ink(popInfo.color)} step={10} format={v => `${Math.round(v)}%`}
            />
            <DetailStats items={[
              { label: 'Today’s total', value: daily.precipitation_sum?.[0] != null ? formatPrecip(daily.precipitation_sum[0], units) : null },
              { label: 'Peak next 24h', value: `${popPeak}%`, color: getPrecipInfo(popPeak).color },
            ]} />
            {popTimes.length > 0 && (
              <div className="detail-section hour-section">
                <div className="detail-section-label">Next {TIMELINE_HOURS} hours</div>
                <div className="uv-timeline hour-grid">
                {popTimes.map((time, i) => {
                  const val  = popNext[i] ?? 0
                  const info = getPrecipInfo(val)
                  return (
                    <div key={i} className="uv-timeline-item">
                      <span className="uv-tl-time">{fmt(time, i)}</span>
                      <span className="uv-tl-val" style={{ color: info.color }}>{Math.round(val)}%</span>
                      <span className="uv-tl-lbl" style={{ color: info.color }}>{info.label}</span>
                    </div>
                  )
                })}
                </div>
              </div>
            )}
          </>
        )

      case 'storm':
        return stormNow ? (
          <>
            <div className="detail-summary">
              <div className="storm-badge" style={{ color: stormNow.level.color }}>
                <StormIcon
                  kind={stormNow.kind} quiet={stormNow.level.index === 0}
                  isDay={hourly?.is_day?.[hStart] !== 0} size={30}
                />
              </div>
              <div className="detail-summary-text">
                <div className="detail-summary-label" style={{ color: stormNow.level.color }}>{stormNow.level.label} risk</div>
                <div className="detail-summary-note">
                  {stormNote(stormNow, stormNext, stormNext ? formatHour(stormNext.time, timezone) : '')}
                </div>
              </div>
            </div>
            {/* The three things the level is made of, as they stand now. Each stays uncoloured
                until it is big enough to lift the level past Minimal by itself. */}
            <DetailStats items={[
              { label: 'Rain', value: `${Math.round(popNow)}%`, color: stormPartColor(stormNow.parts.wet) },
              {
                label: 'Gusts',
                value: stormGust != null
                  ? <>{unitText('wind', stormGust, units)}<span className="detail-stat-unit"> {unitSuffix('wind', units)}</span></>
                  : null,
                color: stormGust != null ? stormPartColor(stormParts({ gust: stormGust }).wind) : undefined,
              },
              {
                label: 'Energy',
                value: stormNow.cape != null
                  ? <>{Math.round(stormNow.cape).toLocaleString('en-US')}<span className="detail-stat-unit"> J/kg</span></>
                  : null,
                color: stormNow.cape != null ? stormPartColor(stormParts({ cape: stormNow.cape }).thunder) : undefined,
              },
            ]} />
            <p className="storm-stats-note">
              Risk rises past Minimal with a {STORM_THRESHOLDS.pop}% chance of rain,
              gusts of {unitText('wind', STORM_THRESHOLDS.gustMph, units)} {unitSuffix('wind', units)},
              or {STORM_THRESHOLDS.cape} J/kg of energy.
            </p>
            {stormDay.length > 1 && (
              <div className="detail-section">
                <div className="detail-section-label">
                  Next 24 hours
                  <span className="detail-section-aside">
                    {!stormDayQuiet
                      ? <>Peak <span style={{ color: ink(stormNext.level.color), fontWeight: 600 }}>{stormNext.level.label}</span> {at(stormNext.time)}</>
                      : stormNextActive
                        ? <>Next <span style={{ color: ink(stormNextActive.level.color), fontWeight: 600 }}>{stormNextActive.level.label}</span> {weekDay(stormNextActive.time.slice(0, 10))} {formatHour(stormNextActive.time, timezone)}</>
                        : 'Quiet all week'}
                  </span>
                </div>
                {stormDayQuiet ? (
                  // Nothing to chart: one quiet strip instead of 24 identical stubs.
                  <div className="storm-quiet">
                    <span className="storm-quiet-strip" style={{ background: ink(stormNow.level.color) }} />
                    <div className="storm-quiet-axis">
                      <span>Now</span>
                      <span>
                        Quiet through {formatHour(stormDayEnd.time, timezone)}
                        {stormDayEnd.time.slice(0, 10) === todayStr ? '' : ' tomorrow'}
                      </span>
                    </div>
                  </div>
                ) : (
                  <StormHourlyChart hours={stormDay} timezone={timezone} ink={ink} />
                )}
              </div>
            )}
            {stormWeek.length > 1 && (
              <div className="detail-section">
                <div className="detail-section-label">
                  This week
                  <span className="detail-section-aside">
                    {thunderDays.length ? `Thunder ${thunderDays.map(d => weekDay(d.date)).join(', ')}`
                      : stormiestDay.peak.level.index > 0
                        ? <><span style={{ color: ink(stormiestDay.peak.level.color), fontWeight: 600 }}>{stormiestDay.peak.level.label}</span> risk {weekDay(stormiestDay.date)}</>
                        : 'A quiet week'}
                  </span>
                </div>
                <div className={`storm-week${weekIcons ? '' : ' storm-week--plain'}`}>
                  {stormWeek.map(d => {
                    const { level, kind } = d.peak
                    const dayHours = stormAll.filter(h => h.time.startsWith(d.date))
                    const canOpen = dayHours.length > 1
                    const open = canOpen && stormDayOpen === d.date
                    return (
                      <div key={d.date} className="storm-week-item">
                        <button
                          type="button"
                          className={`storm-week-row${open ? ' storm-week-row--open' : ''}`}
                          aria-expanded={canOpen ? open : undefined}
                          disabled={!canOpen}
                          onClick={() => setStormDayOpen(open ? null : d.date)}
                        >
                          <span className="storm-week-day">{weekDay(d.date)}</span>
                          {weekIcons && (
                            <span className="storm-week-icon" style={{ color: ink(level.color) }}>
                              {(level.index > 0 || d.thunder) && (
                                <StormIcon kind={d.thunder ? 'thunder' : kind} size={15} />
                              )}
                            </span>
                          )}
                          <span className="storm-week-track">
                            <span className="storm-week-fill" style={{ width: `${stormBarPct(d.peak)}%`, background: ink(level.color) }} />
                          </span>
                          <span className="storm-week-lbl" style={{ color: ink(level.color) }}>
                            {level.label}
                            {canOpen && <ChevronDown size={12} className="storm-week-chevron" aria-hidden="true" />}
                          </span>
                        </button>
                        {open && (
                          <div className="storm-week-hours">
                            <StormHourlyChart
                              hours={dayHours} timezone={timezone} ink={ink}
                              fromNow={d.date === todayStr}
                              label={`Storm risk by hour, ${weekDay(d.date)}`}
                            />
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </>
        ) : null

      case 'humidity':
        return (
          <>
            <DetailSummary
              value={current.relative_humidity_2m} unit="%"
              label={humInfo.label} color={humInfo.color}
              note={getHumidityNote(current.relative_humidity_2m)}
            />
            <DetailChart
              values={day(hourly?.relative_humidity_2m)} times={hourlyTimes} timezone={timezone}
              color={ink(humInfo.color)} step={10} format={v => `${Math.round(v)}%`}
            />
            {/* Feels-like is left to the current-weather card, which leads with it. */}
            <DetailStats items={[
              { label: 'Dew point', value: current.dew_point_2m != null ? `${toTemp(current.dew_point_2m, unit)}°` : null },
            ]} />
            {humTimes.length > 0 && (
              <div className="detail-section hour-section">
                <div className="detail-section-label">Next {TIMELINE_HOURS} hours</div>
                <div className="uv-timeline hour-grid">
                {humTimes.map((time, i) => {
                  const val  = humValues[i] ?? 0
                  const info = getHumidityInfo(val)
                  return (
                    <div key={i} className="uv-timeline-item">
                      <span className="uv-tl-time">{fmt(time, i)}</span>
                      <span className="uv-tl-val" style={{ color: info.color }}>{Math.round(val)}%</span>
                      <span className="uv-tl-lbl" style={{ color: info.color }}>{info.label}</span>
                    </div>
                  )
                })}
                </div>
              </div>
            )}
          </>
        )

      case 'wind':
        return (
          <>
            <DetailSummary
              value={unitText('wind', current.wind_speed_10m, units)} unit={` ${unitSuffix('wind', units)}`}
              label={`From the ${windDir}`} color={windInfo.color}
              note={getWindNote(current.wind_speed_10m)}
            />
            <DetailChart
              values={day(hourly?.wind_speed_10m)} times={hourlyTimes} timezone={timezone}
              color={ink(windInfo.color)} step={5} format={v => `${unitText('wind', v, units)} ${unitSuffix('wind', units)}`}
            />
            {/* No separate direction: the heading says it, and the hours show it. */}
            <DetailStats items={[
              { label: 'Gusts', value: current.wind_gusts_10m != null ? `${unitText('wind', current.wind_gusts_10m, units)} ${unitSuffix('wind', units)}` : null },
              {
                label: 'Strongest gust',
                value: gustPeak ? `${unitText('wind', gustPeak.v, units)} ${unitSuffix('wind', units)} ${at(gustPeak.time)}` : null,
                color: gustPeak ? getWindInfo(gustPeak.v).color : undefined,
              },
            ]} />
            {windTimes.length > 0 && (
              <div className="detail-section hour-section">
                <div className="detail-section-label">Next {TIMELINE_HOURS} hours</div>
                <div className="uv-timeline hour-grid">
                {windTimes.map((time, i) => {
                  const speed   = windSpeeds[i] ?? 0
                  const degrees = windDirs[i] ?? 0
                  const wInfo   = getWindInfo(speed)
                  return (
                    <div key={i} className="uv-timeline-item">
                      <span className="uv-tl-time">{fmt(time, i)}</span>
                      <Navigation2
                        size={wInfo.size}
                        style={{ color: wInfo.color, transform: `rotate(${degrees}deg)`, flexShrink: 0 }}
                      />
                      <span className="uv-tl-val" style={{ color: wInfo.color }}>{unitValue('wind', speed, units)}</span>
                      <span className="uv-tl-lbl" style={{ color: 'var(--text-secondary)' }}>{getWindDirection(degrees)}</span>
                    </div>
                  )
                })}
                </div>
              </div>
            )}
          </>
        )

      case 'pressure':
        return (
          <>
            <DetailSummary
              value={unitText('pressure', current.surface_pressure, units)} unit={` ${unitSuffix('pressure', units)}`}
              label={presInfo.label} color={presInfo.color}
              note={presTrend?.note ?? 'Pressure is near the seasonal average.'}
            />
            <DetailChart
              values={day(hourly?.surface_pressure)} times={hourlyTimes} timezone={timezone}
              color={ink(presInfo.color)} step={2} format={v => unitText('pressure', v, units)}
            />
            <DetailStats items={[
              { label: 'Trend', value: presTrend?.label },
              {
                label: '3 hr change',
                value: presTrend ? formatUnitDelta('pressure', presTrend.delta, units) : null,
              },
            ]} />
            {presTimes.length > 0 && (
              <div className="detail-section hour-section">
                <div className="detail-section-label">Next {TIMELINE_HOURS} hours</div>
                <div className="uv-timeline hour-grid">
                {presTimes.map((time, i) => {
                  const val  = presValues[i] ?? 0
                  const info = getPressureInfo(val)
                  return (
                    <div key={i} className="uv-timeline-item">
                      <span className="uv-tl-time">{fmt(time, i)}</span>
                      <span className="uv-tl-val uv-tl-val--sm" style={{ color: info.color }}>{unitText('pressure', val, units)}</span>
                      <span className="uv-tl-lbl" style={{ color: info.color }}>{info.label}</span>
                    </div>
                  )
                })}
                </div>
              </div>
            )}
          </>
        )

      case 'visibility':
        return (
          <>
            <DetailSummary
              value={unitText('visibility', current.visibility, units)} unit={` ${unitSuffix('visibility', units)}`}
              label={visInfo.label} color={visInfo.color}
              note={getVisibilityNote(visMi)}
            />
            <DetailChart
              values={day(hourly?.visibility)} times={hourlyTimes} timezone={timezone}
              color={ink(visInfo.color)} step={METERS_PER_MILE}
              format={v => `${unitText('visibility', v, units)} ${unitSuffix('visibility', units)}`}
            />
            <DetailStats items={[
              {
                label: 'Lowest',
                value: visLow ? `${unitText('visibility', visLow.v, units)} ${unitSuffix('visibility', units)} ${at(visLow.time)}` : null,
                color: visLow ? getVisibilityInfo(visLow.v / METERS_PER_MILE).color : undefined,
              },
            ]} />
            {visTimes.length > 0 && (
              <div className="detail-section hour-section">
                <div className="detail-section-label">Next {TIMELINE_HOURS} hours</div>
                <div className="uv-timeline hour-grid">
                {visTimes.map((time, i) => {
                  const val  = visValues[i] ?? 0
                  const info = getVisibilityInfo(val / METERS_PER_MILE)
                  return (
                    <div key={i} className="uv-timeline-item">
                      <span className="uv-tl-time">{fmt(time, i)}</span>
                      <span className="uv-tl-val uv-tl-val--sm" style={{ color: info.color }}>{unitText('visibility', val, units)}</span>
                      <span className="uv-tl-lbl" style={{ color: info.color }}>{info.label}</span>
                    </div>
                  )
                })}
                </div>
              </div>
            )}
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
                <SunPath dateIso={daily.sunrise[0]} latitude={latitude} rise={sun.rise} set={sun.set} now={nowMin} mono={!colorCoding} />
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
            <div className="detail-section">
              <DetailSummary
                value={Math.round(uvCurrent)}
                label={uv.label} color={uv.color}
                note={getUVNote(uvCurrent)}
              />
              <DetailChart
                values={day(hourly?.uv_index)} times={hourlyTimes} timezone={timezone}
                color={ink(uv.color)} step={2} format={v => Math.round(v)}
              />
              <DetailStats items={[
                {
                  label: 'Peak next 24h',
                  value: uvPeak ? `${Math.round(uvPeak.v)} ${at(uvPeak.time)}` : null,
                  color: uvPeak ? getUVLabel(uvPeak.v).color : undefined,
                },
              ]} />
              {uvDaytimeItems.length > 0 ? (
                <div className="uv-timeline">
                  {uvDaytimeItems.map((item, i) => {
                    const uvInfo = getUVLabel(item.uv)
                    return (
                      <div key={i} className="uv-timeline-item">
                        <span className="uv-tl-time">{i === 0 && isCurrentDaytime ? 'Now' : formatHour(item.time, timezone)}</span>
                        <span className="uv-tl-val" style={{ color: uvInfo.color }}>{Math.round(item.uv)}</span>
                        <span className="uv-tl-lbl" style={{ color: uvInfo.color }}>{uvInfo.label}</span>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="uv-no-exposure">No UV exposure right now</div>
              )}
            </div>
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

      case 'pollen':
        return pollen ? (
          <>
            <DetailSummary
              value={Math.round(pollen.worst.count)} unit=" grains/m³"
              label={pollen.worst.level > 0 ? `${pollen.worst.label} · ${pollen.worst.name}` : pollen.worst.label}
              color={pollen.worst.color}
              note={pollen.note}
            />
            <DetailStats items={pollen.groups.map(g => ({ label: g.name, value: g.label, color: g.color }))} />
            {pollenDays.length > 1 && (
              <div className="detail-section">
                <div className="detail-section-label">Pollen outlook</div>
                <DetailStats items={pollenDays.map(d => ({
                  label: weekDay(d.date),
                  value: d.worst.level > 0 ? `${d.worst.label} · ${d.worst.name}` : d.worst.label,
                  color: d.worst.color,
                }))} />
              </div>
            )}
          </>
        ) : null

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
            colorCoding={colorCoding}
          />
        )

      default:
        return null
    }
  }

  const openDef = expanded ? cardDefs[expanded] : null

  return (
    <div className={`card card--details${colorCoding ? '' : ' card--details--mono'}`} ref={cardRef}>
      <div className="section-label">DETAILS</div>
      <div className="details-list">
        {order
          .filter(key => cardDefs[key] != null && rowDefs[key] != null)
          .map(key => (
            <DetailRow
              key={key}
              {...rowDefs[key]}
              onClick={(e) => openDetail(key, e)}
              isExpanded={expanded === key && !asPage}
            />
          ))
        }
      </div>

      {expanded && (
        <DetailCover
          page={asPage}
          variant="details"
          closing={closing}
          from={from}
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
