import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Mountain, TriangleAlert } from 'lucide-react'
import { alertIcon } from '../alertIcon'
import { AlertModal } from '../WeatherAlerts'
import { IceBuildup } from '../storm/IceBuildup'
import { SceneryPicker } from '../storm/SceneryPicker'
import { StormCrawl } from '../storm/StormCrawl'
import { StormGlance } from '../storm/StormGlance'
import { StormGraph } from '../storm/StormGraph'
import { StormIntro } from '../storm/StormIntro'
import { stormIntroDue } from '../storm/stormIntroOnce'
import { RiskMeter } from '../storm/RiskMeter'
import { StormMark } from '../storm/StormMark'
import { StormNear } from '../storm/StormNear'
import { StormPower } from '../storm/StormPower'
import { StormRoads } from '../storm/StormRoads'
import { StormSky } from '../storm/StormSky'
import { StormSoFar } from '../storm/StormSoFar'
import { StormTowns } from '../storm/StormTowns'
import { useNearStorm } from '../../hooks/useNearStorm'
import { useSnowNorm } from '../../hooks/useSnowNorm'
import { useStormChange } from '../../hooks/useStormChange'
import { hailSize } from '../../utils/alertLine'
import { iceBuildup } from '../../utils/iceBuildup'
import { outageRisk } from '../../utils/outageRisk'
import { CLOSURE_WORDS, closureRisk, closureWhy, schoolDay } from '../../utils/schoolClosure'
import { useSchoolClosures } from '../../utils/schoolSetting'
import { stormReady } from '../../utils/stormReady'
import { activeAlerts, eventSign, sortAlerts } from '../../utils/stormCenter'
import { resolveStyle } from '../../utils/alertStyle'
import { alertEnd } from '../../utils/alertTime'
import { briefCountdown, briefHead, clock, dayWord, holdUnits, isWindKind, leadWords, stormBrief, whenWords } from '../../utils/stormBrief'
import { stormNow } from '../../utils/stormNow'
import { rateWords, stormScene } from '../../utils/stormScene'
import { rangeText, stormSentence } from '../../utils/stormSentence'
import { stormSpan } from '../../utils/stormSpan'
import { stormSteps } from '../../utils/stormSteps'
import { stormTravel, travelLead } from '../../utils/stormTravel'
import { alertAgency, hasNwsAlerts } from '../../utils/worldAlerts'
import { tornadoSeen, warningScene } from '../../utils/warningScene'
import { getWeatherInfo, liveWeatherCode, RAIN_CODES, SNOW_CODES, THUNDER_CODES } from '../../utils/weatherCodes'
import { formatPrecip, formatWind, snowText } from '../../utils/units'
import { useMediaQuery } from './useMediaQuery'
import { currentHourIndex, localNow, naiveMinutes } from './webData'
import './StormCenter.css'

// How far past the official top the model has to run before the page says so.
const OUTLIER = 1.3
const REDUCED = '(prefers-reduced-motion: reduce)'
// Behind the phone's system bars while the page is up, so their icons turn white.
const BAR_COLOR = '#101a26'

// Re-renders every `ms`.
function useClock(ms) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia(REDUCED).matches)
  useEffect(() => {
    const mq = window.matchMedia(REDUCED)
    const read = () => setReduced(mq.matches)
    mq.addEventListener('change', read)
    return () => mq.removeEventListener('change', read)
  }, [])
  return reduced
}

function alertTime(iso, timezone) {
  const d = new Date(iso ?? NaN)
  if (Number.isNaN(+d)) return null
  const tz = timezone ? { timeZone: timezone } : {}
  const day = (x) => x.toLocaleDateString('en-CA', tz)
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', ...tz }).replace(':00', '')
  return day(d) === day(new Date()) ? time : `${time} ${d.toLocaleDateString('en-US', { weekday: 'long', ...tz })}`
}

