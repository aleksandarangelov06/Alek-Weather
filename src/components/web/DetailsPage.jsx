import {
  CloudLightning, CloudRain, CloudSun, Droplets, Eye, Flower2, Gauge, History, Leaf, Moon, Snowflake,
  Sun, Sunrise, Sunset, TrendingDown, TrendingUp, Minus, Wind,
} from 'lucide-react'
import { AirQualityCard } from './AirQualityCard'
import { ClimateView } from '../ClimateView'
import { useClimateGlance } from '../../utils/climate'
import { SunPath } from '../SunPath'
import { WindTurbine } from '../WindTurbine'
import { formatHour, getUVLabel, getWindDirection, sunColor, toTemp, SUN_ORANGE, MOON_TINT } from '../../utils/weatherCodes'
import {
  getAQIInfo, getHumidityInfo, getHumidityNote, getPollenInfo, pollenOutlook, getPrecipInfo,
  getPressureInfo, getPressureTrend, getSnowInfo,
  getUVNote, getVisibilityInfo, getVisibilityNote, getWindInfo, getWindNote,
} from '../../utils/conditions'
import { getMoonInfo } from '../../utils/moon'
import { DetailedMoon } from '../DetailedMoon'
import { STORM_KIND_NAME, STORM_THRESHOLDS, stormHours, stormNote, stormPartColor, stormParts, stormPeak } from '../../utils/stormRisk'
import { formatMinutes, formatSpan, isoMinutes, sunTimes } from '../../utils/sunTimes'
import { DetailChart } from './DetailChart'
import { currentHourIndex, METERS_PER_MILE, weekdayLabel } from './webData'
import { formatPrecip, formatUnitDelta, unitSuffix, unitText } from '../../utils/units'
import { useRef, useState } from 'react'

const SECTIONS = [
  { id: 'rain',       title: 'Rain & storms',     icon: CloudRain, cards: ['precip', 'snow', 'storm'] },
  { id: 'atmosphere', title: 'Wind & atmosphere', icon: Wind,      cards: ['wind', 'humidity', 'pressure', 'visibility'] },
  { id: 'sky',        title: 'Sun, UV & moon',    icon: Sun,       cards: ['sun', 'uv', 'moon'] },
  { id: 'air',        title: 'Air quality',       icon: Leaf,      cards: ['air', 'pollen'] },
  { id: 'past',       title: 'Past years',        icon: History,   cards: ['averages'] },
]

// The reading on show, kept between visits.
const PICK_KEY = 'alek-weather-details-metric'
// How far ahead the charts run: twice the phone's day, with room to read it.
const AHEAD = 48

function MoonGlyph({ phase, south, size = 84 }) {
  const r = size / 2 - 2
  const c = size / 2
  const rx = Math.abs(Math.cos(2 * Math.PI * phase)) * r
  const waxing = phase < 0.5
  const limbSweep = waxing ? 1 : 0
  const termSweep = waxing ? (phase < 0.25 ? 0 : 1) : (phase > 0.75 ? 1 : 0)
  const lit = `M ${c} ${c - r} A ${r} ${r} 0 0 ${limbSweep} ${c} ${c + r} A ${rx} ${r} 0 0 ${termSweep} ${c} ${c - r} Z`
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="web-moon-glyph"
      style={south ? { transform: 'scaleX(-1)' } : undefined}
      aria-hidden="true"
    >
      <circle cx={c} cy={c} r={r} className="web-moon-dark" />
      <path d={lit} className="web-moon-lit" />
    </svg>
  )
}

const CYCLE_STOPS = [
  { at: 0, label: 'New' },
  { at: 0.25, label: 'First qtr' },
  { at: 0.5, label: 'Full' },
  { at: 0.75, label: 'Last qtr' },
  { at: 1, label: 'New' },
]
function MoonCycle({ phase, south }) {
  return (
    <div className="web-moon-cycle" role="img" aria-label={`${Math.round(phase * 100)}% of the way through the lunar cycle`}>
      <div className="web-moon-cycle-stops">
        {CYCLE_STOPS.map((s) => (
          <span key={s.at} className="web-moon-cycle-stop" style={{ left: `${s.at * 100}%` }}>
            <MoonGlyph phase={s.at % 1} south={south} size={18} />
          </span>
        ))}
      </div>
      <div className="web-moon-cycle-track">
        <span className="web-moon-cycle-fill" style={{ width: `${phase * 100}%` }} />
        <span className="web-moon-cycle-marker" style={{ left: `${phase * 100}%` }} />
      </div>
      <div className="web-moon-cycle-labels">
        {CYCLE_STOPS.map((s) => (
          <span key={s.at} style={{ left: `${s.at * 100}%` }}>{s.label}</span>
        ))}
      </div>
    </div>
  )
}

