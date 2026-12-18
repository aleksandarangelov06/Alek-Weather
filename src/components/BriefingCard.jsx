import { memo, useState } from 'react'
import {
  ChevronDown, CloudLightning, CloudHail, CloudSnow, CloudRain, CloudDrizzle, CloudFog,
  Wind, Sun, Moon, CloudSun, CloudMoon, Cloud, Shirt,
} from 'lucide-react'
import { TankTop, Shorts, LongSleeve, Hoodie, Jacket, Coat, Parka, Beanie, Mitten, Boot, RainUmbrella } from './clothingGlyphs'
import { GlanceDetails } from './TodayCard'
import { LEVEL_COLOR, MONO_INK, hazardIcon, hazardFmt } from './glanceShared'
import { toTemp, tempInk } from '../utils/weatherCodes'
import { todayWindow, tomorrowWindow, dayHazards } from '../utils/todayOutlook'
import { briefingDay, afterSunset, buildBriefing, placeNow } from '../utils/briefing'

const MORE_KEY = 'alek-weather-brief-more'

const OUTFIT_ICONS = {
  tank: TankTop, shorts: Shorts, shirt: Shirt, longsleeve: LongSleeve, hoodie: Hoodie,
  jacket: Jacket, coat: Coat, parka: Parka, beanie: Beanie, mitten: Mitten,
}

function partIcon(icon, isDay) {
  switch (icon) {
    case 'storm':   return CloudLightning
    case 'ice':     return CloudHail
    case 'snow':    return CloudSnow
    case 'rain':    return CloudRain
    case 'drizzle': return CloudDrizzle
    case 'fog':     return CloudFog
    case 'wind':    return Wind
    case 'clear':   return isDay ? Sun : Moon
    case 'partly':  return isDay ? CloudSun : CloudMoon
    default:        return Cloud
  }
}

/**
 * Today's or tomorrow's weather in words: a headline about what's different, what to wear,
 * the morning, afternoon and evening, and anything to watch out for. It turns to tomorrow
 * at sunset. "More" opens what At a Glance used to show; with `expanded` that's
 * always open and the button goes.
 */
