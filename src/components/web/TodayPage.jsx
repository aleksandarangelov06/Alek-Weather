import { useRef } from 'react'
import {
  ArrowRight, Bookmark, CloudRain, Droplets, Eye, House, Leaf, MapPin, RefreshCw, Sun, Sunrise, Sunset, Wind,
} from 'lucide-react'
import { HouseFilled, UpdatedText } from '../CurrentWeather'
import { WeatherOverview } from '../WeatherOverview'
import { BriefingCard } from '../BriefingCard'
import { briefingDay, placeNow } from '../../utils/briefing'
import { PrecipNowcast } from '../PrecipNowcast'
import { PrecipTotals } from '../PrecipTotals'
import { StormCenterBanner } from '../StormSheet'
import { WeatherAlerts } from '../WeatherAlerts'
import { WeatherIcon } from '../WeatherIcon'
import { SourceNote } from '../SourceNote'
import { WeatherRadar } from '../WeatherRadarLazy'
import { HourGraph } from './HomeHours'
import { isSnowing, getAQIInfo, getHumidityInfo, getPrecipInfo, getVisibilityInfo, getWindInfo } from '../../utils/conditions'
import {
  getUVLabel, getWeatherInfo, getWindDirection, liveWeatherCode, nowcastHourlyCode, precipTier,
  SNOW_CODES, SUN_ORANGE, tempInk, tempStyle, toTemp,
} from '../../utils/weatherCodes'
import { formatPrecip, formatVisibility, formatWind } from '../../utils/units'
import { formatMinutes, isoMinutes } from '../../utils/sunTimes'
import { sameCity } from '../../utils/location'
import {
  currentHourIndex, daylightLength, hourLabel, localNow, METERS_PER_MILE, naiveMinutes, shortDate, weekdayLabel,
} from './webData'
import './HomePage.css'

const DAYS = 10
const MAX_PLACES = 6

// "45 min", "1 hour", "2½ hours".
function untilText(mins) {
  if (mins < 53) return `${Math.max(1, Math.round(mins))} min`
  const quarters = Math.round(mins / 15)
  const whole = Math.floor(quarters / 4)
  const frac = ['', '¼', '½', '¾'][quarters % 4]
  return `${whole}${frac} ${quarters === 4 ? 'hour' : 'hours'}`
}

// Every sunrise and sunset in the forecast, in order.
function sunEvents(daily) {
  const out = []
  daily.time.forEach((_, d) => {
    if (daily.sunrise?.[d]) out.push({ kind: 'rise', iso: daily.sunrise[d] })
    if (daily.sunset?.[d]) out.push({ kind: 'set', iso: daily.sunset[d] })
  })
  return out
}

const placeName = (p) => [p.name, p.admin1 && p.admin1 !== p.name ? p.admin1 : null].filter(Boolean).join(', ')

// One or two plain sentences on what the next twelve hours hold.
function headline({ hourly, current }, start, liveCode, unit, units) {
  const n = Math.min(13, hourly.time.length - start)
  if (n < 2) return null
  const wet = (i) => (hourly.precipitation_probability?.[i] ?? 0) >= 50 || precipTier(hourly.weather_code[i]) > 0
  const kind = (i) => (SNOW_CODES.has(hourly.weather_code[i]) || (hourly.snowfall?.[i] ?? 0) > 0 ? 'Snow' : 'Rain')
  const out = []

  if (precipTier(liveCode) > 0) {
    let end = -1
    for (let k = 1; k < n; k++) if (!wet(start + k)) { end = start + k; break }
    const what = SNOW_CODES.has(liveCode) ? 'Snow' : 'Rain'
    out.push(end >= 0 ? `${what} until around ${hourLabel(hourly.time[end])}.` : `${what} on and off for the next 12 hours.`)
  } else {
    let first = -1
    for (let k = 1; k < n; k++) if (wet(start + k)) { first = start + k; break }
    out.push(first >= 0 ? `${kind(first)} likely from around ${hourLabel(hourly.time[first])}.` : 'Dry for the next 12 hours.')
  }

  const now = current.temperature_2m
  let hi = start, lo = start
  for (let k = 1; k < n; k++) {
    const i = start + k
    if (hourly.temperature_2m[i] > hourly.temperature_2m[hi]) hi = i
    if (hourly.temperature_2m[i] < hourly.temperature_2m[lo]) lo = i
  }
  if (Number.isFinite(now)) {
    if (hourly.temperature_2m[hi] - now >= 3) out.push(`Warming to ${toTemp(hourly.temperature_2m[hi], unit)}° by ${hourLabel(hourly.time[hi])}.`)
    else if (now - hourly.temperature_2m[lo] >= 3) out.push(`Cooling to ${toTemp(hourly.temperature_2m[lo], unit)}° by ${hourLabel(hourly.time[lo])}.`)
  }

  const gust = Math.max(...(hourly.wind_gusts_10m?.slice(start, start + n) ?? [0]).filter(Number.isFinite), 0)
  if (gust >= 30) out.push(`Gusts up to ${formatWind(gust, units)}.`)
  return out.join(' ')
}