const UV_BANDS = [
  { from: 0,  to: 3,  color: 'var(--cond-green)'  },
  { from: 3,  to: 6,  color: 'var(--cond-yellow)' },
  { from: 6,  to: 8,  color: 'var(--cond-orange)' },
  { from: 8,  to: 11, color: 'var(--cond-red)'    },
  { from: 11, to: 14, color: 'var(--cond-purple)' },
]
function UVScale({ value, label, color }) {
  const v = Math.min(Math.max(value, 0), 13)
  const i = UV_BANDS.findIndex((b) => v < b.to)
  const band = UV_BANDS[i]
  // Each whole number gets an equal cell of its band; the marker sits mid-cell.
  const pct = ((i + (v - band.from + 0.5) / (band.to - band.from)) / UV_BANDS.length) * 100
  return (
    <div className="web-uv-scale" role="img" aria-label={`UV index ${value}, ${label}`}>
      <div className="web-uv-scale-bar">
        {UV_BANDS.map((b) => (
          <span key={b.from} className="web-uv-scale-band" style={{ background: b.color }} />
        ))}
        <span className="web-uv-scale-marker" style={{ left: `${pct}%`, background: color }} />
      </div>
      <div className="web-uv-scale-ticks" aria-hidden="true">
        {UV_BANDS.map((b, j) => (
          <span key={b.from} style={{ left: `${(j / UV_BANDS.length) * 100}%` }}>
            {j === UV_BANDS.length - 1 ? `${b.from}+` : b.from}
          </span>
        ))}
      </div>
    </div>
  )
}

function Panel({ icon, title, value, unit, status, note, color, children, footer }) {
  return (
    <div className="card web-detail">
      <div className="web-detail-head">
        <span className="web-detail-head-icon" style={color ? { color } : undefined}>{icon}</span>
        <span className="section-label">{title}</span>
      </div>
      <div className="web-detail-hero">
        <span className="web-detail-value" style={color ? { color } : undefined}>
          {value}
          {unit && <span className="web-detail-unit">{unit}</span>}
        </span>
        {status && <span className="web-detail-status" style={color ? { color } : undefined}>{status}</span>}
      </div>
      {note && <p className="web-detail-note">{note}</p>}
      {children}
      {footer}
    </div>
  )
}

function StatRow({ items }) {
  const shown = items.filter((it) => it && it.value != null)
  if (!shown.length) return null
  return (
    <div className="web-detail-stats">
      {shown.map((it) => (
        <div key={it.label} className="web-detail-stat">
          <span className="web-detail-stat-label">{it.label}</span>
          <span className="web-detail-stat-value" style={it.color ? { color: it.color } : undefined}>{it.value}</span>
        </div>
      ))}
    </div>
  )
}

