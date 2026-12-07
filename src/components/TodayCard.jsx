import { memo, useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, TreePine, Car, Footprints } from 'lucide-react'
import { toTemp, tempInk } from '../utils/weatherCodes'
import { LEVEL_COLOR, MONO_INK, hazardIcon, hazardFmt } from './glanceShared'
import {
  todayWindow, tomorrowWindow, compareWithYesterday,
  compareTomorrowWithToday, rateActivities, dayHazards, scoreLabel, scoreColor, direction,
} from '../utils/todayOutlook'

const ACTIVITIES = [
  { id: 'outside',  label: 'Outdoors', Icon: TreePine },
  { id: 'driving',  label: 'Driving',  Icon: Car },
  { id: 'exercise', label: 'Exercise', Icon: Footprints },
]

const lowerFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1)

const reducedMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function CountUp({ value, suffix = '', play, delay = 0, duration = 650 }) {
  const ref = useRef(null)
  const shownValue = useRef(null)
  useEffect(() => {
    const node = ref.current?.firstChild
    if (!node) return
    const final = `${value}${suffix}`
    if (!play || reducedMotion()) { node.nodeValue = final; return }
    const from = shownValue.current ?? 0
    const wait = shownValue.current == null ? delay : 0
    shownValue.current = value
    if (from === value) { node.nodeValue = final; return }
    let raf, t0 = null
    node.nodeValue = `${from}${suffix}`
    const tick = (t) => {
      if (t0 == null) t0 = t + wait
      const p = Math.max(0, Math.min(1, (t - t0) / duration))
      node.nodeValue = p >= 1 ? final : `${Math.round(from + (value - from) * (1 - (1 - p) ** 3))}${suffix}`
      if (p < 1) raf = requestAnimationFrame(tick)
      else node.nodeValue = final
    }
    raf = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(raf); node.nodeValue = final }
  }, [value, suffix, play, delay, duration])
  return <span ref={ref}>{`${value}${suffix}`}</span>
}

function GlanceThermometer({ f, refF, lo, hi, mono }) {
  const at = (t) => 22 + 72 * Math.min(1, Math.max(0, (t - lo) / Math.max(1, hi - lo)))
  const level = at(f)
  const ref = refF != null ? at(refF) : null
  const colder = ref != null && ref > level + 0.5
  return (
    <span className="glance-thermo" style={{ '--thermo-c': mono ? MONO_INK : tempInk(f) }} aria-hidden="true">
      <span className="glance-thermo-tube">
        {colder && <span className="glance-thermo-gap" style={{ bottom: `${level}%`, height: `${ref - level}%` }} />}
        <span className="glance-thermo-fill" style={{ height: `${level}%` }} />
        <span className="glance-thermo-ticks" />
        {ref != null && <span className="glance-thermo-ref" style={{ bottom: `${ref}%` }} />}
      </span>
      <span className="glance-thermo-bulb" />
    </span>
  )
}

/**
 * What At a Glance used to show (the temperature against the day before, a conditions
 * score, activity ratings and the full list of what to expect), now the Briefing card's
 * "More" section. The card picks the day and passes the switch's slide direction.
 */
