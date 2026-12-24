import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  CloudLightning, CloudHail, CloudSnow, CloudRain, CloudDrizzle, CloudFog,
  Wind, Sun, Moon, CloudSun, CloudMoon, Cloud, Shirt, Snowflake, ThermometerSun, ThermometerSnowflake,
  TreePine, Car, Footprints, ArrowRight, ArrowLeft, History,
} from 'lucide-react'
import { PieceIcon, Pieces } from './ClothingPieces'
import { DetailCover } from './DetailCover'
import { ChipDetails } from './startupParts'
import { LEVEL_COLOR, MONO_INK, hazardIcon, hazardFmt } from './glanceShared'
import { DayCurve } from './DayCurve'
import { hourlyAsNow, toTemp, tempInk } from '../utils/weatherCodes'
import { todayWindow, tomorrowWindow, dayHazards, rateActivities, scoreColor, scoreLabel } from '../utils/todayOutlook'
import { PARTS, addDays, afterSunset, buildBriefing, placeNow, unsaidWatch, outfitChipText, outfitPieces, PIECE_LABELS } from '../utils/briefing'
import { dayHeadsUp } from '../utils/headsUp'
import { useClimate } from '../utils/climate'
import { opensAverages } from '../utils/chipDetail'
import { useCoverHistory } from '../utils/detailCover'

const HEADS_ICONS = { hot: ThermometerSun, cold: ThermometerSnowflake, wet: CloudRain, snow: Snowflake, wind: Wind }
const HEADS_COLOR = {
  hot: 'var(--cond-orange)', cold: 'var(--cond-info)', wet: 'var(--cond-blue)', snow: 'var(--cond-info)',
  wind: 'color-mix(in srgb, var(--text-primary) 72%, transparent)',
}

// A hazard's icon sits in a spot colored by how bad it is, on the Details tiles' own scale (22-redesign.css).
// One that's no trouble, or only out of the ordinary, stays plain with a warm or cool icon.
const LEVEL_LOOK = { severe: 'severe solid', warning: 'moderate solid', caution: 'mild', info: 'cool' }
const HEADS_LOOK = { hot: 'warm', cold: 'cool', wet: 'cool', snow: 'cool' }
const chipClass = (look) => (look ?? '').split(' ').filter(Boolean).map(l => ` brief-chip--${l}`).join('')

const ACTIVITIES = [
  { id: 'driving',  label: 'Driving',  Icon: Car },
  { id: 'exercise', label: 'Exercise', Icon: Footprints },
  { id: 'outside',  label: 'Outdoors', Icon: TreePine },
]

const CHIP_OUT_MS = 400

/** About as many letters as the clothing chip holds on one line on a small phone. */
const WEAR_CHIP_MAX = 34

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
 * What the day is good for goes under the last. It opens on today; only the
 * reader turns it to tomorrow.
 * In the desktop dialog (`headSlot`) the day, score and switch go up in its header.
 */