// `focus` ({ n, id }) is a reading picked from elsewhere, such as a tile on Home: each new
// `n` shows that reading, whatever was picked here last.
export function DetailsPage({ weather, unit, units, airQuality, colorCoding, focus = null }) {
  const { current, daily, hourly, timezone } = weather
  const mono = !colorCoding.details
  const tint = (c) => (mono ? 'var(--text-primary)' : c)
  const [picked, setPicked] = useState(() => {
    if (focus?.id) return focus.id
    try { return localStorage.getItem(PICK_KEY) } catch { return null }
  })
  const [focusN, setFocusN] = useState(focus?.n ?? 0)
  if (focus && focus.n !== focusN) {
    setFocusN(focus.n)
    if (focus.id) setPicked(focus.id)
  }
  const navRef = useRef(null)
  // The day picked in the Storms card, whose hours its chart shows; null for the next 48 hours.
  const [stormPick, setStormPick] = useState(null)
  // Today's high against the stored normals, if this place has any yet.
  const glance = useClimateGlance({
    latitude: weather.latitude, longitude: weather.longitude, timezone, high: daily.temperature_2m_max?.[0], unit,
  })

  const hStart = currentHourIndex(hourly, timezone)
  const nextDay = (arr) => (arr ?? []).slice(hStart, hStart + 24)
  const times = nextDay(hourly.time)
  const ahead = (arr) => (arr ?? []).slice(hStart, hStart + AHEAD)
  const aheadTimes = ahead(hourly.time)
  const aheadNight = ahead(hourly.is_day).map((d) => d === 0)
  const chart = (props) => <DetailChart times={aheadTimes} night={aheadNight} timezone={timezone} {...props} />

  const humidity = current.relative_humidity_2m
  const humInfo = getHumidityInfo(humidity)
  const windSpeed = current.wind_speed_10m
  const windInfo = getWindInfo(windSpeed)
  const windDir = getWindDirection(current.wind_direction_10m)
  const pressure = current.surface_pressure
  const presInfo = getPressureInfo(pressure)
  const presTrend = getPressureTrend(hourly, hStart)
  const visMi = current.visibility != null ? current.visibility / METERS_PER_MILE : null
  const visInfo = visMi != null ? getVisibilityInfo(visMi) : null

  const uvSeries = nextDay(hourly.uv_index)
  const uvCurrent = uvSeries[0] ?? current.uv_index ?? 0
  const uvNow = Math.round(uvCurrent)
  const uv = getUVLabel(uvNow)

  const uvPeak = uvSeries.reduce((best, value, i) => {
    if (value == null || !Number.isFinite(value)) return best
    return !best || value > best.value ? { value, time: times[i] } : best
  }, null)

  const uvAhead = (hourly.uv_index ?? []).slice(hStart, hStart + 48)
  const uvAheadTimes = (hourly.time ?? []).slice(hStart, hStart + 48)
  const protectFrom = uvAhead.findIndex((v, i) => i < 24 && v != null && Math.round(v) >= 3)
  const protectTo = protectFrom < 0 ? -1
    : uvAhead.findIndex((v, i) => i > protectFrom && (v == null || Math.round(v) < 3))
  const uvHourAt = (i) => formatHour(uvAheadTimes[i], timezone)
  const protectTomorrow = protectFrom > 0
    && uvAheadTimes[protectFrom].slice(0, 10) !== uvAheadTimes[0].slice(0, 10)
  const protection = protectFrom < 0 ? { label: 'Sun protection', value: 'Not needed' }
    : protectFrom === 0
      ? { label: 'Protection today', value: protectTo > 0 ? `Until ${uvHourAt(protectTo)}` : 'All day' }
      : {
          label: protectTomorrow ? 'Protection tomorrow' : 'Protection today',
          value: protectTo > 0 ? `${uvHourAt(protectFrom)} – ${uvHourAt(protectTo)}` : `From ${uvHourAt(protectFrom)}`,
        }

  const sunUp = uvNow > 0 || (hourly.is_day?.[hStart] ?? current.is_day ?? 1) === 1
  const protectStart = protectFrom > 0 ? `${uvHourAt(protectFrom)}${protectTomorrow ? ' tomorrow' : ''}` : null
  const uvNote = uvNow >= 3 ? getUVNote(uvNow)
    : protectStart
      ? `${sunUp ? 'Low for now' : 'No UV until morning'}; protection needed from ${protectStart}.`
      : sunUp ? getUVNote(uvNow) : 'No UV while the sun is down.'

  const burnMins = uvNow > 0 ? 250 / (uvNow * 0.025) / 60 : null
  const burnText = burnMins == null ? 'None now'
    : burnMins >= 60 ? 'Over an hour'
    : `~${Math.round(burnMins / 5) * 5} min`

  const uvDayMax = (i) => {
    const v = daily.uv_index_max?.[i]
    if (v == null) return null
    const info = getUVLabel(Math.round(v))
    return { value: `${Math.round(v)} · ${info.label}`, color: tint(info.color) }
  }

  const sunProgress = (() => {
    const toMinutes = (iso) => +iso.slice(11, 13) * 60 + +iso.slice(14, 16)
    const localNow = new Date().toLocaleString('sv', { timeZone: timezone })
    const nowMinutes = +localNow.slice(11, 13) * 60 + +localNow.slice(14, 16)
    const rise = toMinutes(daily.sunrise[0])
    const set = toMinutes(daily.sunset[0])
    if (set <= rise) return 0
    return (nowMinutes - rise) / (set - rise)
  })()
  // The Sun card follows the sky: the sun's colour by day (orange low, yellow high),
  // the moon's after sunset.
  const sunAbove = sunProgress >= 0 && sunProgress <= 1
  const skyTint = mono ? 'var(--text-primary)' : sunAbove ? sunColor(sunProgress) : MOON_TINT

  const sun = sunTimes(daily.sunrise[0], daily.sunset[0], weather.latitude)
  const nowMin = (() => {
    const t = new Date().toLocaleString('sv', { timeZone: timezone })
    return +t.slice(11, 13) * 60 + +t.slice(14, 16)
  })()
  const riseTomorrow = daily.sunrise[1] ? isoMinutes(daily.sunrise[1]) : sun.rise
  const sunNext = nowMin < sun.rise ? { mins: sun.rise - nowMin, label: 'until sunrise' }
    : nowMin < sun.set ? { mins: sun.set - nowMin, label: 'until sunset' }
    : { mins: 1440 - nowMin + riseTomorrow, label: 'until sunrise' }
  const dayLen = sun.set - sun.rise
  const dayDelta = daily.sunrise[1] && daily.sunset[1]
    ? (isoMinutes(daily.sunset[1]) - isoMinutes(daily.sunrise[1])) - dayLen
    : null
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
  const dayTrend = dayDelta == null ? null
    : dayDelta === 0 ? 'About the same'
    : `${Math.abs(dayDelta)} min ${dayDelta < 0 ? 'shorter' : 'longer'}`

  const TrendIcon = presTrend?.label === 'Rising' ? TrendingUp
    : presTrend?.label === 'Falling' ? TrendingDown : Minus

  // First hour in the window where `test` holds, as an index into `times`.
  const firstHour = (series, test) => series.findIndex((v) => v != null && test(v))

  const popSeries = nextDay(hourly.precipitation_probability)
  const popNow = popSeries[0] ?? 0
  const popInfo = getPrecipInfo(popNow)
  const popPeak = Math.max(0, ...popSeries.filter((v) => v != null))
  const rainAt = firstHour(popSeries, (v) => v >= 50)
  const precipNote = rainAt === 0 ? 'Rain is likely right now.'
    : rainAt > 0 ? `Rain likely from around ${formatHour(times[rainAt], timezone)}.`
    : popPeak >= 20 ? `A slight chance of showers; up to ${popPeak}% later.`
    : 'No rain expected in the next 24 hours.'

  const stormDay = stormHours(hourly, hStart, 24, current.severe_storm)
  const stormAhead = stormHours(hourly, hStart, AHEAD, current.severe_storm)
  const stormNow = stormDay[0] ?? null
  const stormNext = stormPeak(stormDay)
  // Each forecast day's worst hour, from now on (today counts only the hours left).
  const stormAll = stormHours(hourly, hStart, Infinity, current.severe_storm)
  const stormDays = (daily.time ?? []).map((date) => {
    const peak = stormPeak(stormAll.filter((h) => h.time.startsWith(date)))
    return peak ? { date, peak, name: weekdayLabel(date, timezone) } : null
  }).filter(Boolean)
  const stormWorst = stormDays.reduce((best, d) => (!best || d.peak.score > best.peak.score ? d : best), null)
  // The chart's window: a picked day's hours (indices into stormAll), or the next 48 hours.
  const stormPickIdx = stormPick
    ? stormAll.flatMap((h, i) => (h.time.startsWith(stormPick) ? [i] : []))
    : []
  const stormView = stormPickIdx.length > 1 ? stormPickIdx : null
  const stormSeries = stormView ? stormView.map((i) => stormAll[i]) : stormAhead
  const stormSeriesNight = stormView ? stormView.map((i) => hourly.is_day?.[hStart + i] === 0) : aheadNight
  const stormStartsNow = !stormView || stormView[0] === 0
  const stormSeriesQuiet = stormSeries.every((h) => h.level.index === 0)
  const stormSeriesEnd = stormSeries[stormSeries.length - 1]
  // The first hour above Minimal in the forecast, for the quiet panel.
  const stormNextActive = stormAll.find((h) => h.level.index > 0) ?? null
  const stormWhen = (h) => `${weekdayLabel(h.time.slice(0, 10), timezone)} ${formatHour(h.time, timezone)}`
  const stormPickName = stormView ? weekdayLabel(stormPick, timezone) : null
  const stormEnergyColor = stormNow?.cape != null ? stormPartColor(stormParts({ cape: stormNow.cape }).thunder) : undefined

  const metricSnow = units.precip === 'mm'
  const snowNumber = (inches) => (metricSnow ? inches * 2.54 : inches).toFixed(1)
  const snowText = (inches) => `${snowNumber(inches)} ${metricSnow ? 'cm' : 'in'}`
  const snowSeries = nextDay(hourly.snowfall)
  const snowDay = snowSeries.reduce((sum, v) => sum + (v ?? 0), 0)
  const snowWeek = (daily.snowfall_sum ?? []).slice(0, 7).reduce((sum, v) => sum + (v ?? 0), 0)
  const snowDepthIn = current.snow_depth != null ? current.snow_depth * 12 : 0
  const snowInfo = getSnowInfo(snowDay)
  const snowStart = firstHour(snowSeries, (v) => v > 0)
  // From tomorrow on: today's total may be snow that has already fallen.
  const snowDayIdx = (daily.snowfall_sum ?? []).findIndex((v, i) => i > 0 && v > 0)
  const snowNote = snowStart === 0 ? 'Snow is falling now.'
    : snowStart > 0 ? `Snow starting around ${formatHour(times[snowStart], timezone)}.`
    : snowDayIdx > 0 ? `None in the next 24 hours; some expected ${weekdayLabel(daily.time[snowDayIdx], timezone)}.`
    : 'No more snow in the forecast.'

  const moon = getMoonInfo()
  const moonDate = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: timezone })
  const moonAge = Math.round(moon.phase * 29.53)
  const daysText = (n) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`)
  const moonNote = moon.name === 'Full Moon' ? 'Full moon tonight.'
    : moon.name === 'New Moon' ? 'New moon; the darkest skies of the month.'
    : moon.waxing ? `Waxing; full moon in ${moon.daysToFull} days.`
    : `Waning; new moon in ${moon.daysToNew} days.`

  const pollen = getPollenInfo(airQuality)
  // The next few days, from the place's today (Europe only, like the reading itself).
  const pollenToday = new Date().toLocaleDateString('en-CA', { timeZone: timezone })
  const pollenDays = pollen ? pollenOutlook(airQuality?.hourly, pollenToday) : []

  const panels = {
    precip: (
      <Panel
        icon={<CloudRain size={18} />}
        title="PRECIPITATION"
        value={Math.round(popNow)}
        unit="%"
        status={popInfo.label}
        note={precipNote}
        color={tint(popInfo.color)}
      >
        {chart({
          label: 'Chance of precipitation',
          values: ahead(hourly.precipitation_probability),
          color: tint(popInfo.color),
          step: 25,
          domain: [0, 100],
          format: (v) => `${Math.round(v)}%`,
        })}
        <StatRow
          items={[
            { label: 'Today’s total', value: daily.precipitation_sum?.[0] != null ? formatPrecip(daily.precipitation_sum[0], units) : null },
            { label: 'Today’s chance', value: daily.precipitation_probability_max?.[0] != null ? `${daily.precipitation_probability_max[0]}%` : null },
          ]}
        />
      </Panel>
    ),

    snow: snowWeek > 0 || snowDepthIn > 0 ? (
      <Panel
        icon={<Snowflake size={18} />}
        title="SNOW"
        value={snowNumber(snowDay)}
        unit={` ${metricSnow ? 'cm' : 'in'}`}
        status={snowDay > 0 ? `${snowInfo.label} · next 24h` : 'Next 24h'}
        note={snowNote}
        color={tint(snowInfo.color)}
      >
        {chart({
          label: 'Snowfall',
          values: ahead(hourly.snowfall),
          color: tint(snowDay > 0 ? snowInfo.color : 'var(--cond-blue)'),
          step: 0.5,
          format: snowText,
        })}
        <StatRow
          items={[
            { label: 'On the ground', value: current.snow_depth != null ? snowText(snowDepthIn) : null },
            { label: 'Next 7 days', value: snowText(snowWeek) },
          ]}
        />
      </Panel>
    ) : null,

    storm: stormNow ? (
      <Panel
        icon={<CloudLightning size={18} />}
        title="STORMS"
        value={stormNow.level.label}
        status={stormNow.level.index > 0 ? STORM_KIND_NAME[stormNow.kind] : 'Quiet'}
        note={stormNote(stormNow, stormNext, stormNext ? formatHour(stormNext.time, timezone) : '')}
        color={tint(stormNow.level.color)}
      >
        <div className="web-storm-scope">
          <span className="web-storm-scope-title">
            {stormView ? (stormPickName === 'Today' ? 'Rest of today' : stormPickName) : `Next ${stormSeries.length} hours`}
          </span>
          {stormView && (
            <button type="button" className="web-storm-scope-reset" onClick={() => setStormPick(null)}>
              Show next {stormAhead.length} hours
            </button>
          )}
        </div>
        {stormSeriesQuiet ? (
          // Every hour Minimal: a quiet panel, not a flat line along the floor of an empty chart.
          <div className="web-storm-quiet">
            <span className="web-storm-quiet-icon" style={{ color: tint(stormNow.level.color) }}>
              <CloudSun size={26} aria-hidden="true" />
            </span>
            <span className="web-storm-quiet-head">
              {stormView
                ? `Quiet all ${stormPickName === 'Today' ? 'of the rest of today' : `day ${stormPickName}`}`
                : `Quiet through ${stormWhen(stormSeriesEnd)}`}
            </span>
            <span className="web-storm-quiet-sub">
              {stormNextActive
                ? <>Next above Minimal: <span style={{ color: tint(stormNextActive.level.color), fontWeight: 650 }}>{stormNextActive.level.label}</span> {stormWhen(stormNextActive)}</>
                : 'Nothing above Minimal anywhere in the forecast.'}
            </span>
            <span className="web-storm-quiet-strip" style={{ background: tint(stormNow.level.color) }} aria-hidden="true" />
          </div>
        ) : (
          <DetailChart
            label="Storm risk"
            times={stormSeries.map((h) => h.time)}
            night={stormSeriesNight}
            timezone={timezone}
            startsNow={stormStartsNow}
            // Minimal is one level, so it sits on the floor: the line only rises for a higher level.
            values={stormSeries.map((h) => (h.level.index > 0 ? h.score : 0))}
            color={tint(stormNow.level.color)}
            step={25}
            domain={[0, 100]}
            describe={(k) => {
              const h = stormSeries[k]
              if (!h) return 'No reading'
              return h.level.index > 0 && h.kind ? `${h.level.label} · ${STORM_KIND_NAME[h.kind]}` : h.level.label
            }}
          />
        )}
        {stormDays.length > 1 && (
          <div className="web-storm-week">
            <span className="web-storm-week-title">Next {stormDays.length} days · click a day for its hours</span>
            <ol className="web-storm-days" aria-label="Peak storm risk for each day">
              {stormDays.map(({ date, peak, name }) => {
                const on = stormView != null && stormPick === date
                const hours = stormAll.filter((h) => h.time.startsWith(date)).length
                return (
                  <li key={date}>
                    <button
                      type="button"
                      className={`web-storm-day${on ? ' is-on' : ''}`}
                      aria-pressed={on}
                      disabled={hours < 2}
                      onClick={() => setStormPick(on ? null : date)}
                      title={`${name}: ${peak.level.label}${peak.level.index > 0 && peak.kind ? `, ${STORM_KIND_NAME[peak.kind].toLowerCase()}` : ''}`}
                      aria-label={`${name}: ${peak.level.label}. Show its hours.`}
                    >
                      <span className="web-storm-day-col" aria-hidden="true">
                        <span
                          className="web-storm-day-bar"
                          style={{
                            // Minimal days share one stub, so a taller bar always means a higher level.
                            height: `${peak.level.index > 0 ? Math.max(8, Math.min(100, peak.score)) : 8}%`,
                            background: tint(peak.level.color),
                            opacity: peak.level.index === 0 ? 0.35 : 1,
                          }}
                        />
                      </span>
                      <span className="web-storm-day-name" aria-hidden="true">{name}</span>
                      <span className="web-storm-day-level" style={{ color: tint(peak.level.color) }} aria-hidden="true">
                        {peak.level.label}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ol>
          </div>
        )}
        <StatRow
          items={[
            {
              label: 'Peak next 24h',
              value: stormNext
                ? `${stormNext.level.label} ${stormNext.time === times[0] ? 'now' : `at ${formatHour(stormNext.time, timezone)}`}`
                : null,
              color: stormNext ? tint(stormNext.level.color) : undefined,
            },
            {
              label: 'Worst day',
              value: stormWorst
                ? stormWorst.peak.level.index > 0 ? `${stormWorst.peak.level.label} ${stormWorst.name === 'Today' ? 'today' : `on ${stormWorst.name}`}` : 'None this week'
                : null,
              color: stormWorst?.peak.level.index > 0 ? tint(stormWorst.peak.level.color) : undefined,
            },
            {
              label: 'Storm energy',
              value: stormNow.cape != null ? `${Math.round(stormNow.cape).toLocaleString('en-US')} J/kg` : null,
              // Plain until it is enough to lift the level past Minimal by itself.
              color: stormEnergyColor ? tint(stormEnergyColor) : undefined,
            },
          ]}
        />
        <p className="web-storm-note">
          Risk rises past Minimal with a {STORM_THRESHOLDS.pop}% chance of rain,
          gusts of {unitText('wind', STORM_THRESHOLDS.gustMph, units)} {unitSuffix('wind', units)},
          or {STORM_THRESHOLDS.cape} J/kg of energy.
        </p>
      </Panel>
    ) : null,

    moon: (
      <div className="card web-detail">
        <div className="web-detail-head">
          <span className="web-detail-head-icon"><Moon size={18} /></span>
          <span className="section-label">MOON</span>
        </div>
        <div className="web-moon-main">
          <div className="web-moon-art">
            <DetailedMoon phase={moon.phase} south={weather.latitude < 0} size={112} className="web-moon-glyph" />
          </div>
          <div className="web-moon-copy">
            <div className="web-moon-name">{moon.name}</div>
            <div className="web-moon-pct">
              <span className="web-detail-value">{Math.round(moon.illumination * 100)}<span className="web-detail-unit">%</span></span>
              <span className="web-moon-pct-label">illuminated</span>
            </div>
            <p className="web-detail-note">{moonNote}</p>
          </div>
        </div>
        <MoonCycle phase={moon.phase} south={weather.latitude < 0} />
        <StatRow
          items={[
            { label: 'Next full moon', value: `${moonDate(moon.nextFull)} · ${daysText(moon.daysToFull)}` },
            { label: 'Next new moon', value: `${moonDate(moon.nextNew)} · ${daysText(moon.daysToNew)}` },
            { label: 'Moon age', value: `${moonAge} ${moonAge === 1 ? 'day' : 'days'}` },
          ]}
        />
      </div>
    ),

    pollen: pollen ? (
      <Panel
        icon={<Flower2 size={18} />}
        title="POLLEN"
        value={Math.round(pollen.worst.count)}
        unit=" grains/m³"
        status={pollen.worst.level > 0 ? `${pollen.worst.label} · ${pollen.worst.name}` : pollen.worst.label}
        note={pollen.note}
        color={tint(pollen.worst.color)}
      >
        <StatRow
          items={pollen.groups.map((g) => ({
            label: g.name,
            value: g.label,
            color: tint(g.color),
          }))}
        />
        {pollenDays.length > 1 && (
          <StatRow
            items={pollenDays.slice(1).map((d) => ({
              label: new Date(`${d.date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short' }),
              value: d.worst.level > 0 ? `${d.worst.label} · ${d.worst.name}` : d.worst.label,
              color: tint(d.worst.color),
            }))}
          />
        )}
      </Panel>
    ) : null,

    humidity: (
      <Panel
        icon={<Droplets size={18} />}
        title="HUMIDITY"
        value={Math.round(humidity)}
        unit="%"
        status={humInfo.label}
        note={getHumidityNote(humidity)}
        color={tint(humInfo.color)}
      >
        {chart({
          label: 'Humidity',
          values: ahead(hourly.relative_humidity_2m),
          color: tint(humInfo.color),
          step: 25,
          domain: [0, 100],
          format: (v) => `${Math.round(v)}%`,
        })}
        <StatRow
          items={[
            { label: 'Dew point', value: current.dew_point_2m != null ? `${toTemp(current.dew_point_2m, unit)}°${unit}` : null },
            { label: 'Feels like', value: `${toTemp(current.apparent_temperature, unit)}°${unit}` },
          ]}
        />
      </Panel>
    ),

    wind: (
      <Panel
        icon={<WindTurbine size={19} style={{ color: tint(windInfo.color) }} />}
        title="WIND"
        value={unitText('wind', windSpeed, units)}
        unit={` ${unitSuffix('wind', units)}`}
        status={`From the ${windDir}`}
        note={getWindNote(windSpeed)}
        color={tint(windInfo.color)}
      >
        {chart({
          label: 'Wind speed',
          values: ahead(hourly.wind_speed_10m),
          color: tint(windInfo.color),
          step: 5,
          format: (v) => `${unitText('wind', v, units)} ${unitSuffix('wind', units)}`,
          describe: (k) => {
            const v = ahead(hourly.wind_speed_10m)[k]
            if (v == null) return 'No reading'
            const g = ahead(hourly.wind_gusts_10m)[k]
            const d = ahead(hourly.wind_direction_10m)[k]
            const speed = `${unitText('wind', v, units)} ${unitSuffix('wind', units)}`
            return [speed, d != null ? getWindDirection(d) : null, g != null && g > v + 3 ? `gusts ${unitText('wind', g, units)}` : null]
              .filter(Boolean).join(' · ')
          },
        })}
        <StatRow
          items={[
            { label: 'Gusts', value: current.wind_gusts_10m != null ? `${unitText('wind', current.wind_gusts_10m, units)} ${unitSuffix('wind', units)}` : null },
            { label: 'Direction', value: `${windDir} · ${Math.round(current.wind_direction_10m)}°` },
          ]}
        />
      </Panel>
    ),

    pressure: (
      <Panel
        icon={<Gauge size={18} />}
        title="PRESSURE"
        value={unitText('pressure', pressure, units)}
        unit={` ${unitSuffix('pressure', units)}`}
        status={presInfo.label}
        note={presTrend?.note ?? 'Surface pressure at your location.'}
        color={tint(presInfo.color)}
      >
        {chart({
          label: 'Pressure',
          values: ahead(hourly.surface_pressure),
          color: tint(presInfo.color),
          step: 2,
          format: (v) => unitText('pressure', v, units),
          describe: (k) => {
            const v = ahead(hourly.surface_pressure)[k]
            return v == null ? 'No reading' : `${unitText('pressure', v, units)} ${unitSuffix('pressure', units)}`
          },
        })}
        <StatRow
          items={[
            {
              label: '3-hour trend',
              value: presTrend ? (
                <span className="web-detail-trend">
                  <TrendIcon size={14} aria-hidden="true" />
                  {presTrend.label} {formatUnitDelta('pressure', presTrend.delta, units)}
                </span>
              ) : null,
            },
            units.pressure === 'hPa'
              ? null
              : { label: 'Absolute', value: `${Math.round(pressure)} hPa` },
          ]}
        />
      </Panel>
    ),

    visibility: (
      <Panel
        icon={<Eye size={18} />}
        title="VISIBILITY"
        value={unitText('visibility', current.visibility, units) ?? '-'}
        unit={` ${unitSuffix('visibility', units)}`}
        status={visInfo?.label}
        note={visMi != null ? getVisibilityNote(visMi) : 'No visibility reading available here.'}
        color={visInfo ? tint(visInfo.color) : undefined}
      >
        {chart({
          label: 'Visibility',
          values: ahead(hourly.visibility),
          color: visInfo ? tint(visInfo.color) : 'var(--accent)',
          step: METERS_PER_MILE * 2,
          format: (v) => `${unitText('visibility', v, units)} ${unitSuffix('visibility', units)}`,
        })}
        <StatRow
          items={[
            { label: 'Cloud cover', value: current.cloud_cover != null ? `${Math.round(current.cloud_cover)}%` : null },
          ]}
        />
      </Panel>
    ),

    sun: (
      <div className="card web-detail">
        <div className="web-detail-head">
          <span className="web-detail-head-icon" style={{ color: skyTint }}>
            {/* The sun while it's up, the moon from sunset to sunrise (as on the phone tile). */}
            <span className={`sun-tile-icon${sunAbove ? '' : ' sun-tile-icon--night'}`}>
              <Sun size={18} className="sun-tile-glyph sun-tile-glyph--sun" />
              <Moon size={18} className="sun-tile-glyph sun-tile-glyph--moon" />
            </span>
          </span>
          <span className="section-label">SUN</span>
        </div>
        <div className="web-detail-hero">
          <span className="web-detail-value">{formatSpan(sunNext.mins)}</span>
          <span className="web-detail-status">{sunNext.label}</span>
        </div>
        <p className="web-detail-note">{sunNote}</p>
        <div className="web-sun-arc" style={mono ? undefined : { color: skyTint }}>
          <SunPath dateIso={daily.sunrise[0]} latitude={weather.latitude} rise={sun.rise} set={sun.set} now={nowMin} mono={mono} />
          <div className="web-sun-times">
            <span className="web-sun-time">
              <Sunrise size={15} style={{ color: mono ? undefined : skyTint }} aria-hidden="true" />
              {formatMinutes(sun.rise)}
            </span>
            <span className="web-sun-daylight">{formatSpan(dayLen)} of daylight</span>
            <span className="web-sun-time">
              <Sunset size={15} style={{ color: mono ? undefined : skyTint }} aria-hidden="true" />
              {formatMinutes(sun.set)}
            </span>
          </div>
        </div>
        <StatRow
          items={[
            { label: 'First light', value: sun.dawn != null ? formatMinutes(sun.dawn) : null },
            { label: 'Solar noon', value: formatMinutes(sun.noon) },
            { label: 'Last light', value: sun.dusk != null ? formatMinutes(sun.dusk) : null },
            {
              label: 'Golden hour',
              value: sun.goldenEvening != null ? `${formatMinutes(sun.goldenEvening)}` : null,
              color: mono ? undefined : SUN_ORANGE,
            },
            { label: 'Daylight tomorrow', value: dayTrend },
          ]}
        />
      </div>
    ),

    uv: (
      <Panel
        icon={<Sun size={18} />}
        title="UV INDEX"
        value={uvNow}
        status={uv.label}
        note={uvNote}
        color={tint(uv.color)}
      >
        <UVScale value={uvNow} label={uv.label} color={tint(uv.color)} />
        {chart({
          label: 'UV index',
          values: ahead(hourly.uv_index),
          color: tint(uv.color),
          step: 2,
          format: (v) => Math.round(v),
          describe: (k) => {
            const v = ahead(hourly.uv_index)[k]
            return v == null ? 'No reading' : `${Math.round(v)} · ${getUVLabel(Math.round(v)).label}`
          },
        })}
        <StatRow
          items={[
            {
              label: 'Peak next 24h',
              value: uvPeak ? `${Math.round(uvPeak.value)} at ${formatHour(uvPeak.time, timezone)}` : null,
              color: uvPeak ? tint(getUVLabel(Math.round(uvPeak.value)).color) : undefined,
            },
            { label: protection.label, value: protection.value },
            { label: 'Burn time · fair skin', value: burnText },
            { label: 'Today’s max', ...uvDayMax(0) },
            { label: 'Tomorrow’s max', ...uvDayMax(1) },
          ]}
        />
      </Panel>
    ),

    // Everything the old Air Quality tab showed, as one full-width card.
    air: <AirQualityCard airQuality={airQuality} timezone={timezone} tint={tint} />,

    // Today and the months against the last 30 years. Loads the first time it's shown.
    averages: (
      <section className="card web-dx-clim" aria-label="Averages">
        <ClimateView
          latitude={weather.latitude}
          longitude={weather.longitude}
          timezone={timezone}
          daily={daily}
          hourly={hourly}
          unit={unit}
          units={units}
          colorCoding={!mono}
        />
      </section>
    ),
  }

  // Each reading in the sidebar: its name, what it reads now, and its color.
  const aqi = airQuality?.us_aqi
  const aqiInfo = aqi != null ? getAQIInfo(aqi) : null
  const summaries = {
    precip: { name: 'Precipitation', Icon: CloudRain, value: `${Math.round(popNow)}%`, status: popInfo.label, color: tint(popInfo.color) },
    snow: { name: 'Snow', Icon: Snowflake, value: snowText(snowDay), status: 'Next 24h', color: tint(snowInfo.color) },
    storm: stormNow && { name: 'Storms', Icon: CloudLightning, value: stormNow.level.label, color: tint(stormNow.level.color) },
    wind: { name: 'Wind', Icon: Wind, value: `${unitText('wind', windSpeed, units)} ${unitSuffix('wind', units)}`, status: windDir, color: tint(windInfo.color) },
    humidity: { name: 'Humidity', Icon: Droplets, value: `${Math.round(humidity)}%`, status: humInfo.label, color: tint(humInfo.color) },
    pressure: { name: 'Pressure', Icon: Gauge, value: `${unitText('pressure', pressure, units)} ${unitSuffix('pressure', units)}`, status: presTrend?.label, color: tint(presInfo.color) },
    visibility: { name: 'Visibility', Icon: Eye, value: visMi != null ? `${unitText('visibility', current.visibility, units)} ${unitSuffix('visibility', units)}` : null, status: visInfo?.label, color: visInfo ? tint(visInfo.color) : undefined },
    sun: { name: 'Sun', Icon: Sunset, value: formatSpan(sunNext.mins), status: sunNext.label, color: skyTint },
    uv: { name: 'UV index', Icon: Sun, value: `${uvNow}`, status: uv.label, color: tint(uv.color) },
    moon: { name: 'Moon', Icon: Moon, value: `${Math.round(moon.illumination * 100)}%`, status: moon.name },
    air: { name: 'Air quality', Icon: Leaf, value: aqi != null ? `${Math.round(aqi)}` : null, status: aqiInfo?.label, color: aqiInfo ? tint(aqiInfo.color) : undefined },
    pollen: pollen && { name: 'Pollen', Icon: Flower2, value: pollen.worst.label, color: tint(pollen.worst.color) },
    averages: { name: 'Averages', Icon: History, value: glance?.value ?? null, status: glance?.note ?? 'Past 30 years' },
  }

  const sections = SECTIONS
    .map(s => ({ ...s, ids: s.cards.filter(id => panels[id]) }))
    .filter(s => s.ids.length)
  const order = sections.flatMap(s => s.ids)
  const selected = order.includes(picked) ? picked : order[0]

  const choose = (id, focus = false) => {
    setPicked(id)
    try { localStorage.setItem(PICK_KEY, id) } catch { /* storage off */ }
    if (focus) navRef.current?.querySelector(`[data-metric="${id}"]`)?.focus()
  }
  // Up and down step through the readings, like a list of tabs.
  const onNavKey = (e) => {
    const k = order.indexOf(selected)
    const moves = { ArrowDown: k + 1, ArrowUp: k - 1, Home: 0, End: order.length - 1 }
    if (!(e.key in moves)) return
    e.preventDefault()
    choose(order[Math.max(0, Math.min(order.length - 1, moves[e.key]))], true)
  }

  return (
    <div className="web-page web-dx">
      <nav className="card web-dx-nav" aria-label="Details" ref={navRef}>
        <div role="tablist" aria-orientation="vertical" aria-label="Readings" onKeyDown={onNavKey}>
          {sections.map(s => (
            <div key={s.id} className="web-dx-group" role="presentation">
              <div className="web-dx-group-title" role="presentation">{s.title}</div>
              {s.ids.map(id => {
                const m = summaries[id]
                const on = id === selected
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    id={`dx-tab-${id}`}
                    data-metric={id}
                    aria-selected={on}
                    aria-controls="dx-pane"
                    tabIndex={on ? 0 : -1}
                    className={`web-dx-item${on ? ' is-on' : ''}`}
                    onClick={() => choose(id)}
                  >
                    <span className="web-dx-item-icon" style={m?.color ? { color: m.color } : undefined}>
                      {m && <m.Icon size={17} aria-hidden="true" />}
                    </span>
                    <span className="web-dx-item-name">{m?.name ?? id}</span>
                    {m?.value != null && (
                      <span className="web-dx-item-read">
                        <span className="web-dx-item-value" style={m.color ? { color: m.color } : undefined}>{m.value}</span>
                        {m.status && <span className="web-dx-item-status">{m.status}</span>}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </nav>

      <div className="web-dx-pane" id="dx-pane" role="tabpanel" aria-labelledby={`dx-tab-${selected}`} key={selected}>
        {panels[selected]}
      </div>
    </div>
  )
}
