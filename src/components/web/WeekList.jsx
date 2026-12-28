import { useMemo, useState } from 'react'
import { LandingIcon } from '../LandingIcon'
import { SkyBand } from './SkyBand'
import { dayRange, hourIndexesForDate, hourLabel, weekdayLabel } from './webData'
import { buildHours } from './hoursData'
import { nightAhead } from '../../utils/briefing'
import { dayChange } from '../../utils/dayChange'
import { weekInWords } from '../../utils/weekInWords'
import { dayRain, getDayInfo, withWind, getWeatherInfo, precipTier, tempInk, toTemp } from '../../utils/weatherCodes'

const DAYS = 7
const DAWN = 31      // 7 AM tomorrow, where a night's weather ends
const WAKE = 6        // a day opened starts at 6 AM
const TODAY_HOURS = 12 // today opened runs this far on from now
const FIGURES = 6

// What's left of today once the sun is down: the night ahead, not the day that's over.
function tonight({ hourly }, hours, todayStr) {
  const night = nightAhead({ hourly, todayStr, nowHour: +hours[0].time.slice(11, 13) })
  if (!night) return null
  const ahead = hours.slice(0, Math.min(night.to, DAWN) - night.from)
  const code = ahead.reduce((a, h) => (precipTier(h.code) > precipTier(a) ? h.code : a), hours[0].code)
  return { code, low: Math.min(night.low, hours[0].temp), chance: Math.max(...ahead.map((h) => h.pop)) }
}

// The hours a day opens to.
function hoursOf({ hourly }, date, i, ahead) {
  if (i === 0) return ahead.slice(0, TODAY_HOURS).map((h) => ({ ...h, live: h.k === 0 }))
  return hourIndexesForDate(hourly, date).filter((k) => +hourly.time[k].slice(11, 13) >= WAKE).map((k) => ({
    time: hourly.time[k], code: hourly.weather_code[k], temp: hourly.temperature_2m[k],
    pop: hourly.precipitation_probability?.[k], night: hourly.is_day?.[k] === 0,
  }))
}

function DayHours({ hours, unit, tinted, name, onOpen }) {
  const every = hours.length / FIGURES
  const figures = Array.from({ length: FIGURES }, (_, k) => hours[Math.floor((k + 0.5) * every)])
  return (
    <div className="fh-day-more">
      <SkyBand hours={hours} className="fh-band--day" />
      <ol className="fh-day-figures">
        {figures.map((h) => (
          <li key={h.time}>
            <b style={tinted ? { color: tempInk(h.temp) } : undefined}>{toTemp(h.temp, unit)}°</b>
            <span>{hourLabel(h.time)}</span>
          </li>
        ))}
      </ol>
      <button type="button" className="wh-link" onClick={onOpen} aria-label={`${name} in full`}>Full day</button>
    </div>
  )
}

/** The week: a sentence on it, then a day a row, with its low and high on one shared scale.
    A day opens in place to its hours, and from there to its page. */
export function WeekList({ weather, unit, colorCoding, radarClear, nowIso, onOpenDay, onOpenAll }) {
  const { daily, timezone } = weather
  const [open, setOpen] = useState(null) // the date open, if any
  const ahead = useMemo(() => buildHours(weather, radarClear), [weather, radarClear])
  const n = Math.min(DAYS, daily.time.length)
  const night = daily.sunset?.[0] && nowIso > daily.sunset[0] && ahead.length ? tonight(weather, ahead, nowIso.slice(0, 10)) : null
  const tinted = colorCoding.daily

  const days = daily.time.slice(0, n).map((date, i) => {
    const hours = hoursOf(weather, date, i, ahead)
    if (i === 0 && night) {
      const info = getWeatherInfo(night.code, true)
      return { date, hours, name: 'Tonight', icon: info.icon, sky: info.label, lo: night.low, hi: ahead[0].temp, chance: night.chance, night: true }
    }
    const info = withWind(getDayInfo(daily.weather_code[i], i === 0 ? null : dayRain(daily, i)), daily.weather_code[i], daily.wind_speed_10m_max?.[i], daily.wind_gusts_10m_max?.[i])
    return {
      date, hours, ...dayRange(weather, i),
      name: i === 0 ? 'Today' : weekdayLabel(date, timezone),
      icon: info.icon,
      // A day that goes from rain to snow says both.
      sky: dayChange(weather.hourly, date, i === 0 ? nowIso.slice(0, 13) : '') ?? info.label,
      chance: daily.precipitation_probability_max?.[i] ?? 0,
    }
  })
  const temps = days.flatMap((d) => [d.lo, d.hi]).filter(Number.isFinite)
  const min = Math.min(...temps)
  const span = Math.max(...temps) - min || 1
  const pos = (f) => ((f - min) / span) * 100
  const words = weekInWords(daily, n, (f) => `${toTemp(f, unit)}°`)

  return (
    <section className="fh-sec fh-week" aria-labelledby="fh-week-title">
      <div className="fh-head">
        <h2 id="fh-week-title" className="fh-title">{words || `${n}-day forecast`}</h2>
        <button type="button" className="wh-link" onClick={onOpenAll}>More days</button>
      </div>
      <ol className="fh-days">
        {days.map((d, i) => {
          const isOpen = open === d.date
          const opens = d.hours.length >= FIGURES
          const range = d.night ? `now ${toTemp(d.hi, unit)}°, low ${toTemp(d.lo, unit)}°` : `high ${toTemp(d.hi, unit)}°, low ${toTemp(d.lo, unit)}°`
          return (
            <li key={d.date}>
              <button
                type="button"
                className="fh-day"
                aria-expanded={opens ? isOpen : undefined}
                onClick={() => (opens ? setOpen(isOpen ? null : d.date) : onOpenDay(i))}
                aria-label={`${d.name}: ${d.sky}, ${range}, ${d.chance}% chance of precipitation`}
              >
                <span className="fh-day-name">{d.name}</span>
                <LandingIcon className="fh-day-icon" id={d.icon} title={d.sky} />
                <span className="fh-day-chance">{d.chance >= 10 ? `${d.chance}%` : ''}</span>
                <span className="fh-day-scale" style={{ '--lo': `${pos(d.lo)}%`, '--hi': `${pos(d.hi)}%` }}>
                  <span className="fh-day-lo">{toTemp(d.lo, unit)}°</span>
                  <span className="fh-day-pill" style={{ background: tinted ? tempInk(d.hi) : 'var(--graph-line)' }} />
                  <span className="fh-day-hi">{toTemp(d.hi, unit)}°</span>
                </span>
              </button>
              {opens && (
                <div className={`fh-day-fold${isOpen ? ' is-open' : ''}`} inert={!isOpen}>
                  <div><DayHours hours={d.hours} unit={unit} tinted={tinted} name={d.name} onOpen={() => onOpenDay(i)} /></div>
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
