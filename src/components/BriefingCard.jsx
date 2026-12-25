import { memo, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  CloudLightning, CloudHail, CloudSnow, CloudRain, CloudDrizzle, CloudFog,
  Wind, Sun, Moon, CloudSun, CloudMoon, Cloud, Snowflake, ThermometerSun, ThermometerSnowflake,
  TreePine, Car, Footprints,
} from 'lucide-react'
import { Pieces } from './ClothingPieces'
import { LEVEL_COLOR, MONO_INK, hazardIcon, hazardFmt } from './glanceShared'
import { DayCurve } from './DayCurve'
import { hourlyAsNow, toTemp, tempInk } from '../utils/weatherCodes'
import { todayWindow, tomorrowWindow, dayHazards, rateActivities, scoreColor, scoreLabel } from '../utils/todayOutlook'
import { PARTS, addDays, afterSunset, buildBriefing, hourWet, nightAhead, placeNow, unsaidWatch, outfitPieces } from '../utils/briefing'
import { dayHeadsUp } from '../utils/headsUp'
import { useClimate } from '../utils/climate'

const HEADS_ICONS = { hot: ThermometerSun, cold: ThermometerSnowflake, wet: CloudRain, snow: Snowflake, wind: Wind }
const HEADS_COLOR = {
  hot: 'var(--cond-orange)', cold: 'var(--cond-info)', wet: 'var(--cond-blue)', snow: 'var(--cond-info)',
  wind: 'color-mix(in srgb, var(--text-primary) 72%, transparent)',
}

const ACTIVITIES = [
  { id: 'driving',  label: 'Driving',  Icon: Car },
  { id: 'exercise', label: 'Exercise', Icon: Footprints },
  { id: 'outside',  label: 'Outdoors', Icon: TreePine },
]

/** At most this many lines under Watch for: the serious first, then what's unusual. */
const WATCH_MAX = 4

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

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

// "Partly sunny and chilly. About like yesterday." The first sentence leads; the rest is
// said more quietly.
function splitHeadline(text) {
  const at = text.indexOf('. ')
  return at === -1 ? [text, ''] : [text.slice(0, at + 1), text.slice(at + 2)]
}

// "mid December", for the line that says a day is ordinary for its date.
function partOfMonth(dateStr) {
  const d = Number(dateStr.slice(8, 10))
  const m = MONTHS[Number(dateStr.slice(5, 7)) - 1]
  return `${d <= 10 ? 'early' : d <= 20 ? 'mid' : 'late'} ${m}`
}

/**
 * Today's or tomorrow's weather as three questions: how it feels (the high and low, now,
 * against yesterday, and the temperature from morning to evening), what to wear (each piece, and what to
 * change into later) and what to watch for (hazards, and anything unusual for the date).
 * What the day is good for goes under those. With room, the temperature takes one side and
 * the rest stack on the other. It opens on today; only the
 * reader turns it to tomorrow.
 * In the desktop dialog (`headSlot`) the day, score and switch go up in its header.
 */