export const BriefingCard = memo(function BriefingCard({ hourly, daily, current, yesterday, timezone, unit, units, airQuality, colorCode = true, className = '', expanded = false }) {
  const mono = !colorCode
  const { todayStr, hourStr, nowIso } = placeNow(timezone)
  const autoDay = briefingDay({ daily, todayStr, nowIso })
  // A pick holds until the automatic day changes (at sunset, or at midnight).
  const [picked, setPicked] = useState(null)
  const [slide, setSlide] = useState(null)
  const [more, setMore] = useState(() => localStorage.getItem(MORE_KEY) === 'open')

  const tomorrowWin = tomorrowWindow(hourly, todayStr)
  const wanted = picked && picked.auto === autoDay && picked.today === todayStr ? picked.day : autoDay
  const day = wanted === 'tomorrow' && tomorrowWin ? 'tomorrow' : 'today'
  const isTomorrow = day === 'tomorrow'
  const win = isTomorrow ? tomorrowWin : todayWindow(hourly, todayStr, hourStr)
  const hazards = dayHazards(hourly, win, { aqHourly: airQuality?.hourly, fmt: hazardFmt(unit, units) })
  const brief = buildBriefing({
    hourly, daily, yesterday, current, todayStr, nowHour: Number(hourStr), day, hazards,
    fmt: (f) => `${toTemp(f, unit)}°`,
  })

  const pick = (id) => {
    if (id === day) return
    setSlide(id === 'tomorrow' ? 'next' : 'prev')
    setPicked({ day: id, auto: autoDay, today: todayStr })
  }
  const toggleMore = () => {
    setMore(open => {
      localStorage.setItem(MORE_KEY, open ? 'closed' : 'open')
      return !open
    })
  }

  const fmtTemp = (f) => `${toTemp(f, unit)}°`
  const ink = (f) => (mono || f == null ? undefined : tempInk(f))
  const tone = mono || !brief ? null
    : brief.tone === 'wet' ? 'var(--cond-blue)'
    : brief.tone === 'temp' ? (brief.toneF != null ? tempInk(brief.toneF) : null)
    : LEVEL_COLOR[brief.tone]
  const weekday = brief
    ? new Date(`${brief.dateStr}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' })
    : ''
  const OutfitIcon = brief?.outfit ? OUTFIT_ICONS[brief.outfit.item] : null
  const Accessory = brief?.outfit?.accessory === 'boots' ? Boot : brief?.outfit?.accessory === 'umbrella' ? RainUmbrella : null

  return (
    <div
      className={`card brief-card glance-card glance-card--shown${brief?.notable ? ' brief-card--notable' : ''}${mono ? ' glance-card--mono brief-card--mono' : ''}${className ? ` ${className}` : ''}`}
      style={tone ? { '--brief-c': tone } : undefined}
    >
      <div className="glance-head">
        <div className="section-label">{weekday.toUpperCase() || 'BRIEFING'}</div>
        <div className={`glance-switch${isTomorrow ? ' glance-switch--tomorrow' : ''}`} role="group" aria-label="Day to show">
          <span className="glance-switch-pill" aria-hidden="true" />
          <button type="button" className="glance-switch-btn" onClick={() => pick('today')} aria-pressed={!isTomorrow}>
            {afterSunset({ daily, todayStr, nowIso }) ? 'Tonight' : 'Today'}
          </button>
          <button type="button" className="glance-switch-btn" onClick={() => pick('tomorrow')} disabled={!tomorrowWin} aria-pressed={isTomorrow}>
            Tomorrow
          </button>
        </div>
      </div>

      {brief && (
        <div key={day} className={`brief-pane${slide ? ` glance-pane--${slide}` : ''}`}>
          <p className="brief-headline glance-anim" style={{ '--i': 0 }}>{brief.headline}</p>

          {brief.outfit && (
            <div className="brief-outfit glance-anim" style={{ '--i': 1 }}>
              <span className="brief-outfit-icons" aria-hidden="true">
                {OutfitIcon && <OutfitIcon size={30} className="brief-outfit-icon" style={{ color: ink(brief.outfit.feels) }} />}
                {Accessory && <Accessory size={30} className="brief-outfit-icon brief-outfit-icon--accessory" />}
              </span>
              <span className="brief-outfit-body">
                <span className="brief-outfit-when">{brief.outfit.when}</span>
                <span className="brief-outfit-text">{brief.outfit.text}</span>
                {brief.outfit.then && <span className="brief-outfit-then">{brief.outfit.then}</span>}
              </span>
            </div>
          )}

          {brief.parts.length > 0 && (
            <div className="brief-parts glance-anim" style={{ '--i': 2, '--parts': brief.parts.length }}>
              {brief.parts.map(p => {
                const Icon = partIcon(p.icon, p.isDay)
                return (
                  <div key={p.id} className="brief-part" aria-label={`${p.label}: ${p.word}, ${p.temp != null ? fmtTemp(p.temp) : 'no temperature'}`}>
                    <span className="brief-part-label" aria-hidden="true">{p.label}</span>
                    <span className="brief-part-main" aria-hidden="true">
                      <Icon size={22} className="brief-part-icon" />
                      {p.temp != null && <span className="brief-part-temp" style={{ color: ink(p.temp) }}>{fmtTemp(p.temp)}</span>}
                    </span>
                    <span className="brief-part-word" aria-hidden="true">{p.word}</span>
                  </div>
                )
              })}
            </div>
          )}

          {brief.watch.length > 0 && (
            <ul className="brief-watch glance-anim" style={{ '--i': 3 }} aria-label="Watch out for">
              {brief.watch.map(h => {
                const Icon = hazardIcon(h, false)
                return (
                  <li key={h.id} className="brief-watch-item" style={{ '--glance-c': mono ? MONO_INK : LEVEL_COLOR[h.level] }}>
                    <Icon size={16} className="brief-watch-icon" aria-hidden="true" />
                    <span className="brief-watch-label">{h.label}</span>
                    <span className="brief-watch-when">{h.when}</span>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}

      {!expanded && (
        <button type="button" className="brief-more" onClick={toggleMore} aria-expanded={more}>
          <span>{more ? 'Less' : 'More'}</span>
          <ChevronDown size={16} className="brief-more-chevron" aria-hidden="true" />
        </button>
      )}
      {(more || expanded) && (
        <div className="brief-details">
          <GlanceDetails
            hourly={hourly} daily={daily} current={current} yesterday={yesterday} timezone={timezone}
            unit={unit} units={units} airQuality={airQuality} colorCode={colorCode} day={day} slide={slide}
          />
        </div>
      )}
    </div>
  )
})