function alertWhen(p, timezone, now) {
  const startIso = p.onset ?? p.effective
  const end = alertTime(alertEnd(p), timezone)
  const start = +new Date(startIso ?? NaN) > now ? alertTime(startIso, timezone) : null
  if (start) return end ? `${start} to ${end}` : `Starts ${start}`
  return end ? `Until ${end}` : 'In effect now'
}

function Backdrop({ inline = false, ...sky }) {
  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.storm = ''
    return () => { delete root.dataset.storm }
  }, [])
  useEffect(() => {
    if (!inline) return
    const metas = [...document.querySelectorAll('meta[name="theme-color"]')]
    const had = metas.map((m) => m.content)
    const body = document.body.style.backgroundColor
    metas.forEach((m) => { m.content = BAR_COLOR })
    document.body.style.backgroundColor = BAR_COLOR
    return () => {
      metas.forEach((m, k) => { m.content = had[k] })
      document.body.style.backgroundColor = body
    }
  }, [inline])
  const backdrop = <div className="sc-backdrop" aria-hidden="true"><StormSky {...sky} /></div>
  return inline ? backdrop : createPortal(backdrop, document.body)
}

// One that brings its own heading has a `label` in place of a title.
function Card({ id, title, label, sub, children }) {
  return (
    <section className={`aw-glass sc-card sc-card--${id}`} aria-label={label} aria-labelledby={title && `sc-${id}`}>
      {title && <h3 id={`sc-${id}`}>{title}</h3>}
      {sub && <p className="sc-sub">{sub}</p>}
      {children}
    </section>
  )
}

// The storm's one figure and what it is (`say` is the two as a phrase), with a word on the
// model where it and the official forecast part ways.
function headlineAmount(b, units) {
  if (b.phase === 'act') return null
  if (isWindKind(b.kind)) {
    const wind = formatWind(b.official?.value ?? b.gustMax ?? 0, units)
    if (b.official) return { big: wind, sub: 'top gusts, official forecast', say: `Gusts to ${wind}` }
    return b.gustMax >= 25 ? { big: wind, sub: 'top gusts', say: `Gusts to ${wind}` } : null
  }
  const amount = (v) => (b.kind === 'snow' ? snowText(v, units) : formatPrecip(v, units))
  const least = b.kind === 'snow' ? 0.1 : 0.02
  const o = b.official?.value
  const hasModel = b.total >= least
  const high = o && b.kind !== 'ice' && b.total > (o.hi ?? Infinity) * OUTLIER
  const low = o && b.kind !== 'ice' && hasModel && b.total < (o.lo ?? 0) / OUTLIER
  const note = high || low ? `The hourly forecast behind this graph totals ${amount(b.total)}. Plan on the official figure.` : ''

  if (b.phase === 'now' && hasModel && b.kind !== 'ice') {
    const left = Math.max(0, b.total - b.fallen)
    const official = o ? `Official ${o.additional ? 'forecast from here' : 'total'}: ${rangeText(o, b.kind, units).toLowerCase()}.` : ''
    const text = [official, note].filter(Boolean).join(' ')
    return left < least
      ? { big: amount(b.total), sub: 'in all, nearly done', say: `${amount(b.total)} in all`, note: text }
      : { big: amount(left), sub: 'still to come', say: `${amount(left)} still to come`, note: text }
  }
  if (o) {
    const spots = o.local ? `, locally ${rangeText({ lo: null, hi: o.local }, b.kind, units).toLowerCase()}` : ''
    const big = rangeText(o, b.kind, units)
    const more = b.kind === 'ice' ? 'of ice' : o.additional ? 'more' : ''
    return { big, sub: `${more && `${more}, `}official forecast${spots}`, say: `${big} ${more && `${more} `}expected${spots}`, note }
  }
  if (!hasModel) return null
  const total = amount(b.total)
  return b.kind === 'ice'
    ? { big: total, sub: 'of rain that freezes on contact', say: `${total} of rain that freezes on contact`, note }
    : { big: total, sub: b.kind === 'snow' ? 'total snow' : 'total rain', say: `${total} expected`, note }
}