export function PlaceBar({
  location, weather, places, home, onPlaceSelect, lastUpdated, loading, onRefresh, refreshFailed,
  saved, onSave, onRemove, isHome, onSetHome, onUnsetHome,
}) {
  const dateStr = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: weather.timezone })

  // Home first, then the saved places, each once.
  const list = []
  for (const p of [home, ...(places ?? [])]) {
    if (p && !list.some((q) => sameCity(q, p))) list.push(p)
  }
  const chips = list.slice(0, MAX_PLACES)
  const showChips = onPlaceSelect && chips.some((p) => !sameCity(p, location))

  return (
    <header className="wh-bar">
      <div className="wh-where">
        <h1 className="wh-place">{placeName(location)}</h1>
        <p className="wh-meta">
          <span>{dateStr}</span>
          <span aria-hidden="true">·</span>
          <UpdatedText date={lastUpdated} />
          <button
            type="button"
            className={`wt-icon-btn wt-refresh${loading ? ' is-spinning' : ''}`}
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh weather"
            aria-keyshortcuts="R"
            title="Refresh (R)"
          >
            <RefreshCw size={13} />
          </button>
          <span className="wh-refresh-note" role="status">
            {refreshFailed && !loading ? 'Couldn’t refresh. Showing the last reading.' : ''}
          </span>
        </p>
      </div>

      <div className="wt-actions">
        <button
          type="button"
          className={`wt-action${isHome ? ' is-on' : ''}`}
          onClick={isHome ? onUnsetHome : onSetHome}
          aria-pressed={isHome}
          title={isHome ? 'This is your home location. Click to unset it.' : 'Make this your home location'}
        >
          {isHome ? <HouseFilled size={15} /> : <House size={15} />}
          <span>{isHome ? 'Home' : 'Set as home'}</span>
        </button>
        <button
          type="button"
          className={`wt-action${saved ? ' is-on' : ''}`}
          onClick={saved ? onRemove : onSave}
          aria-pressed={saved}
          title={saved ? 'Remove from saved places' : 'Save this place'}
        >
          <Bookmark size={15} fill={saved ? 'currentColor' : 'none'} />
          <span>{saved ? 'Saved' : 'Save'}</span>
        </button>
      </div>

      {showChips && (
        <nav className="wh-places" aria-label="Your places">
          {chips.map((p) => {
            const here = sameCity(p, location)
            const isHomePlace = home && sameCity(p, home)
            const Icon = isHomePlace ? House : MapPin
            return (
              <button
                key={`${p.latitude},${p.longitude}`}
                type="button"
                className={`wh-chip${here ? ' is-here' : ''}`}
                aria-current={here ? 'location' : undefined}
                onClick={here ? undefined : () => onPlaceSelect(p)}
                title={here ? 'Showing now' : `Show the weather in ${placeName(p)}`}
              >
                <Icon size={13} aria-hidden="true" />
                {p.name}
              </button>
            )
          })}
        </nav>
      )}
    </header>
  )
}