export const BriefingCard = memo(function BriefingCard({ hourly: forecast, liveCode = null, wetEnds = null, daily, current, yesterday, timezone, unit, units, airQuality, colorCode = true, className = '', headSlot = null, place = null }) {
  const mono = !colorCode
  const { todayStr, hourStr, nowIso } = placeNow(timezone)
  // The hour under way goes by the weather now, as the reading above the card does.
  const hourly = useMemo(
    () => hourlyAsNow(forecast, forecast?.time?.indexOf(`${todayStr}T${hourStr}:00`) ?? -1, liveCode),
    [forecast, todayStr, hourStr, liveCode],
  )
  const sunDown = afterSunset({ daily, todayStr, nowIso })
  // A pick holds until midnight, when the days themselves move on.
  const [picked, setPicked] = useState(null)
  const [slide, setSlide] = useState(null)
  const tomorrowWin = tomorrowWindow(hourly, todayStr)
  const wanted = picked?.today === todayStr ? picked.day : 'today'
  const day = wanted === 'tomorrow' && tomorrowWin ? 'tomorrow' : 'today'
  const isTomorrow = day === 'tomorrow'
  const win = isTomorrow ? tomorrowWin : todayWindow(hourly, todayStr, hourStr)
  const fmtUnits = hazardFmt(unit, units)
  const hazards = dayHazards(hourly, win, { aqHourly: airQuality?.hourly, fmt: fmtUnits })
  const ratings = rateActivities(hourly, win, airQuality?.hourly)

  // What's unusual is judged against the normals for the date, when this place has them stored.
  // They're only loaded by opening Averages: 150 requests is too many to spend on every place.
  const climate = useClimate({ latitude: place?.latitude, longitude: place?.longitude, timezone })
  const headsFmt = {
    ...fmtUnits,
    rain: (inches) => (units?.precip === 'mm' ? `${Math.round(inches * 25.4)} mm` : `${inches < 1 ? inches.toFixed(2) : inches.toFixed(1)} in`),
  }
  const fmtTemp = (f) => `${toTemp(f, unit)}°`
  const wetTonight = sunDown && !!hourly?.time?.some((t, i) => t.startsWith(todayStr) && t.slice(11, 13) >= hourStr && hourWet(hourly, i)?.sure)
  // A day's heads-ups and its words. The words leave out what a heads-up already says.
  const readDay = (d, dHazards) => {
    const tmr = d === 'tomorrow'
    const dateStr = tmr ? addDays(todayStr, 1) : todayStr
    const at = Math.max(0, daily?.time?.indexOf(dateStr) ?? 0)
    const dNormals = climate.days?.[dateStr.slice(5)] ?? null
    const all = dayHeadsUp({ daily, dayIdx: at, yesterday, normals: dNormals, fmt: headsFmt })
    // Once the sun is down, today's high is behind us: nothing left to say about its warmth.
    // Nor about how much rain or snow the day had, when no more is likely before midnight.
    const isOver = (x) => x.tone === 'hot' || ((x.tone === 'wet' || x.tone === 'snow') && !wetTonight)
    const dHeads = sunDown && !tmr ? all.filter(x => !isOver(x)) : all
    const words = buildBriefing({
      hourly, daily, yesterday, current, todayStr, nowHour: Number(hourStr), day: d, hazards: dHazards, heads: dHeads, fmt: fmtTemp, liveCode, wetEnds,
    })
    return { brief: words, heads: words ? dHeads : [], usual: all.length === 0, normals: words ? dNormals : null, dayIdx: words ? at : 0 }
  }
  const { brief, heads, usual, normals, dayIdx } = readDay(day, hazards)

  const pick = (id) => {
    if (id === day) return
    setSlide(id === 'tomorrow' ? 'next' : 'prev')
    setPicked({ day: id, today: todayStr })
  }

  const ink = (f) => (mono || f == null ? undefined : tempInk(f))
  const weekday = brief
    ? new Date(`${brief.dateStr}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' })
    : ''
  const night = !isTomorrow && Number(hourStr) >= 18

  // ── How it feels ──
  // From the evening on, today's high is behind us: it's the night ahead, to tomorrow morning.
  const tonight = isTomorrow ? null : nightAhead({ hourly, todayStr, nowHour: Number(hourStr) })
  const hi = tonight ? tonight.low : daily?.temperature_2m_max?.[dayIdx]
  const lo = tonight ? null : daily?.temperature_2m_min?.[dayIdx]
  const refHi = isTomorrow ? daily?.temperature_2m_max?.[0] : yesterday?.max
  const than = isTomorrow ? 'today' : 'yesterday'
  let vs = null
  if (!tonight && hi != null && refHi != null) {
    const d = toTemp(hi, unit) - toTemp(refHi, unit)
    vs = d === 0 ? `same high as ${than}` : `high ${Math.abs(d)}° ${d > 0 ? 'warmer' : 'colder'} than ${than}`
  }
  const nowT = !isTomorrow ? current?.temperature_2m : null
  const lowLine = tonight && (tonight.lowAt ? `Low around ${tonight.lowAt}` : 'As cold as it gets tonight')
  const feelLine = [lowLine, nowT != null ? `${lowLine ? 'now' : 'Now'} ${fmtTemp(nowT)}` : null, vs].filter(Boolean).join(' · ')

  // The curve runs over the hours of the parts named under it, each part as wide as its hours.
  const spans = tonight?.spans ?? PARTS
  const curveFrom = tonight ? tonight.from : isTomorrow ? PARTS[0].from : Math.max(Number(hourStr), PARTS[0].from)
  const curveTo = spans[spans.length - 1].to
  const parts = tonight?.parts ?? brief?.parts ?? []
  const partCols = spans.filter(p => p.to > curveFrom)
    .map(p => `minmax(64px, ${p.to - Math.max(p.from, curveFrom)}fr)`).join(' ')

  // ── What to wear ──
  const outfit = brief?.outfit
  const firstPieces = outfit ? outfitPieces(outfit.item, outfit.accessory) : []
  const laterPieces = outfit?.later ? outfitPieces(outfit.later.item, outfit.accessory) : []

  // ── Watch for ──
  // Serious hazards lead, then what's out of the ordinary, then the rest.
  const serious = hazards.filter(h => h.level === 'severe' || h.level === 'warning')
  const rest = hazards.filter(h => !serious.includes(h))
  const all = [
    ...serious.map(h => ({ kind: 'hazard', h })),
    ...heads.map(x => ({ kind: 'heads', x })),
    ...rest.map(h => ({ kind: 'hazard', h })),
  ]
  // Not what the headline says already, nor the day's swing, which the curve draws.
  const fresh = brief ? unsaidWatch({ headline: brief.headline, hazards, heads: heads.filter(x => x.id !== 'swing-range') }) : []
  const watch = (fresh.length ? fresh : all.slice(0, 1)).slice(0, WATCH_MAX)
  const ordinary = normals && usual && brief ? `Nothing unusual for ${partOfMonth(brief.dateStr)}.` : null

  const score = ratings?.overall
  const scoreInk = (s) => (mono ? MONO_INK : scoreColor(s))

  const head = (
    <div className="glance-head brief-head">
      <div className="section-label">{weekday || 'Briefing'}</div>
      {score != null && (
        <span className="brief-score" style={{ '--score-c': scoreInk(score) }} aria-label={`Conditions ${score} out of 10, ${scoreLabel(score).toLowerCase()}`}>
          <span className="brief-score-num" aria-hidden="true">{score}</span>
          <span aria-hidden="true">{scoreLabel(score)}</span>
        </span>
      )}
      <div className={`glance-switch${isTomorrow ? ' glance-switch--tomorrow' : ''}`} role="group" aria-label="Day to show">
        <span className="glance-switch-pill" aria-hidden="true" />
        <button type="button" className="glance-switch-btn" onClick={() => pick('today')} aria-pressed={!isTomorrow}>
          {sunDown ? 'Tonight' : 'Today'}
        </button>
        <button type="button" className="glance-switch-btn" onClick={() => pick('tomorrow')} disabled={!tomorrowWin} aria-pressed={isTomorrow}>
          Tomorrow
        </button>
      </div>
    </div>
  )

  const [lead, after] = brief ? splitHeadline(brief.headline) : ['', '']

  return (
    <div className={`card brief-card glance-card glance-card--shown${mono ? ' glance-card--mono brief-card--mono' : ''}${className ? ` ${className}` : ''}`}>
      {!headSlot && head}
      {headSlot && createPortal(head, headSlot)}

      {brief && (
        <div key={day} className={`brief-pane${slide ? ` glance-pane--${slide}` : ''}`}>
          <p className="brief-headline glance-anim" style={{ '--i': 0 }}>
            {lead}{after && <> <span className="brief-headline-rest">{after}</span></>}
          </p>

          <div className="brief-qs">
            <section className="brief-q brief-q--feel glance-anim" style={{ '--i': 1 }} aria-label="How it feels">
              <h3 className="brief-q-title">How it feels</h3>
              <div className="brief-feel-top">
                {hi != null && (
                  <div className="brief-temps">
                    <span className="brief-temp-hi" style={{ color: ink(hi) }}>{fmtTemp(hi)}</span>
                    {lo != null && <span className="brief-temp-lo" style={{ color: ink(lo) }}>{fmtTemp(lo)}</span>}
                  </div>
                )}
                {feelLine && <p className="brief-q-sub">{feelLine}</p>}
              </div>
              <DayCurve hourly={hourly} dateStr={brief.dateStr} from={curveFrom} to={curveTo} ink={ink} parts={spans} />
              {parts.length > 0 && (
                <div className="brief-parts" style={{ gridTemplateColumns: partCols }}>
                  {parts.map(p => {
                    const Icon = partIcon(p.icon, p.isDay)
                    return (
                      <div key={p.id} className="brief-part" aria-label={`${p.label}: ${p.word}, ${p.temp != null ? fmtTemp(p.temp) : 'no temperature'}`}>
                        <span className="brief-part-label" aria-hidden="true">{p.label}</span>
                        <span className="brief-part-main" aria-hidden="true">
                          <Icon size={18} className="brief-part-icon" />
                          {p.temp != null && <span className="brief-part-temp" style={{ color: ink(p.temp) }}>{fmtTemp(p.temp)}</span>}
                        </span>
                        <span className="brief-part-word" aria-hidden="true">{p.word}</span>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>

            <div className="brief-side">
            {outfit && (
              <section className="brief-q brief-q--wear glance-anim" style={{ '--i': 2 }} aria-label="What to wear">
                <h3 className="brief-q-title">What to wear</h3>
                <div className="brief-wear">
                  <div className="brief-wear-words">
                    <div className="brief-wear-text">{outfit.text}</div>
                    {outfit.then && <div className="brief-q-sub">{outfit.then}</div>}
                  </div>
                  <div className="brief-wear-steps">
                    <div className="brief-wear-now" style={{ '--wear-c': mono ? MONO_INK : ink(outfit.feels) }}>
                      {laterPieces.length > 0 && <span className="brief-wear-when">{outfit.when}</span>}
                      <Pieces ids={firstPieces} size="md" />
                    </div>
                    {laterPieces.length > 0 && (
                      <div className="brief-wear-later" style={{ '--wear-c': mono ? MONO_INK : ink(brief.parts.find(p => p.id === outfit.later.when)?.temp) }}>
                        <span className="brief-wear-when">By {outfit.later.when}</span>
                        <Pieces ids={laterPieces} size="md" />
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            {(watch.length > 0 || ordinary) && (
            <section className="brief-q brief-q--watch glance-anim" style={{ '--i': 3 }} aria-label="Watch for">
              <h3 className="brief-q-title">Watch for</h3>
              {watch.length > 0 && (
                <ul className="brief-watch">
                  {watch.map(w => {
                    if (w.kind === 'heads') {
                      const Icon = HEADS_ICONS[w.x.tone] ?? ThermometerSun
                      return (
                        <li key={w.x.id} className="brief-watch-item" style={{ '--watch-c': mono ? MONO_INK : HEADS_COLOR[w.x.tone] }}>
                          <span className="brief-watch-icon" aria-hidden="true"><Icon size={18} /></span>
                          <span className="brief-watch-body">
                            <span className="brief-watch-label">{w.x.title}</span>
                            <span className="brief-watch-detail">{w.x.detail}</span>
                          </span>
                        </li>
                      )
                    }
                    const Icon = hazardIcon(w.h, night)
                    return (
                      <li key={w.h.id} className="brief-watch-item" style={{ '--watch-c': mono ? MONO_INK : LEVEL_COLOR[w.h.level] }}>
                        <span className="brief-watch-icon" aria-hidden="true"><Icon size={18} /></span>
                        <span className="brief-watch-body">
                          <span className="brief-watch-label">{w.h.label} <span className="brief-watch-when">{w.h.when}</span></span>
                          <span className="brief-watch-detail">{w.h.detail}</span>
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}
              {ordinary && <p className="brief-q-fact">{ordinary}</p>}
            </section>
            )}

            {ratings && (
              <section className="brief-q brief-q--goodfor glance-anim" style={{ '--i': 4 }} aria-label="Good for">
                <h3 className="brief-q-title">Good for</h3>
                <div className="brief-goodfor">
                  {ACTIVITIES.map(({ id, label, Icon }) => {
                    const r = ratings[id]
                    return (
                      <div key={id} className="brief-act" aria-label={`${label}: ${r.score} out of 10, ${r.reason}`}>
                        <Icon size={17} className="brief-act-icon" aria-hidden="true" />
                        <span aria-hidden="true">{label}</span>
                        <span className="brief-act-reason" aria-hidden="true">{r.reason}</span>
                        <b className="brief-act-score" style={{ color: scoreInk(r.score) }} aria-hidden="true">{r.score}</b>
                      </div>
                    )
                  })}
                </div>
              </section>
            )}
            </div>
          </div>

        </div>
      )}
    </div>
  )
})