export const BriefingCard = memo(function BriefingCard({ hourly: forecast, liveCode = null, daily, current, yesterday, timezone, unit, units, airQuality, colorCode = true, className = '', headSlot = null, place = null, lean = false, startSaid = false }) {
  // `lean` (the phone styles): just the headline and chips. The hero above has today's high
  // and low, the hourly list the parts of the day, and each day's page in the 7-day list
  // the activity scores, so the full card's sections would only repeat them.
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
  // The phone card eases from one day's height to the other's when the day switches.
  const stackRef = useRef(null)
  const fromH = useRef(0)

  // The page a tapped chip opens, holding what the chip stood for at the time.
  const [chipPage, setChipPage] = useState(null)
  const [chipClosing, setChipClosing] = useState(false)
  const chipTimer = useRef(null)
  const closeChip = useCoverHistory(chipPage !== null && !chipClosing, () => {
    setChipClosing(true)
    clearTimeout(chipTimer.current)
    chipTimer.current = setTimeout(() => { setChipPage(null); setChipClosing(false) }, CHIP_OUT_MS)
  })
  const openChip = (snap) => {
    clearTimeout(chipTimer.current)
    setChipClosing(false)
    setChipPage(snap)
  }
  useEffect(() => () => clearTimeout(chipTimer.current), [])
  useEffect(() => {
    if (!chipPage) return
    const onKey = (e) => { if (e.key === 'Escape') closeChip() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [chipPage]) // eslint-disable-line react-hooks/exhaustive-deps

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
  // A day's heads-ups and its words. The words leave out what a heads-up already says.
  const readDay = (d, dHazards) => {
    const tmr = d === 'tomorrow'
    const dateStr = tmr ? addDays(todayStr, 1) : todayStr
    const at = Math.max(0, daily?.time?.indexOf(dateStr) ?? 0)
    const dNormals = climate.days?.[dateStr.slice(5)] ?? null
    const all = dayHeadsUp({ daily, dayIdx: at, yesterday, normals: dNormals, fmt: headsFmt })
    // Once the sun is down, today's high is behind us: nothing left to say about its warmth.
    const dHeads = sunDown && !tmr ? all.filter(x => x.tone !== 'hot') : all
    const words = buildBriefing({
      hourly, daily, yesterday, current, todayStr, nowHour: Number(hourStr), day: d, hazards: dHazards, heads: dHeads, fmt: fmtTemp, liveCode, startSaid,
    })
    return { brief: words, heads: words ? dHeads : [], normals: words ? dNormals : null, dayIdx: words ? at : 0 }
  }
  const { brief, heads, normals, dayIdx } = readDay(day, hazards)

  const pick = (id) => {
    if (id === day) return
    fromH.current = stackRef.current?.offsetHeight ?? 0
    setSlide(id === 'tomorrow' ? 'next' : 'prev')
    setPicked({ day: id, today: todayStr })
  }

  useLayoutEffect(() => {
    const el = stackRef.current
    const from = fromH.current
    fromH.current = 0
    if (!el || !from || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const to = el.offsetHeight
    if (Math.abs(to - from) < 1) return
    el.style.overflow = 'hidden'
    el.style.height = `${from}px`
    void el.offsetHeight
    el.style.transition = 'height 0.32s cubic-bezier(0.2, 0, 0, 1)'
    el.style.height = `${to}px`
    const done = () => {
      el.style.height = ''
      el.style.transition = ''
      el.style.overflow = ''
    }
    const t = setTimeout(done, 360)
    return () => { clearTimeout(t); done() }
  }, [day])

  const ink = (f) => (mono || f == null ? undefined : tempInk(f))
  const weekday = brief
    ? new Date(`${brief.dateStr}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' })
    : ''
  const night = !isTomorrow && Number(hourStr) >= 18

  // ── How it feels ──
  const hi = daily?.temperature_2m_max?.[dayIdx]
  const lo = daily?.temperature_2m_min?.[dayIdx]
  const refHi = isTomorrow ? daily?.temperature_2m_max?.[0] : yesterday?.max
  const than = isTomorrow ? 'today' : 'yesterday'
  let vs = null
  if (hi != null && refHi != null) {
    const d = toTemp(hi, unit) - toTemp(refHi, unit)
    vs = d === 0 ? `same high as ${than}` : `high ${Math.abs(d)}° ${d > 0 ? 'warmer' : 'colder'} than ${than}`
  }
  const nowT = !isTomorrow ? current?.temperature_2m : null
  const feelLine = [nowT != null ? `Now ${fmtTemp(nowT)}` : null, vs].filter(Boolean).join(' · ')

  // The curve runs over the hours of the parts named under it, each part as wide as its hours.
  const curveFrom = isTomorrow ? PARTS[0].from : Math.max(Number(hourStr), PARTS[0].from)
  const curveTo = PARTS[PARTS.length - 1].to
  const partCols = PARTS.filter(p => p.to > curveFrom)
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
  const ordinary = normals && heads.length === 0 && brief ? `Nothing unusual for ${partOfMonth(brief.dateStr)}.` : null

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

  // The phone styles: the day in one sentence, then chips for what to watch and wear.
  if (lean) {
    const listed = (ids) => ids.map(id => PIECE_LABELS[id]).join(', ')
    const lowerFirst = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : '')
    const todayLabel = sunDown ? 'Tonight' : 'Today'

    // One day's sentence and chips.
    const leanDay = (d) => {
      const tmr = d === 'tomorrow'
      const shown = d === day
      const dWin = tmr ? tomorrowWin : todayWindow(hourly, todayStr, hourStr)
      if (!dWin) return null
      const dHazards = shown ? hazards : dayHazards(hourly, dWin, { aqHourly: airQuality?.hourly, fmt: fmtUnits })
      const { brief: dBrief, heads: dHeads } = shown ? { brief, heads } : readDay(d, dHazards)
      if (!dBrief) return null
      const dNight = !tmr && Number(hourStr) >= 18
      const chips = []
      const snap = {
        live: !tmr, dateStr: dBrief.dateStr, win: dWin, fromHour: Number(hourStr), nowIso,
        hourly, daily, aqHourly: airQuality?.hourly, place, timezone,
      }
      for (const w of unsaidWatch({ headline: dBrief.headline, hazards: dHazards, heads: dHeads }).slice(0, 2)) {
        if (w.kind === 'heads') {
          chips.push({ id: w.x.id, Icon: HEADS_ICONS[w.x.tone] ?? ThermometerSun, look: HEADS_LOOK[w.x.tone], text: w.x.title,
            page: opensAverages(w.x.id)
              ? { ...snap, kind: 'averages', title: 'Averages', Icon: History }
              : { ...snap, kind: 'heads', item: w.x, title: w.x.title, Icon: HEADS_ICONS[w.x.tone] ?? ThermometerSun, color: HEADS_COLOR[w.x.tone] },
          })
        } else {
          chips.push({ id: w.h.id, Icon: hazardIcon(w.h, dNight), look: LEVEL_LOOK[w.h.level], text: `${w.h.label} ${lowerFirst(w.h.when)}`,
            page: { ...snap, kind: 'hazard', item: w.h, title: w.h.label, Icon: hazardIcon(w.h, dNight), color: LEVEL_COLOR[w.h.level] },
          })
        }
      }
      const dOutfit = dBrief.outfit
      const first = dOutfit ? outfitPieces(dOutfit.item, dOutfit.accessory) : []
      // One chip for clothes: what to put on first. Its page has what to change into later.
      if (first.length) {
        // Tomorrow's chip needs no time: the sentence above already names the day.
        const when = tmr ? '' : dOutfit.when === 'Now' ? ' now' : ` ${lowerFirst(dOutfit.when)}`
        const wear = outfitChipText(dOutfit.item, dOutfit.accessory)
        // The time goes when it would push the chip onto a second line; the chip's page has it.
        chips.push({ id: 'wear', pieces: first, label: `${listed(first)}${when}`, text: wear.length + when.length <= WEAR_CHIP_MAX ? wear + when : wear,
          page: { ...snap, kind: 'wear', title: 'Clothing', Icon: Shirt } })
      }
      const dWeekday = new Date(`${dBrief.dateStr}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' })
      const otherDay = tmr
        ? { id: 'today', label: todayLabel, back: true }
        : tomorrowWin ? { id: 'tomorrow', label: 'Tomorrow' } : null
      return { d, tmr, brief: dBrief, chips, otherDay, weekday: dWeekday }
    }

    const shownDay = leanDay(day)
    const panes = shownDay ? [shownDay] : []

    return (
      <div className={`card brief-card brief-card--lean${mono ? ' brief-card--mono' : ''}${className ? ` ${className}` : ''}`}>
        {shownDay && (
          <div className="brief-stack" ref={stackRef}>
            {panes.map((p) => {
              const active = p.d === day
              return (
                <div
                  key={active ? `on-${p.d}` : `off-${p.d}`}
                  className={`brief-pane${active ? (slide ? ` glance-pane--${slide}` : '') : ' brief-pane--sizer'}`}
                  aria-hidden={active ? undefined : 'true'}
                  inert={active ? undefined : true}
                >
                  <p className={`brief-lean-text${active ? ' glance-anim' : ''}`} style={{ '--i': 0 }}>
                    {p.tmr && <span className="brief-lean-day">{p.weekday}: </span>}
                    {p.brief.headline}
                  </p>
                  <ul className={`brief-chips${active ? ' glance-anim' : ''}`} style={{ '--i': 1 }}>
                    {p.chips.map(({ id, Icon, pieces, look, text, label, page }) => (
                      <li key={id}>
                        <button
                          type="button"
                          className={`brief-chip brief-chip--open${mono ? '' : chipClass(look)}`}
                          aria-haspopup="dialog"
                          aria-label={label}
                          onClick={() => openChip(page)}
                        >
                          {/* Smaller inside a colored spot, which makes up the rest. */}
                          {Icon && <Icon size={/mild|solid/.test(look) && !mono ? 14 : 16} aria-hidden="true" />}
                          {pieces && (
                            <span className="brief-chip-pieces">
                              {pieces.map(piece => <PieceIcon key={piece} id={piece} size={16} />)}
                            </span>
                          )}
                          {text}
                        </button>
                      </li>
                    ))}
                    {p.otherDay && (
                      <li className="brief-chips-day">
                        <button type="button" className="brief-chip brief-chip--day" onClick={() => pick(p.otherDay.id)}>
                          {p.otherDay.back && <ArrowLeft size={14} aria-hidden="true" />}
                          {p.otherDay.label}
                          {!p.otherDay.back && <ArrowRight size={14} aria-hidden="true" />}
                        </button>
                      </li>
                    )}
                  </ul>
                </div>
              )
            })}
          </div>
        )}
        {chipPage && (
          <DetailCover
            variant="details"
            closing={chipClosing}
            title={chipPage.title}
            icon={<chipPage.Icon size={28} />}
            onClose={closeChip}
            bodyClass={`detail-cover-body--${chipPage.kind}`}
          >
            <ChipDetails snap={chipPage} unit={unit} units={units} mono={mono} />
          </DetailCover>
        )}
      </div>
    )
  }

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
              <DayCurve hourly={hourly} dateStr={brief.dateStr} from={curveFrom} to={curveTo} ink={ink} />
              {brief.parts.length > 0 && (
                <div className="brief-parts" style={{ gridTemplateColumns: partCols }}>
                  {brief.parts.map(p => {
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

            {outfit && (
              <section className="brief-q brief-q--wear glance-anim" style={{ '--i': 2 }} aria-label="What to wear">
                <h3 className="brief-q-title">What to wear</h3>
                <div>
                  <div className="brief-wear-text">{outfit.text}</div>
                  {outfit.then && <div className="brief-q-sub">{outfit.then}</div>}
                </div>
                <div className="brief-wear-steps">
                  <div className="brief-wear-now" style={{ '--wear-c': mono ? MONO_INK : ink(outfit.feels) }}>
                    <span className="brief-wear-when">{outfit.when}</span>
                    <Pieces ids={firstPieces} size="md" />
                </div>
                {laterPieces.length > 0 && (
                  <div className="brief-wear-later" style={{ '--wear-c': mono ? MONO_INK : ink(brief.parts.find(p => p.id === outfit.later.when)?.temp) }}>
                    <span className="brief-wear-when">By {outfit.later.when}</span>
                    <Pieces ids={laterPieces} size="md" />
                  </div>
                )}
                </div>
              </section>
            )}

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
              {ratings && (
                <div className="brief-goodfor">
                  <h3 className="brief-q-title">Good for</h3>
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
              )}
            </section>
          </div>

        </div>
      )}
    </div>
  )
})