// `aside`, when given, sits to the right of the reading (the Home map's overlay
// puts the day's insight there).
export function NowPanel({ weather, unit, units, colorCoding, liveCode, aside = null }) {
  const { current, daily, hourly, timezone } = weather
  const info = getWeatherInfo(liveCode, !current.is_day, current.severe_storm)
  const hi = daily.temperature_2m_max?.[0]
  const lo = daily.temperature_2m_min?.[0]
  const dayTemp = (f) => (
    <b style={tempStyle(f, colorCoding.current, 0.3, colorCoding.glow, colorCoding.frost)}>{toTemp(f, unit)}°</b>
  )
  const line = headline(weather, currentHourIndex(hourly, timezone), liveCode, unit, units)

  const main = (
    <>
      <div className="wh-reading">
        <span className="wh-reading-icon"><WeatherIcon id={info.icon} alt="" /></span>
        <span
          className="wh-reading-temp"
          style={tempStyle(current.temperature_2m, colorCoding.current, 1, colorCoding.glow, colorCoding.frost)}
        >
          {toTemp(current.temperature_2m, unit)}<span className="wh-reading-unit">°{unit}</span>
        </span>
      </div>
      <p className="wh-cond">{info.label}</p>
      <p className="wh-temps">
        <span>Feels like {dayTemp(current.apparent_temperature)}</span>
        {hi != null && lo != null && (
          <span>High {dayTemp(hi)} · Low {dayTemp(lo)}</span>
        )}
      </p>
    </>
  )

  return (
    <section className="card wh-panel wh-now" aria-label="Current conditions">
      {aside ? (
        <div className="wh-now-top">
          <div className="wh-now-main">{main}</div>
          <div className="wh-now-aside">{aside}</div>
        </div>
      ) : main}
      {line && <p className="wh-headline">{line}</p>}
      <NextHours weather={weather} liveCode={liveCode} unit={unit} colorCoding={colorCoding} />
    </section>
  )
}

const NEXT_HOURS = 6

// The next few hours along the foot of the reading, picked the same way as the
// 48-hour graph: the live reading now, the nowcast's say for the hours after.
function NextHours({ weather, liveCode, unit, colorCoding }) {
  const { hourly, current, minutely_15: minutely, timezone } = weather
  const start = currentHourIndex(hourly, timezone)
  const n = Math.max(0, Math.min(NEXT_HOURS, hourly.time.length - start))
  if (n < 2) return null

  const hours = Array.from({ length: n }, (_, k) => {
    const i = start + k
    const time = hourly.time[i]
    const code = k === 0
      ? (liveCode ?? hourly.weather_code[i])
      : nowcastHourlyCode(hourly.weather_code[i], minutely, time, current)
    const temp = k === 0 && Number.isFinite(current.temperature_2m) ? current.temperature_2m : hourly.temperature_2m[i]
    return {
      time,
      when: k === 0 ? 'Now' : hourLabel(time),
      info: getWeatherInfo(code, hourly.is_day?.[i] === 0),
      temp,
      pop: hourly.precipitation_probability?.[i] ?? 0,
    }
  })

  return (
    <ol className="wh-next" aria-label="Next hours" style={{ '--hours': n }}>
      {hours.map((h) => (
        <li
          key={h.time}
          className="wh-next-hour"
          aria-label={`${h.when}: ${h.info.label}, ${toTemp(h.temp, unit)}°${h.pop >= 10 ? `, ${h.pop}% chance of precipitation` : ''}`}
        >
          <span className="wh-next-time" aria-hidden="true">{h.when}</span>
          <span className="wh-next-icon" aria-hidden="true"><WeatherIcon id={h.info.icon} alt="" /></span>
          <span
            className="wh-next-temp"
            aria-hidden="true"
            style={tempStyle(h.temp, colorCoding.hourly, 0.35, colorCoding.glow, colorCoding.frost)}
          >
            {toTemp(h.temp, unit)}°
          </span>
          <span className={`wh-day-chance wh-next-chance${h.pop >= 10 ? '' : ' is-none'}`} aria-hidden="true">
            <Droplets size={11} aria-hidden="true" />{h.pop}%
          </span>
        </li>
      ))}
    </ol>
  )
}

function RadarPanel({ location, weather, radarMode, radarSource, weatherAnimations, onNavigate }) {
  return (
    <section className="card wh-panel wh-radar" aria-label="Radar">
      <WeatherRadar
        location={location}
        timezone={weather.timezone}
        mode={radarMode}
        source={radarSource}
        rainFx={weatherAnimations}
        snow={isSnowing(weather.current)}
        onOpen={() => onNavigate('today')}
      />
    </section>
  )
}

