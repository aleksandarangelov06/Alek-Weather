import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, CloudLightning, CloudRain, Snowflake, TriangleAlert, Wind } from 'lucide-react'
import { AlertModal } from '../WeatherAlerts'
import { UpdatedText } from '../CurrentWeather'
import { StormCrawl } from '../storm/StormCrawl'
import { StormGlance } from '../storm/StormGlance'
import { StormGraph } from '../storm/StormGraph'
import { StormIntro } from '../storm/StormIntro'
import { stormIntroDue } from '../storm/stormIntroOnce'
import { StormMark } from '../storm/StormMark'
import { StormRoads } from '../storm/StormRoads'
import { StormSky } from '../storm/StormSky'
import { StormTowns } from '../storm/StormTowns'
import { activeAlerts, sortAlerts } from '../../utils/stormCenter'
import { resolveStyle } from '../../utils/alertStyle'
import { briefCountdown, briefHead, clock, dayWord, holdUnits, isWindKind, leadWords, spanWords, stormBrief, whenWords } from '../../utils/stormBrief'
import { rateWords, stormScene } from '../../utils/stormScene'
import { stormSteps } from '../../utils/stormSteps'
import { stormTravel, travelLead } from '../../utils/stormTravel'
import { alertAgency } from '../../utils/worldAlerts'
import { liveWeatherCode, THUNDER_CODES } from '../../utils/weatherCodes'
import { formatPrecip, formatWind, snowText } from '../../utils/units'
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
  const end = alertTime(p.ends ?? p.expires, timezone)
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

const plain = (v) => (Number.isInteger(+v.toFixed(1)) ? String(Math.round(v)) : v.toFixed(1))

// "3 to 7 in", "Up to 4 in", "Over 8 in", in the reader's units.
function rangeText({ lo, hi }, kind, units) {
  const metric = units?.precip === 'mm'
  const snow = kind === 'snow'
  const unit = !metric ? 'in' : snow ? 'cm' : 'mm'
  const per = !metric ? 1 : snow ? 2.54 : 25.4
  const n = (v) => (metric ? String(Math.round(v * per)) : kind === 'ice' ? String(v) : plain(v))
  // No-break spaces, so a number never loses its unit to the next line.
  if (lo == null) return `Up to ${n(hi)}\u00a0${unit}`
  if (hi == null) return `Over ${n(lo)}\u00a0${unit}`
  return n(lo) === n(hi) ? `About ${n(lo)}\u00a0${unit}` : `${n(lo)} to ${n(hi)}\u00a0${unit}`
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
  const note = high || low ? `The model behind this graph totals ${amount(b.total)}. Plan on the official figure.` : ''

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
    : { big: total, sub: 'in all', say: `${total} expected`, note }
}

// The storm in a sentence or two, beside its score.
function story(b, units, nowIso) {
  const parts = []
  // The day only when it isn't the one just named.
  const then = (iso, named) => (iso.slice(0, 10) === named?.slice(0, 10) ? clock(iso) : whenWords(iso, nowIso))
  if (b.worst && b.onset) {
    const { from, to } = b.worst
    const peak = isWindKind(b.kind) ? 'Strongest' : 'Heaviest'
    parts.push(`${peak} ${from === to ? `around ${whenWords(from, nowIso)}` : `from ${spanWords(b.worst, nowIso)}`}`)
    const ease = b.ease ?? b.end
    // While it's on, the headline already says when it eases.
    if (b.phase === 'ahead' && ease > to) parts.push(`easing around ${then(ease, to)}`)
  }
  const { to, at, amount } = b.turn ?? {}
  const turns = at > nowIso ? `Turns to ${to} around ${then(at, b.worst?.to)}, about ${to === 'snow' ? snowText(amount, units) : formatPrecip(amount, units)}` : ''
  return holdUnits([parts.join(', '), turns].filter(Boolean).map((s) => `${s}.`).join(' '))
}

// The mark's colour by what's out for the storm.
const MARK = { warning: '#e5333f', watch: '#ee7a1a', advisory: '#d99a06', none: '#3b82f6' }

const TIER = (event) => event.match(/(warning|watch|advisory|statement)$/i)?.[1].toLowerCase() ?? 'alert'