// What the storm turns to, if it does.
function story(b, units, nowIso) {
  const { to, at, amount } = b.turn ?? {}
  if (!(at > nowIso)) return ''
  return holdUnits(`Turns to ${to} around ${whenWords(at, nowIso)}, about ${to === 'snow' ? snowText(amount, units) : formatPrecip(amount, units)}.`)
}

// The mark's colour by what's out for the storm.
const MARK = { warning: '#e5333f', watch: '#ee7a1a', advisory: '#d99a06', none: '#3b82f6' }

const TIER = (event) => event.match(/(warning|watch|advisory|statement)$/i)?.[1].toLowerCase() ?? 'alert'

// The alerts as one round button beside the headline, so the scene stays in view. One alone
// opens in full; several open as a list, the most serious first.
function Alerts({ alerts, timezone, now, animate, onRead }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  if (!alerts.length) return null
  const [top, ...others] = alerts
  const color = (a) => ({ '--alert': resolveStyle(a.properties).color })
  const many = others.length > 0
  const warning = TIER(top.properties.event) === 'warning'
  return (
    <div className="sc-alerts">
      <button
        type="button"
        className={`sc-alert-dot${warning ? ' is-warning' : ''}${warning && animate ? ' is-pulsing' : ''}`}
        style={color(top)}
        onClick={() => (many ? setOpen(!open) : onRead(top.id))}
        aria-label={many ? `${top.properties.event} and ${others.length} more` : top.properties.event}
        aria-expanded={many ? open : undefined}
        aria-controls={many && open ? id : undefined}
      >
        <TriangleAlert size={25} aria-hidden="true" />
        {many && <i aria-hidden="true">{alerts.length}</i>}
      </button>
      {many && open && (
        <ul id={id} aria-label="Alerts in effect">
          {alerts.map((a) => {
            const Icon = alertIcon(a.properties.event)
            return (
              <li key={a.id}>
                <button type="button" style={color(a)} onClick={() => onRead(a.id)}>
                  <i className={TIER(a.properties.event) === 'warning' ? 'is-warning' : undefined} aria-hidden="true"><Icon size={17} /></i>
                  <span><b>{a.properties.event}</b><small>{alertWhen(a.properties, timezone, now)}</small></span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

const TORNADO_NOTE = {
  ground: 'A tornado is on the ground.',
  radar: 'Radar shows rotation. No tornado has been confirmed yet.',
}

function Hero({ mark, head: [what, when], stats, note, long }) {
  return (
    <section className="sc-hero" aria-label="The storm here">
      <div className="sc-lockup">
        {mark}
        <h2 className={long ? 'is-long' : undefined}><span>{what}</span>{when && <> <small>{when}</small></>}</h2>
      </div>
      {stats.some(Boolean) && (
        <ul className="sc-stats">
          {stats.filter(Boolean).map(({ big, sub }) => <li key={sub}><b>{big}</b><span>{sub}</span></li>)}
        </ul>
      )}
      {note && <p className="sc-hero-note">{note}</p>}
    </section>
  )
}

// The phone's: the same thing as one sentence, with what's worth adding on a line under it.
function PhoneHero({ say, when, more, change, scene, children }) {
  return (
    <section className="sc-hero" aria-label="The storm here">
      <div className="sc-lockup">
        <h2 className={say.length > 22 ? 'is-long' : undefined}>{say}</h2>
        {children}
      </div>
      {when && <p className="sc-hero-when">{when}</p>}
      {more && <p className="sc-hero-more">{more}</p>}
      {change && <p className="sc-hero-more"><b>{change.since}:</b> {holdUnits(change.what)}</p>}
      {scene && <p className="sc-hero-scene"><b>{scene.time}</b>{scene.sky && <span>{scene.sky}</span>}</p>}
    </section>
  )
}

const isBig = (daily, i) => (daily.snowfall_sum?.[i] ?? 0) >= 1 || (daily.precipitation_sum?.[i] ?? 0) >= 0.5 || THUNDER_CODES.has(daily.weather_code?.[i])

// With nothing on or near: only what to keep an eye on, if there is anything.
// It's only "All clear" when it's dry and no alert is out.
function calmHead({ daily, easing, units, liveCode, alert, timezone, now }) {
  const thunder = THUNDER_CODES.has(liveCode)
  const falling = SNOW_CODES.has(liveCode) ? 'snow' : RAIN_CODES.has(liveCode) ? 'rain' : null
  if (alert || falling) {
    return { head: [
      thunder ? 'Thunderstorm now' : 'No storm right now',
      alert ? `${alert.properties.event} ${alertWhen(alert.properties, timezone, now).replace(/^[A-Z]/, (c) => c.toLowerCase())}`
        : `some ${falling} around`,
    ] }
  }
  if (easing) return { head: ['All clear', 'quiet again for now'] }
  const days = Math.min(7, daily.time?.length ?? 0)
  const big = Array.from({ length: days }, (_, i) => i).find((i) => i > 0 && isBig(daily, i))
  if (big == null) return { head: ['All clear', 'no storms here this week'] }
  const snow = daily.snowfall_sum?.[big] ?? 0
  const rain = daily.precipitation_sum?.[big] ?? 0
  const what = snow >= 1 ? `${snowText(snow, units)} of snow` : rain >= 0.5 ? `${formatPrecip(rain, units)} of rain` : 'Thunderstorms'
  return { head: ['All clear', 'for now'], note: `Next to watch: ${what} on ${dayWord(daily.time[big])}.` }
}

// The graph ends the phone's first screen, so this says there's more under it, until the page moves.
function MoreBelow({ animate }) {
  const down = (e) => {
    const page = e.currentTarget.closest('.sc-sheet-scroll')
    page?.scrollBy({ top: page.clientHeight * 0.7, behavior: animate ? 'smooth' : 'auto' })
  }
  return (
    <button type="button" className={`sc-more${animate ? ' is-moving' : ''}`} onClick={down} aria-label="Scroll down for more">
      <span><ChevronDown size={18} aria-hidden="true" /></span>
    </button>
  )
}

function Steps({ steps, children }) {
  return (
    <Card id="steps" title="Do this now">
      <ol className="sc-steps">
        {steps.map(([step, why]) => <li key={step}><b>{step}</b><span>{why}</span></li>)}
      </ol>
      {children}
    </Card>
  )
}

function Ready({ ready, nowIso }) {
  return (
    <Card id="ready" title="Get ready" sub={holdUnits(`Before ${whenWords(ready.by, nowIso)}`)}>
      <ol className="sc-steps">
        {ready.steps.map(([step, why]) => <li key={step}><b>{step}</b><span>{why}</span></li>)}
      </ol>
    </Card>
  )
}

// Shown in testing mode, where there's no earlier forecast and no radar storm to go by.
const SAMPLE_CHANGE = { since: 'Since 8 AM', what: 'Starts 3 hours later' }
const SAMPLE_NEAR = { km: 19, bearing: 262, toward: 80, course: 'coming' }

function Towns({ brief: b, location, units, nowIso, sample, nws }) {
  const [hasArea, setHasArea] = useState(false)
  const windy = isWindKind(b.kind)
  const here = (windy ? b.gustMax : b.total) ?? 0
  const format = (v) => (windy ? formatWind(v, units)
    : b.kind === 'snow' ? (v < 0.05 ? '0' : snowText(v, units)) : v < 0.005 ? '0' : formatPrecip(v, units))
  return (
    <Card
      id="map"
      title={`${windy ? 'Wind' : b.kind === 'snow' ? 'Snow' : 'Rain'} near ${location.name}`}
      sub={holdUnits([
        `${windy ? 'Strongest gusts' : 'Total'} expected in each town by ${whenWords(b.hours.at(-1).time, nowIso)}.`,
        `Arrows show where the ${windy ? 'wind is blowing' : 'storm is heading'}.`,
        b.alert && hasArea && `Pink is the ${b.alert.properties.event} area.`,
      ].filter(Boolean).join(' '))}
    >
      <StormTowns location={location} brief={b} homeValue={format(here)} format={format} sample={sample ? here : null} onArea={setHasArea} nws={nws} />
    </Card>
  )
}

// The desktop's cards, one at a time in the strip along the foot of the scene, with its full
// width to use. `sections` are { id, label, card }, the first showing unless `open` names another.
function Dock({ sections, open, onOpen, children }) {
  const id = useId()
  const shown = sections.find((s) => s.id === open) ?? sections[0]
  return (
    <div className="sc-dock">
      <div className="sc-dock-bar">
        {sections.length > 1 && (
          <div className="aw-glass sc-tabs" role="group" aria-label="More on the storm">
            {sections.map((s) => (
              <button key={s.id} type="button" aria-pressed={s === shown} aria-controls={id} onClick={() => onOpen(s.id)}>{s.label}</button>
            ))}
          </div>
        )}
        {children}
      </div>
      <div key={shown.id} id={id} className="sc-dock-card">{shown.card}</div>
    </div>
  )
}

export function StormCenterPage({
  stormKind, onStormClose = null, active = true, weather, location, alerts: allAlerts, units,
  radarClear, weatherAnimations = true, onNavigate, mobile = false, crawlSlot = null,
  stormLabel = null, stormSign = null, stormColor = null, onShown = null, // the phone's sheet plays the opening itself, and is told when it can end
  testScene = null, // the testing mode's picks: { place, day, sample }
}) {
  const now = useClock(30000)
  const reduced = useReducedMotion()
  const onSide = useMediaQuery('(min-width: 768px) and (orientation: landscape)')
  const [intro, setIntro] = useState(() => !mobile && stormIntroDue({ animate: weatherAnimations, needsAsk: true }))
  const [skyUp, setSkyUp] = useState(false)
  const [reading, setReading] = useState(null)
  // The hour picked on the graph, by its time, so it stays put as the forecast moves on.
  const [picked, setPicked] = useState(null)
  // The desktop card picked, and the warning it was picked under: a new one shows what to do.
  const [dock, setDock] = useState({ under: null, id: null })
  const { current, hourly, daily, timezone } = weather
  const liveCode = liveWeatherCode(current, weather.minutely_15, radarClear)
  const start = currentHourIndex(hourly, timezone)
  const nowIso = localNow(timezone)
  const toMs = (iso) => Math.round((now + (naiveMinutes(iso) - naiveMinutes(nowIso)) * 60000) / 60000) * 60000
  // Only alerts still in effect: a cached feed can hold on to ended ones.
  const alerts = sortAlerts(activeAlerts(allAlerts, now))
  const agency = alertAgency(location, alerts)
  const brief = stormBrief({ weather, alerts, liveCode, start, now, toMs })
  const lead = brief?.alert ?? null
  const sample = !!testScene?.sample
  const moved = useStormChange({
    brief, now, nowIso, units, source: current.forecast_source, place: testScene ? null : `${location.latitude},${location.longitude}`,
  })
  const change = sample && brief?.phase === 'ahead' ? SAMPLE_CHANGE : moved
  const wetStorm = brief?.kind === 'thunder' || brief?.kind === 'rain'
  const tracked = useNearStorm({ location, now, on: active && wetStorm && !testScene && hasNwsAlerts(location) })
  const near = sample && brief?.kind === 'thunder' ? SAMPLE_NEAR : tracked
  const outage = brief && outageRisk({ brief, hourly, latitude: location.latitude, nowIso })
  const ice = brief && iceBuildup({ brief, hourly, nowIso })
  const ready = brief && stormReady(brief, outage, nowIso)
  // Testing shows it on any day of the week.
  const askSchools = useSchoolClosures()
  const school = brief && askSchools ? schoolDay(nowIso, { us: hasNwsAlerts(location), latitude: location.latitude }, !!testScene) : null
  const winter = useSnowNorm({ location, on: active && !testScene && !!school && (brief.kind === 'snow' || brief.kind === 'ice') })
  const closure = school && closureRisk({ brief, hourly, date: school, winter })

  const act = brief?.phase === 'act'
  // Once it's here, the present hour is the live scene: picking it lets go of the graph.
  const present = act || brief?.phase === 'now' ? brief.hours[brief.nowAt] : null
  const pick = (time) => setPicked(present && time === present.time ? null : time)
  const pickedHour = picked ? brief?.hours.find((h) => h.time === picked) : null
  const outside = stormNow({ weather, liveCode, radarClear, start, time: nowIso })
  const forecast = stormScene({
    hourly,
    daily,
    i: pickedHour?.i ?? start,
    falls: (pickedHour ?? present)?.i,
    onset: brief?.onset ?? (brief?.alertFrom > nowIso ? brief.alertFrom : null),
    kind: brief?.kind,
    live: pickedHour ? null : outside,
  })
  const seen = act && !pickedHour ? warningScene(forecast, brief.alert) : forecast
  if (testScene?.day != null) seen.day = testScene.day

  const steps = act ? stormSteps(brief.event) : null
  // Over the graph's hours, less any already gone by.
  const travel = brief && !steps ? stormTravel({ hourly, start: Math.max(start, hourly.time.indexOf(brief.hours[0].from)), end: brief.hours[brief.hours.length - 1].i }) : null
  const main = brief && headlineAmount(brief, units)
  const count = act && briefCountdown(brief, nowIso)
  const calm = brief ? null : calmHead({ daily, easing: !!stormKind, units, liveCode, alert: alerts[0], timezone, now })
  const live = brief?.phase === 'now' || act

  const animate = weatherAnimations && !reduced
  const under = useRef(null)
  // Picking the scenery: the page is out of the way, so nothing covers the ground.
  const [dressing, setDressing] = useState(false)
  const sceneryButton = useRef(null)
  const dressed = useRef(false)
  useEffect(() => {
    // The sky looks again at what covers it when something scrolls.
    document.dispatchEvent(new Event('scroll'))
    if (dressed.current && !dressing) sceneryButton.current?.focus({ preventScroll: true })
    dressed.current = dressing
  }, [dressing])

  // The phone's crawl: the headline, the one figure and any alert, no more. An alert the
  // headline already names isn't said twice. What names the alert is in the alert's color.
  const alertColor = lead && resolveStyle(lead.properties).color
  const crawl = brief ? [
    { text: briefHead(brief, nowIso).filter(Boolean).join(' '), color: brief.phase === 'alert' ? alertColor : null },
    main?.say && { text: main.say },
    lead && brief.phase !== 'alert' && { text: `${lead.properties.event} ${alertWhen(lead.properties, timezone, now).replace(/^[A-Z]/, (c) => c.toLowerCase())}`, color: alertColor },
  ].filter(Boolean) : [calm.head.join(', '), calm.note?.replace(/\.$/, '')].filter(Boolean).map((text) => ({ text }))

  const readingAlert = alerts.find((a) => a.id === reading)
  const banner = <Alerts alerts={alerts} timezone={timezone} now={now} animate={animate} onRead={setReading} />
  const sentence = !mobile ? null : brief ? stormSentence(brief, nowIso, units) : { say: calm.head[0], when: calm.head[1].replace(/^[a-z]/, (c) => c.toUpperCase()), more: calm.note?.replace(/\.$/, '') }
  // What the scene is showing, said on it: by the graph's reading, or at its foot without one.
  // Under a warning the sky is the warning's, which the headline has named.
  const skyNow = getWeatherInfo(liveCode, !current.is_day, current.severe_storm).label.replace(/ [A-Z]/g, (c) => c.toLowerCase())
  const windNow = !act && Number.isFinite(current.wind_speed_10m) ? `wind ${formatWind(current.wind_speed_10m, units)}` : null
  const shaped = !!brief && rateWords(brief.kind, brief.peak.value) !== rateWords(brief.kind, 0)
  const scene = shaped ? null
    : pickedHour ? { time: clock(pickedHour.from) } : { time: 'Now', sky: act ? null : holdUnits([skyNow, windNow].filter(Boolean).join(', ')) }
  // On the desktop the alerts are in the header, on every page.
  const hero = sentence ? <PhoneHero {...sentence} change={change} scene={scene}>{banner}</PhoneHero> : (
    <Hero
      // Red for a warning, as everywhere else; the app's own blue when there's no alert out.
      mark={brief && (
        <StormMark
          sign={act || brief.phase === 'alert' ? eventSign(brief.event) : brief.kind}
          color={lead ? MARK[TIER(lead.properties.event)] ?? MARK.none : MARK.none}
          still={!animate}
        />
      )}
      head={brief ? briefHead(brief, nowIso) : calm.head}
      long={act}
      stats={[
        count && { big: leadWords(naiveMinutes(count[0]) - naiveMinutes(nowIso)), sub: count[1] },
        main,
        brief?.gustMax >= 25 && !isWindKind(brief.kind) && { big: formatWind(brief.gustMax, units), sub: 'top gusts' },
        brief?.hail && { big: hailSize(brief.hail, units), sub: 'largest hail' },
      ]}
      note={calm?.note ?? (act ? TORNADO_NOTE[tornadoSeen(brief.alert)] : change ? holdUnits(`${change.since}: ${change.what}`) : null)}
    />
  )
  // The phone's; the desktop has its own beside the tabs.
  const radar = mobile && live && (
    <button type="button" className="sc-link" onClick={() => onNavigate?.('radar')}>
      See it on the radar
    </button>
  )
  // A warning can come with nothing in the forecast to draw: then there is no graph or map.
  const graph = shaped && (
    <Card id="graph" label="Hour by hour">
      {mobile && <MoreBelow animate={animate} />}
      <StormGraph brief={brief} units={units} picked={picked} onPick={pick} onNow={mobile ? null : () => setPicked(null)} sky={skyNow} wind={windNow} gust={outside.gust}>
        {mobile && main?.note && <p className="sc-fine">{main.note}</p>}
        {!steps && radar}
      </StormGraph>
    </Card>
  )
  const safety = steps && <Steps steps={steps}>{radar}</Steps>
  // Only once it's under way: before that there's nothing down and no time gone.
  const span = live ? stormSpan(brief) : null
  const soFar = span && nowIso >= span.from && (
    <Card id="sofar" label="The storm so far">
      <StormSoFar brief={brief} span={span} nowIso={nowIso} units={units} rate={brief.kind === 'snow' ? outside.snow : outside.rain} animate={animate} />
    </Card>
  )
  const glance = brief && (
    <Card id="glance" label="The storm at a glance">
      <StormGlance brief={brief} nowIso={nowIso} timed={mobile && !!soFar && !span.open}><p>{story(brief, units, nowIso)}</p></StormGlance>
      {!mobile && main?.note && <p className="sc-fine">{main.note}</p>}
    </Card>
  )
  const roads = travel && (
    <Card id="travel" title="Travel" sub={holdUnits(travelLead(travel, nowIso))}>
      <StormRoads rows={travel} nowIso={nowIso} />
    </Card>
  )
  const nearest = near && <Card id="near" label="The nearest strong storm"><StormNear storm={near} units={units} /></Card>
  const prep = ready && <Ready ready={ready} nowIso={nowIso} />
  const icing = ice && (
    <Card id="ice" title="Ice buildup" sub={holdUnits(`About ${formatPrecip(ice.total, units)} by ${dayWord(ice.to)} ${clock(ice.to)}`)}>
      <IceBuildup ice={ice} units={units} nowIso={nowIso} />
    </Card>
  )
  const power = outage && <Card id="power" title="Power outage risk"><StormPower risk={outage} units={units} nowIso={nowIso} /></Card>
  const schools = closure && (
    <Card id="school" title="School closures" sub={`For ${dayWord(closure.date)}`}>
      <RiskMeter label="Chance of school closures" words={CLOSURE_WORDS} level={closure.level} why={closureWhy(closure, units)} />
    </Card>
  )
  const towns = shaped && <Towns brief={brief} location={location} units={units} nowIso={nowIso} sample={testScene?.sample} nws={!!current.nws_forecast} />
  const sections = [
    { id: 'steps', label: 'What to do', card: safety },
    { id: 'graph', label: 'Hour by hour', card: graph },
    { id: 'near', label: 'Nearest storm', card: nearest },
    { id: 'ready', label: 'Get ready', card: prep },
    { id: 'sofar', label: 'So far', card: soFar },
    { id: 'glance', label: 'Timing', card: glance },
    { id: 'ice', label: 'Ice', card: icing },
    { id: 'power', label: 'Power', card: power },
    { id: 'travel', label: 'Travel', card: roads },
    { id: 'school', label: 'Schools', card: schools },
    { id: 'map', label: 'Nearby', card: towns },
  ].filter((s) => s.card)
  const warning = act ? brief.event : null
  // The sky goes back to the present along with the graph that picked its hour.
  const openCard = (id) => { setPicked(null); setDock({ under: warning, id }) }
  // Testing mode can set the scenery itself.
  const customize = !testScene?.place && (
    <button ref={sceneryButton} type="button" className="aw-glass sc-scenery" onClick={() => setDressing(true)}>
      <Mountain size={18} aria-hidden="true" />
      Customize scenery
    </button>
  )
  const foot = (
    <footer className="sc-foot">
      {mobile && customize}
      <p>
        {agency
          ? <>Alerts come from {agency.the ? `the ${agency.name}` : agency.name}. </>
          : <>Official weather alerts aren&apos;t available for this area. </>}
        Always follow official guidance.{travel && ' Travel is judged by the weather, not road reports.'}{outage && ' Outage risk is an estimate from the weather, not from your power company.'}{closure && ' School closures are a guess from the weather. Check with your school.'}{brief && ' Map data from OpenStreetMap.'}
      </p>
      {!mobile && customize}
    </footer>
  )

  return (
    <>
      {active && <Backdrop inline={mobile} scene={seen} animate={animate} wide={!mobile || onSide} lat={location.latitude} lon={location.longitude} scenery={testScene?.place} under={under} onShown={() => { setSkyUp(true); onShown?.() }} />}
      {intro && createPortal(
        <StormIntro tint={stormColor} sign={stormSign} label={stormLabel} ready={skyUp} onDone={() => setIntro(false)} />,
        document.getElementById('alert-portal-root') ?? document.body,
      )}
      {mobile ? (
        <div inert={dressing} className={`sc sc--mobile${dressing ? ' is-away' : ''}${brief ? '' : ' is-calm'}${graph ? ' has-graph' : ''}${safety ? ' has-steps' : ''}`}>
          {hero}
          {brief ? <div ref={dressing ? null : under} className="sc-under">{graph}{safety}{nearest}{prep}{soFar}{glance}{icing}{power}{roads}{schools}{towns}{foot}</div> : foot}
        </div>
      ) : (
        <div inert={dressing} className={`web-page sc sc--desk${dressing ? ' is-away' : ''}${brief ? '' : ' is-calm'}`}>
          {hero}
          {sections.length > 0 && (
            <Dock sections={sections} open={dock.under === warning ? dock.id : null} onOpen={openCard}>
              {live && <button type="button" className="aw-glass sc-radar" onClick={() => onStormClose?.()}>See it on the radar</button>}
            </Dock>
          )}
          {foot}
        </div>
      )}
      {crawlSlot && createPortal(<StormCrawl items={crawl} still={!animate} />, crawlSlot)}
      {dressing && createPortal(
        <SceneryPicker mobile={mobile} onClose={() => setDressing(false)} />,
        document.getElementById('alert-portal-root') ?? document.body,
      )}
      {readingAlert && createPortal(
        <AlertModal alert={readingAlert} location={location} timezone={timezone} onClose={() => setReading(null)} />,
        document.getElementById('alert-portal-root') ?? document.body,
      )}
    </>
  )
}