function DayColumns({ weather, unit, colorCoding, onOpenDay, onNavigate }) {
  const { daily, current, timezone } = weather
  const n = Math.min(DAYS, daily.time.length)
  const highs = daily.temperature_2m_max.slice(0, n)
  const lows = daily.temperature_2m_min.slice(0, n)
  const weekMin = Math.min(...lows)
  const weekMax = Math.max(...highs)
  const span = weekMax - weekMin || 1
  const pos = (f) => Math.min(100, Math.max(0, ((f - weekMin) / span) * 100))
  const cc = colorCoding.daily
  const listRef = useRef(null)

  // Left and right step between the days, like a toolbar.
  const onKeyDown = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    const buttons = [...listRef.current.querySelectorAll('button')]
    const i = buttons.indexOf(document.activeElement)
    if (i < 0) return
    e.preventDefault()
    buttons[Math.max(0, Math.min(buttons.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1)))].focus()
  }

  return (
    <section className="card wh-panel wh-days" aria-labelledby="wh-days-title">
      <div className="wh-head">
        <h2 id="wh-days-title" className="wh-title">{n}-day forecast</h2>
        <button type="button" className="wh-link" onClick={() => onNavigate('daily')} title="This week">
          This week
          <ArrowRight size={14} aria-hidden="true" />
        </button>
      </div>
      <ol className="wh-day-cols" ref={listRef} onKeyDown={onKeyDown} style={{ '--days': n }}>
        {daily.time.slice(0, n).map((date, i) => {
          const info = getWeatherInfo(daily.weather_code[i], false)
          const chance = daily.precipitation_probability_max?.[i] ?? 0
          const lo = lows[i], hi = highs[i]
          const name = i === 0 ? 'Today' : weekdayLabel(date, timezone)
          return (
            <li key={date}>
              <button
                type="button"
                className={`wh-day${i === 0 ? ' wh-day--today' : ''}`}
                onClick={() => onOpenDay(i)}
                aria-label={`${name}, ${shortDate(date)}: ${info.label}, high ${toTemp(hi, unit)}°, low ${toTemp(lo, unit)}°${chance >= 10 ? `, ${chance}% chance of precipitation` : ''}. Open in This week.`}
                title={`${name}: ${info.label}`}
              >
                <span className="wh-day-name">{name}</span>
                <span className="wh-day-date">{shortDate(date)}</span>
                <span className="wh-day-icon"><WeatherIcon id={info.icon} alt="" /></span>
                <span className={`wh-day-chance${chance >= 10 ? '' : ' is-none'}`}>
                  <Droplets size={11} aria-hidden="true" />{chance}%
                </span>
                <span className="wh-day-hi" style={tempStyle(hi, cc, 0.35, colorCoding.glow, colorCoding.frost)}>{toTemp(hi, unit)}°</span>
                <span className="wh-day-track" aria-hidden="true">
                  <span
                    className="wh-day-bar"
                    style={{
                      bottom: `${pos(lo)}%`,
                      height: `${Math.max(pos(hi) - pos(lo), 4)}%`,
                      background: cc ? `linear-gradient(0deg, ${tempInk(lo)}, ${tempInk(hi)})` : 'var(--graph-line)',
                    }}
                  />
                  {i === 0 && current.temperature_2m != null && (
                    <span className="wh-day-now" style={{ bottom: `${pos(current.temperature_2m)}%` }} />
                  )}
                </span>
                <span className="wh-day-lo" style={tempStyle(lo, cc, 0.35, colorCoding.glow, colorCoding.frost)}>{toTemp(lo, unit)}°</span>
              </button>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function Tile({ icon: Icon, label, value, sub, color, meter, visual, onOpen }) {
  return (
    <button type="button" className="wh-tile" onClick={onOpen} title={`${label}: more in Details`}>
      <span className="wh-tile-label">
        <Icon size={14} aria-hidden="true" style={color ? { color } : undefined} />
        {label}
      </span>
      <span className="wh-tile-body">
        <span className="wh-tile-text">
          <span className="wh-tile-value">{value}</span>
          {sub && <span className="wh-tile-sub">{sub}</span>}
        </span>
        {visual}
      </span>
      {meter != null && (
        <span className="wh-meter" aria-hidden="true">
          <i style={{ width: `${Math.max(0, Math.min(100, meter))}%`, background: color ?? 'var(--accent)' }} />
        </span>
      )}
    </button>
  )
}

export function DetailTiles({ weather, unit, units, airQuality, colorCoding, nowIso, onOpenDetail }) {
  const { current, daily } = weather
  const tint = (c) => (colorCoding.details ? c : undefined)
  const open = (id) => () => onOpenDetail(id)

  const rain = daily.precipitation_probability_max?.[0]
  const rainSum = daily.precipitation_sum?.[0]
  const wind = current.wind_speed_10m
  const gust = current.wind_gusts_10m
  const dir = current.wind_direction_10m
  const humidity = current.relative_humidity_2m
  const uvIndex = current.uv_index ?? 0
  const uv = getUVLabel(uvIndex)
  const aqi = airQuality?.us_aqi
  const visMi = current.visibility != null ? current.visibility / METERS_PER_MILE : null

  const events = sunEvents(daily)
  const nextSun = events.find((e) => e.iso > nowIso) ?? null
  const rise = daily.sunrise?.[0], set = daily.sunset?.[0]
  const dayFrac = rise && set
    ? ((naiveMinutes(nowIso) - naiveMinutes(rise)) / (naiveMinutes(set) - naiveMinutes(rise))) * 100
    : null
  const daylight = rise && set ? daylightLength(rise, set) : null

  return (
    <section className="wh-tiles" aria-label="Conditions now">
      <Tile
        icon={CloudRain}
        label="Precipitation"
        value={rain != null ? `${rain}%` : '-'}
        sub={rainSum >= 0.01 ? `${formatPrecip(rainSum, units)} expected today` : 'Chance today'}
        color={tint(rain != null ? getPrecipInfo(rain).color : null)}
        meter={rain ?? 0}
        onOpen={open('precip')}
      />
      <Tile
        icon={Wind}
        label="Wind"
        value={formatWind(wind, units)}
        sub={[
          dir != null && `From ${getWindDirection(dir)}`,
          gust != null && `gusts ${formatWind(gust, units)}`,
        ].filter(Boolean).join(', ') || null}
        color={tint(wind != null ? getWindInfo(wind).color : null)}
        visual={dir != null && (
          <span className="wh-compass" aria-hidden="true">
            <svg viewBox="0 0 40 40" width="40" height="40">
              <circle cx="20" cy="20" r="18" />
              {/* Points the way the wind blows: from `dir`, so towards dir + 180. */}
              <path d="M20 7 L25 22 L20 19 L15 22 Z" transform={`rotate(${dir + 180} 20 20)`} />
            </svg>
          </span>
        )}
        onOpen={open('wind')}
      />
      <Tile
        icon={Droplets}
        label="Humidity"
        value={humidity != null ? `${Math.round(humidity)}%` : '-'}
        sub={current.dew_point_2m != null ? `Dew point ${toTemp(current.dew_point_2m, unit)}°` : null}
        color={tint(humidity != null ? getHumidityInfo(humidity).color : null)}
        meter={humidity ?? 0}
        onOpen={open('humidity')}
      />
      <Tile
        icon={Sun}
        label="UV index"
        value={Math.round(uvIndex)}
        sub={uv.label}
        color={tint(uv.color)}
        meter={(uvIndex / 11) * 100}
        onOpen={open('uv')}
      />
      {aqi != null ? (
        <Tile
          icon={Leaf}
          label="Air quality"
          value={Math.round(aqi)}
          sub={getAQIInfo(aqi).label}
          color={tint(getAQIInfo(aqi).color)}
          meter={(aqi / 300) * 100}
          onOpen={open('air')}
        />
      ) : (
        <Tile
          icon={Eye}
          label="Visibility"
          value={formatVisibility(current.visibility, units)}
          sub={visMi != null ? getVisibilityInfo(visMi).label : null}
          color={tint(visMi != null ? getVisibilityInfo(visMi).color : null)}
          meter={visMi != null ? (visMi / 10) * 100 : null}
          onOpen={open('visibility')}
        />
      )}
      <Tile
        icon={nextSun?.kind === 'rise' ? Sunrise : Sunset}
        label={nextSun ? (nextSun.kind === 'rise' ? 'Sunrise' : 'Sunset') : 'Daylight'}
        value={nextSun ? formatMinutes(isoMinutes(nextSun.iso)) : (daylight ?? '-')}
        sub={nextSun
          ? `in ${untilText(naiveMinutes(nextSun.iso) - naiveMinutes(nowIso))}${daylight ? ` · ${daylight} of daylight` : ''}`
          : 'Today'}
        color={tint(SUN_ORANGE)}
        meter={dayFrac}
        onOpen={open('sun')}
      />
    </section>
  )
}

export function TodayPage(props) {
  const {
    weather, location, alerts, unit, units, radarClear, radarTrend, airQuality, colorCoding, nowcastMode,
    hasActiveAlert, onNavigate, onOpenDay, onOpenDetail,
    stormOfferKind, stormOfferLabel, stormOfferPhase, stormOfferTint, onStormOpen,
  } = props
  const { current, hourly, daily, timezone } = weather

  const nowIso = localNow(timezone)
  const liveCode = liveWeatherCode(current, weather.minutely_15, radarClear)
  const briefingOnTomorrow = briefingDay({ daily, ...placeNow(timezone) }) === 'tomorrow'

  return (
    <div className="web-page wh">
      {stormOfferKind && (
        <StormCenterBanner
          kind={stormOfferKind}
          label={stormOfferLabel}
          phase={stormOfferPhase}
          tint={stormOfferTint}
          onOpen={onStormOpen}
        />
      )}
      <WeatherAlerts alerts={alerts} location={location} />

      <PlaceBar {...props} />

      <div className="wh-hero">
        <NowPanel weather={weather} unit={unit} units={units} colorCoding={colorCoding} liveCode={liveCode} />
        <RadarPanel {...props} />
      </div>

      <BriefingCard
        className="wh-brief"
        hourly={hourly}
        daily={daily}
        current={current}
        yesterday={weather.yesterday}
        timezone={timezone}
        unit={unit}
        units={units}
        airQuality={airQuality}
        colorCode={colorCoding.glance}
      />

      {/* What matters most about the day, where it's seen: right under the reading. */}
      <div className="wh-insight">
        <WeatherOverview
          hourly={hourly}
          daily={daily}
          current={current}
          minutely={weather.minutely_15}
          radarClear={radarClear}
          timezone={timezone}
          hasActiveAlert={hasActiveAlert}
          unit={unit}
          units={units}
          airQuality={airQuality}
          showConditions={false}
          showAirQuality={false}
          // The Briefing card above says what to wear, and covers tomorrow from sunset.
          showClothing={false}
          skipTomorrow={briefingOnTomorrow}
          colorCode={colorCoding.overview}
        />
      </div>

      {/* Only while rain or snow is falling or on its way; empty (and hidden) otherwise. */}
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

      <section className="card wh-panel wh-hours" aria-labelledby="wh-hours-title">
        <div className="wh-head">
          <h2 id="wh-hours-title" className="wh-title">Next 48 hours</h2>
          <div className="wh-legend" aria-hidden="true">
            <span><i className="wh-legend-line" />Temperature</span>
            <span><i className="wh-legend-bar" />Chance of precipitation</span>
            <span className="wh-legend-night"><i />Night</span>
          </div>
        </div>
        <HourGraph weather={weather} unit={unit} units={units} colorCoding={colorCoding} radarClear={radarClear} />
      </section>

      <DayColumns weather={weather} unit={unit} colorCoding={colorCoding} onOpenDay={onOpenDay ?? (() => onNavigate('daily'))} onNavigate={onNavigate} />

      <div className="wh-lower">
        <DetailTiles
          weather={weather}
          unit={unit}
          units={units}
          airQuality={airQuality}
          colorCoding={colorCoding}
          nowIso={nowIso}
          onOpenDetail={onOpenDetail ?? (() => onNavigate('details'))}
        />
      </div>

      <footer className="wh-foot">
        <SourceNote current={current} minutely={weather.minutely_15} radarClear={radarClear} />
      </footer>
    </div>
  )
}