// The alerts, across the foot of the scene like the banner on a TV forecast. Each opens in full.
function Alerts({ alerts, lead, timezone, now, onRead }) {
  if (!alerts.length) return null
  const list = lead ? [lead, ...alerts.filter((a) => a !== lead)] : alerts
  return (
    <ul className="sc-alerts" aria-label="Alerts in effect">
      {list.map((a) => (
        <li key={a.id}>
          <button type="button" className="sc-alert" style={{ '--alert': resolveStyle(a.properties).color }} onClick={() => onRead(a.id)}>
            <i><TriangleAlert size={18} aria-hidden="true" /></i>
            <span><b>{a.properties.event}</b><small>{alertWhen(a.properties, timezone, now)}</small></span>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  )
}

const KIND_ICON = { snow: Snowflake, ice: Snowflake, rain: CloudRain, thunder: CloudLightning, wind: Wind }

function Hero({ place, updated, mark, head: [what, when], stats, note, long, children }) {
  return (
    <section className="sc-hero" aria-label="The storm here">
      <div className="sc-lockup">
        {mark}
        {place && <p className="sc-place">{place}<UpdatedText date={updated} /></p>}
        <h2 className={long ? 'is-long' : undefined}><span>{what}</span>{when && <> <small>{when}</small></>}</h2>
      </div>
      {stats.some(Boolean) && (
        <ul className="sc-stats">
          {stats.filter(Boolean).map(({ big, sub }) => <li key={sub}><b>{big}</b><span>{sub}</span></li>)}
        </ul>
      )}
      {note && <p className="sc-hero-note">{note}</p>}
      {children}
    </section>
  )
}

const isBig = (daily, i) => (daily.snowfall_sum?.[i] ?? 0) >= 1 || (daily.precipitation_sum?.[i] ?? 0) >= 0.5 || THUNDER_CODES.has(daily.weather_code?.[i])

// With nothing on or near: only what to keep an eye on, if there is anything.
function calmHead({ daily, easing, units }) {
  if (easing) return { head: ['All clear', 'quiet again for now'] }
  const days = Math.min(7, daily.time?.length ?? 0)
  const big = Array.from({ length: days }, (_, i) => i).find((i) => i > 0 && isBig(daily, i))
  if (big == null) return { head: ['All clear', 'no storms here this week'] }
  const snow = daily.snowfall_sum?.[big] ?? 0
  const rain = daily.precipitation_sum?.[big] ?? 0
  const what = snow >= 1 ? `${snowText(snow, units)} of snow` : rain >= 0.5 ? `${formatPrecip(rain, units)} of rain` : 'Thunderstorms'
  return { head: ['All clear', 'for now'], note: `Next to watch: ${what} on ${dayWord(daily.time[big])}.` }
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

function Towns({ brief: b, location, units, sample }) {
  const windy = isWindKind(b.kind)
  const here = (windy ? b.gustMax : b.total) ?? 0
  const format = (v) => (windy ? formatWind(v, units)
    : b.kind === 'snow' ? (v < 0.05 ? '0' : snowText(v, units)) : v < 0.005 ? '0' : formatPrecip(v, units))
  return (
    <Card
      id="map"
      title={windy ? 'Where it blows hardest' : 'Who gets the most'}
      sub={`${windy ? 'Top gusts' : b.kind === 'snow' ? 'Snow' : 'Rain'} by town, from the model. Arrows show which way ${windy ? 'the wind blows' : 'the storm is heading'}.${b.alert ? ` The shaded area is under the ${TIER(b.alert.properties.event)}.` : ''}`}
    >
      <StormTowns location={location} brief={b} homeValue={format(here)} format={format} sample={sample ? here : null} />
    </Card>
  )
}

export function StormCenterPage({
  stormKind, onStormClose = null, active = true, weather, location, alerts: allAlerts, units,
  radarClear, weatherAnimations = true, lastUpdated, onNavigate, mobile = false, crawlSlot = null,
  stormLabel = null, stormColor = null, onShown = null, // the phone's sheet plays the opening itself, and is told when it can end
  testScene = null, // the testing mode's picks: { place, day, sample }
}) {
  const now = useClock(30000)
  const reduced = useReducedMotion()
  const [intro, setIntro] = useState(() => !mobile && stormIntroDue({ animate: weatherAnimations, needsAsk: true }))
  const [skyUp, setSkyUp] = useState(false)
  const [reading, setReading] = useState(null)
  // The hour picked on the graph, by its time, so it stays put as the forecast moves on.
  const [picked, setPicked] = useState(null)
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
  const place = [location.name, location.admin1 && location.admin1 !== location.name ? location.admin1 : null]
    .filter(Boolean).join(', ')

  const act = brief?.phase === 'act'
  const pickedHour = picked ? brief?.hours.find((h) => h.time === picked) : null
  const seen = stormScene({
    hourly,
    daily,
    i: pickedHour?.i ?? start,
    onset: brief?.onset ?? (brief?.alertFrom > nowIso ? brief.alertFrom : null),
    kind: brief?.kind,
    live: pickedHour ? null : liveCode,
  })
  if (act && !pickedHour) {
    seen.dark = 1
    seen.cloud = 1
    if (/tornado|thunder/i.test(brief.event)) seen.thunder = 1
  }
  if (testScene?.day != null) seen.day = testScene.day

  const steps = act ? stormSteps(brief.event) : null
  // Over the graph's hours, less any already gone by.
  const travel = brief && !steps ? stormTravel({ hourly, start: Math.max(start, brief.hours[0].i), end: brief.hours[brief.hours.length - 1].i }) : null
  const main = brief && headlineAmount(brief, units)
  const count = act && briefCountdown(brief, nowIso)
  const calm = brief ? null : calmHead({ daily, easing: !!stormKind, units })
  const live = brief?.phase === 'now' || act

  const animate = weatherAnimations && !reduced
  const under = useRef(null)

  // The phone's crawl: the headline, the one figure and any alert, no more. An alert the
  // headline already names isn't said twice.
  const crawl = brief ? [
    briefHead(brief, nowIso).filter(Boolean).join(' '),
    main?.say,
    lead && brief.phase !== 'alert' && `${lead.properties.event} ${alertWhen(lead.properties, timezone, now).replace(/^[A-Z]/, (c) => c.toLowerCase())}`,
  ].filter(Boolean) : [calm.head.join(', '), calm.note?.replace(/\.$/, '')].filter(Boolean)

  const readingAlert = alerts.find((a) => a.id === reading)
  const hero = (
    <Hero
      place={mobile ? place : null}
      updated={lastUpdated}
      // Red for a warning, as everywhere else; the app's own blue when there's no alert out.
      // On the phone it's up in the bar.
      mark={brief && !mobile && (
        <StormMark
          Icon={act ? TriangleAlert : KIND_ICON[brief.kind]}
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
      ]}
      note={calm?.note}
    >
      <Alerts alerts={alerts} lead={lead} timezone={timezone} now={now} onRead={setReading} />
    </Hero>
  )
  const radar = live && (
    <button type="button" className="sc-link" onClick={() => (mobile ? onNavigate?.('radar') : onStormClose?.())}>
      See it on the radar
    </button>
  )
  // A warning can come with nothing in the forecast to draw: then there is no graph or map.
  const shaped = !!brief && rateWords(brief.kind, brief.peak.value) !== rateWords(brief.kind, 0)
  const graph = shaped && (
    <Card id="graph" label="Hour by hour">
      <StormGraph brief={brief} units={units} picked={picked} onPick={setPicked}>
        {main?.note && <p className="sc-fine">{main.note}</p>}
        {!steps && radar}
      </StormGraph>
    </Card>
  )
  const safety = steps && <Steps steps={steps}>{radar}</Steps>
  const glance = brief && (
    <Card id="glance" label="The storm at a glance">
      <StormGlance brief={brief} nowIso={nowIso}><p>{story(brief, units, nowIso)}</p></StormGlance>
    </Card>
  )
  const more = (travel || shaped) && (
    <>
      {travel && (
        <Card id="travel" title="Getting around" sub={holdUnits(travelLead(travel, nowIso))}>
          <StormRoads rows={travel} nowIso={nowIso} />
        </Card>
      )}
      {shaped && <Towns brief={brief} location={location} units={units} sample={testScene?.sample} />}
    </>
  )
  const side = safety || glance || more
  const foot = (
    <footer className={`sc-foot${mobile ? '' : ' aw-glass'}`}>
      <p>
        {agency
          ? <>Alerts come from {agency.the ? `the ${agency.name}` : agency.name}. </>
          : <>Official weather alerts aren&apos;t available for this area. </>}
        Always follow official guidance.{travel && ' Getting around is judged by the weather, not road reports.'}{brief && ' Map data from OpenStreetMap.'}
      </p>
    </footer>
  )

  return (
    <>
      {active && <Backdrop inline={mobile} scene={seen} animate={animate} wide={!mobile} lat={location.latitude} lon={location.longitude} scenery={testScene?.place} under={under} onShown={() => { setSkyUp(true); onShown?.() }} />}
      {intro && createPortal(
        <StormIntro tint={stormColor} label={stormLabel} ready={skyUp} onDone={() => setIntro(false)} />,
        document.getElementById('alert-portal-root') ?? document.body,
      )}
      {mobile ? (
        <div className={`sc sc--mobile${brief ? '' : ' is-calm'}${graph && !safety ? ' has-graph' : ''}`}>
          {hero}
          {brief ? <div ref={under} className="sc-under">{safety}{graph}{glance}{more}{foot}</div> : foot}
        </div>
      ) : (
        <div className={`web-page sc sc--desk${side ? '' : ' is-calm'}`}>
          {/* The stage is sticky: without a row of its own to stay in, it covers the footer. */}
          <div><div className="sc-stage">{hero}{graph}</div></div>
          {side && <div className="sc-side">{safety}{glance}{more}</div>}
          {foot}
        </div>
      )}
      {crawlSlot && createPortal(<StormCrawl items={crawl} still={!animate} />, crawlSlot)}
      {readingAlert && createPortal(
        <AlertModal alert={readingAlert} location={location} onClose={() => setReading(null)} />,
        document.getElementById('alert-portal-root') ?? document.body,
      )}
    </>
  )
}