export const GlanceDetails = memo(function GlanceDetails({ hourly, daily, current, yesterday, timezone, unit, units, airQuality, colorCode = true, day: wanted = 'today', slide = null }) {
  const mono = !colorCode
  const scoreInk = (score) => (mono ? MONO_INK : scoreColor(score))

  const cardRef = useRef(null)
  const [shown, setShown] = useState(() => typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    const el = cardRef.current
    if (!el || shown) return
    const io = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) { setShown(true); io.disconnect() }
    }, { threshold: 0.15 })
    io.observe(el)
    return () => io.disconnect()
  }, [shown])

  const now = new Date()
  const todayStr = now.toLocaleDateString('en-CA', { timeZone: timezone })
  // en-CA gives "24" for midnight on some engines; the hourly times use "00".
  const hourStr = now.toLocaleString('en-CA', { hour: '2-digit', hour12: false, timeZone: timezone }).replace(/^24$/, '00')
  const fmtTemp = (f) => `${toTemp(f, unit)}°`

  const delta = (diffF) => Math.round(Math.abs(unit === 'C' ? diffF * 5 / 9 : diffF))

  const changeNote = (r) => {
    const dir = direction(r.diffF)
    const d = delta(r.diffF)
    if (dir === 'same' || d === 0) return { cls: 'same', text: `Same as ${r.ref}` }
    return { cls: dir, arrow: `${dir === 'colder' ? '↓' : '↑'}${d}°`, text: `from ${fmtTemp(r.thenF)}` }
  }

  const tempStats = (tomorrow) => {
    const cmp = tomorrow
      ? compareTomorrowWithToday(daily)
      : compareWithYesterday({ hourly, daily, yesterday, current, todayStr, hourStr })
    if (!cmp) {
      const i = tomorrow ? 1 : 0
      const hi = daily?.temperature_2m_max?.[i], lo = daily?.temperature_2m_min?.[i]
      if (hi == null) return null
      return {
        label: 'Temperature', cls: 'plain', bigNum: toTemp(hi, unit), ink: tempInk(hi),
        sub: `high ${tomorrow ? 'tomorrow' : 'today'}`,
        rows: lo != null ? [{ label: 'Low', f: lo }] : [],
        thermo: { f: hi, refF: null, ...thermoScale([hi, lo]) },
      }
    }
    const d = delta(cmp.diffF)
    const same = cmp.direction === 'same' || d === 0
    const than = tomorrow ? 'today' : cmp.basis === 'now' ? 'this time yesterday' : 'yesterday'
    let rows
    if (tomorrow) {
      rows = [
        { label: 'High', f: cmp.high.tomorrow, diffF: cmp.high.diffF, thenF: cmp.high.today, ref: 'today' },
        cmp.low && { label: 'Low', f: cmp.low.tomorrow, diffF: cmp.low.diffF, thenF: cmp.low.today, ref: 'today' },
      ]
    } else {
      const lo = daily?.temperature_2m_min?.[0], loY = yesterday?.min
      rows = [
        cmp.now && { label: 'Now', f: cmp.now.today, diffF: cmp.now.diffF, thenF: cmp.now.yesterday, ref: 'yesterday' },
        cmp.high && { label: 'High', f: cmp.high.today, diffF: cmp.high.diffF, thenF: cmp.high.yesterday, ref: 'yesterday' },
        lo != null && loY != null && { label: 'Low', f: lo, diffF: lo - loY, thenF: loY, ref: 'yesterday' },
      ]
    }
    const leadF = tomorrow ? cmp.high.tomorrow : (cmp.now ?? cmp.high).today
    const refF = tomorrow ? cmp.high.today : (cmp.now ?? cmp.high).yesterday
    const kept = rows.filter(Boolean)
    return {
      label: tomorrow ? 'vs today' : 'vs yesterday',
      cls: same ? 'same' : cmp.direction,
      Icon: same ? null : cmp.direction === 'colder' ? ArrowDown : ArrowUp,
      big: same ? 'Same' : null,
      bigNum: same ? null : d,
      sub: same ? `as ${than}` : `${cmp.direction} than ${than}`,
      ink: leadF != null ? tempInk(leadF) : undefined,
      rows: kept,
      thermo: leadF != null
        ? { f: leadF, refF, ...thermoScale([leadF, refF, ...kept.flatMap(r => [r.f, r.thenF])]) }
        : null,
    }
  }

  const thermoScale = (temps) => {
    const ts = temps.filter(t => t != null)
    return { lo: Math.min(...ts) - 4, hi: Math.max(...ts) + 4 }
  }

  // A row's change for its aria label, in words.
  const changeWords = (r) => {
    const n = changeNote(r)
    if (n.cls === 'same') return `same as ${r.ref}`
    return `${delta(r.diffF)}° ${n.cls} than ${r.ref}, ${n.text}`
  }

  const tomorrowWin = tomorrowWindow(hourly, todayStr)
  const day = wanted === 'tomorrow' && tomorrowWin ? 'tomorrow' : 'today'
  const isTomorrow = day === 'tomorrow'
  const win = isTomorrow ? tomorrowWin : todayWindow(hourly, todayStr, hourStr)
  const evening = Number(hourStr) >= 18

  const ratings = rateActivities(hourly, win, airQuality?.hourly)
  const hazards = dayHazards(hourly, win, { aqHourly: airQuality?.hourly, fmt: hazardFmt(unit, units) })
  const temp = tempStats(isTomorrow)
  // Tonight's window runs through the small hours, so its sky reads as night.
  const nightSky = !isTomorrow && evening

  let order = 0
  const tempAt = temp ? order++ : -1
  const condAt = ratings ? order++ : -1
  const actsAt = ratings ? order++ : -1
  const alertsAt = order
  const countDelay = (i) => (slide ? 80 + i * 45 : 160 + i * 70)

  const ring = (score, at, cls) => (
    <span className={`glance-ring ${cls}`} style={{ '--score-c': scoreInk(score) }} aria-hidden="true">
      <svg viewBox="0 0 44 44">
        <circle className="glance-ring-track" cx="22" cy="22" r="19" pathLength="100" />
        <circle className="glance-ring-fill" cx="22" cy="22" r="19" pathLength="100" style={{ strokeDasharray: `${score * 10} 100` }} />
      </svg>
      <CountUp value={score} play={shown} delay={countDelay(at)} />
    </span>
  )

  return (
    <div ref={cardRef} className={`glance-card glance-details${shown ? ' glance-card--shown' : ''}${mono ? ' glance-card--mono' : ''}`}>
      <div key={day} className={`glance-pane${slide ? ` glance-pane--${slide}` : ''}`}>
        {(temp || ratings) && (
          <div className="glance-hero">
            {temp && (
              <div className="glance-temp glance-anim" style={{ '--i': tempAt }}>
                {temp.thermo && <GlanceThermometer {...temp.thermo} mono={mono} />}
                <div className="glance-temp-text">
                  <div className={`glance-big glance-big--${temp.cls}`}>
                    {temp.Icon && <temp.Icon size={24} strokeWidth={2.75} className="glance-big-icon" aria-hidden="true" />}
                    {temp.bigNum != null
                      ? <CountUp value={temp.bigNum} suffix="°" play={shown} delay={countDelay(tempAt)} />
                      : <span>{temp.big}</span>}
                  </div>
                  <div className="glance-sub">{temp.sub}</div>
                  {temp.rows.length > 0 && (
                    <div className="glance-trows">
                      {temp.rows.map(r => {
                        const n = r.diffF != null ? changeNote(r) : null
                        return (
                          <div
                            key={r.label}
                            className="glance-trow"
                            aria-label={`${r.label} ${fmtTemp(r.f)}${n ? `, ${changeWords(r)}` : ''}`}
                          >
                            <span className="glance-trow-name" aria-hidden="true">{r.label}</span>
                            <span className="glance-trow-value" aria-hidden="true">{fmtTemp(r.f)}</span>
                            {n && (
                              <span className={`glance-trow-change glance-trow-change--${n.cls}`} aria-hidden="true">
                                {n.arrow ?? '='}
                              </span>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {ratings && (
              <div
                className="glance-score glance-anim"
                style={{ '--i': condAt }}
                role="meter" aria-valuemin={1} aria-valuemax={10} aria-valuenow={ratings.overall}
                aria-label={`Conditions: ${ratings.overall} out of 10, ${scoreLabel(ratings.overall).toLowerCase()}, ${win.label.toLowerCase()}`}
              >
                {ring(ratings.overall, condAt, 'glance-ring--big')}
                <span className="glance-score-word" aria-hidden="true">{scoreLabel(ratings.overall)}</span>
                <span className="glance-score-when" aria-hidden="true">{win.label}</span>
              </div>
            )}
          </div>
        )}

        {ratings && (
          <div className="glance-acts glance-anim" style={{ '--i': actsAt }}>
            {ACTIVITIES.map(({ id, label, Icon }) => {
              const r = ratings[id]
              return (
                <div
                  key={id}
                  className="glance-act"
                  role="meter" aria-valuemin={1} aria-valuemax={10} aria-valuenow={r.score}
                  aria-label={`${label}: ${r.score} out of 10, ${r.reason}`}
                >
                  {ring(r.score, actsAt, 'glance-ring--small')}
                  <span className="glance-act-name" aria-hidden="true">
                    <Icon size={13} strokeWidth={2.25} aria-hidden="true" />
                    {label}
                  </span>
                  <span className="glance-act-reason" aria-hidden="true">{r.reason}</span>
                </div>
              )
            })}
          </div>
        )}

        {hazards.length > 0 && (
          <ul className="glance-alerts glance-anim" style={{ '--i': alertsAt }} aria-label="What to expect">
            {hazards.map((h, n) => {
              const Icon = hazardIcon(h, nightSky)
              return (
                <li
                  key={h.id}
                  className={`glance-alert glance-alert--${h.level} glance-anim`}
                  style={{ '--glance-c': mono ? MONO_INK : LEVEL_COLOR[h.level], '--i': alertsAt + n }}
                >
                  <span className="glance-alert-icon"><Icon size={22} className="glance-alert-svg" aria-hidden="true" /></span>
                  <div className="glance-alert-body">
                    <div className="glance-alert-top">
                      <span className="glance-alert-label">{h.label}</span>
                      <span className="glance-alert-when">{h.when}</span>
                    </div>
                    <div className="glance-alert-detail">
                      {h.scattered ? `On and off, ${lowerFirst(h.detail)}` : h.detail}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
})
