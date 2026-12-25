import { createElement, memo, useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { TriangleAlert, X, ChevronRight, Map, Radar } from 'lucide-react'
import { alertClock, alertElsewhere, alertEnd, alertUntil } from '../utils/alertTime'
import { sortAlerts } from '../utils/stormCenter'
import { resolveStyle } from '../utils/alertStyle'
import { alertBlocks, alertParagraphs, alertTierName, headlineLines } from '../utils/alertText'
import { lockScroll } from '../utils/scrollLock'
import { alertSourceName } from '../utils/worldAlerts'
import { alertLine } from '../utils/alertLine'
import { alertIcon } from './alertIcon'
import { AlertAreaMap } from './AlertAreaMapLazy'
import { DetailCover } from './DetailCover'
import { leaveCover, useCoverHistory } from '../utils/detailCover'

// "3:45 AM" today, "Sat 5:00 AM" on another day, on the place's own clock.
function whenText(iso, timezone) {
  const at = alertClock(iso, timezone)
  return at && [at.day, at.time].filter(Boolean).join(' ')
}

const URL_RE = /((?:https?:\/\/|www\.)[^\s]+|[a-z0-9][a-z0-9.-]*\.(?:gov|org|com|net|edu|us|mil)(?:\/[^\s]*)?)/gi

function linkify(text) {
  const nodes = []
  let last = 0
  let m
  URL_RE.lastIndex = 0
  while ((m = URL_RE.exec(text)) !== null) {
    let url = m[0]
    const trail = url.match(/[.,;:!?)\]]+$/)?.[0] ?? ''
    url = url.slice(0, url.length - trail.length)
    if (m.index > last) nodes.push(text.slice(last, m.index))
    const href = /^https?:\/\//i.test(url) ? url : `https://${url}`
    nodes.push(
      <a key={m.index} href={href} target="_blank" rel="noopener noreferrer" className="alert-link">
        {url}
      </a>
    )
    if (trail) nodes.push(trail)
    last = m.index + m[0].length
  }
  if (!nodes.length) return text
  if (last < text.length) nodes.push(text.slice(last))
  return nodes
}

function AlertMessage({ headline, description, prefix }) {
  const lines = headlineLines(headline)
  return (
    <>
      {lines.length > 0 && (
        <p className={`${prefix}-headline`}>
          {lines.map((line, i) => <span key={i}>{linkify(line)}</span>)}
        </p>
      )}
      {alertBlocks(description).map((block, i) => (block.kind === 'periods' ? (
        <dl key={i} className="alert-periods">
          {block.periods.map((p, j) => (
            <div key={j}>
              <dt>{p.label}</dt>
              <dd>{p.text}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p key={i} className={`${prefix}-${prefix === 'alert-page' ? 'text' : 'description'}`}>{linkify(block.text)}</p>
      )))}
    </>
  )
}

export function AlertModal({ alert, location, timezone, onClose, onStormCenter = null }) {
  const [showMap, setShowMap] = useState(false)
  // When the sheet opened, for "Starts" against "In effect".
  const [openedAt] = useState(() => Date.now())
  // The forecast behind holds still while this is open (see scrollLock).
  useEffect(() => lockScroll(), [])

  const props = alert.properties
  const cfg = resolveStyle(props)
  const instruction = alertParagraphs(props.instruction)
  const startIso = props.onset ?? props.effective ?? props.sent
  const endIso = alertEnd(props)
  const started = startIso && +new Date(startIso) <= openedAt
  const office = (props.senderName ?? '').replace(/^NWS\s+/, '')
  const nwsHeadline = props.parameters?.NWSheadline?.[0]?.replace(/^\.+|\.+$/g, '').trim()
  const message = nwsHeadline || props.headline

  return (
    <>
    <div className="alert-backdrop" onClick={onClose}>
      <div
        className="alert-sheet"
        style={{ '--alert-color': cfg.color }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="alert-sheet-title"
        onClick={e => e.stopPropagation()}
      >
        <header className="alert-sheet-head">
          <span className="alert-sheet-icon" aria-hidden="true">{createElement(alertIcon(props.event), { size: 21 })}</span>
          <div className="alert-sheet-name">
            <h2 id="alert-sheet-title" className="alert-sheet-event">{props.event}</h2>
            <p className="alert-sheet-kicker">{cfg.label === 'Alert' ? alertTierName(props.event) : cfg.label}</p>
          </div>
          <button className="alert-close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <dl className="alert-sheet-times">
          <div>
            <dt>{started ? 'In effect' : 'Starts'}</dt>
            <dd>{started ? 'Now' : whenText(startIso, timezone) ?? '-'}</dd>
          </div>
          <div>
            <dt>{alertElsewhere(endIso, timezone) ? 'Ends, local time' : 'Ends'}</dt>
            <dd>{whenText(endIso, timezone) ?? 'Until further notice'}</dd>
          </div>
          {office && (
            <div>
              <dt>Issued by</dt>
              <dd>{office}</dd>
            </div>
          )}
        </dl>

        <div className="alert-sheet-scroll">
          <AlertMessage headline={message} description={props.description} prefix="alert-sheet" />

          {instruction.length > 0 && (
            <section className="alert-sheet-section" aria-label="What to do">
              <h3 className="alert-sheet-section-title">What to do</h3>
              {instruction.map((para, i) => <p key={i}>{linkify(para)}</p>)}
            </section>
          )}
        </div>

        <footer className="alert-sheet-foot">
          {onStormCenter && (
            <button type="button" className="alert-sheet-btn" onClick={onStormCenter}>
              <Radar size={17} aria-hidden="true" />
              Open Storm Center
            </button>
          )}
          <button type="button" className="alert-sheet-btn" onClick={() => setShowMap(true)}>
            <Map size={17} aria-hidden="true" />
            Affected area
          </button>
        </footer>
      </div>
    </div>

    {showMap && createPortal(
      <AlertAreaMap key={alert.id} alert={alert} location={location} onClose={() => setShowMap(false)} />,
      document.getElementById('alert-portal-root') ?? document.body
    )}
    </>
  )
}

function alertParts(props, openedAt) {
  const startIso = props.onset ?? props.effective ?? props.sent
  const endIso = alertEnd(props)
  const nwsHeadline = props.parameters?.NWSheadline?.[0]?.replace(/^\.+|\.+$/g, '').trim()
  return {
    started: startIso && +new Date(startIso) <= openedAt,
    startIso,
    endIso,
    office: (props.senderName ?? '').replace(/^NWS\s+/, ''),
    message: nwsHeadline || props.headline,
    paragraphs: alertParagraphs(props.description),
    instruction: alertParagraphs(props.instruction),
    areas: (props.areaDesc ?? '').split(';').map((x) => x.trim()).filter(Boolean),
  }
}

function AlertPage({ alert, timezone, closing, onClose, onMap, onStormCenter }) {
  const [openedAt] = useState(() => Date.now())
  const props = alert.properties
  const cfg = resolveStyle(props)
  const tier = alertTierName(props.event)
  const { started, startIso, endIso, office, message, paragraphs, instruction, areas } = alertParts(props, openedAt)

  return (
    <DetailCover
      variant="alert"
      closing={closing}
      title={props.event}
      icon={createElement(alertIcon(props.event), { size: 28, 'aria-hidden': true })}
      iconStyle={{ color: cfg.color }}
      onClose={onClose}
      bodyClass="alert-page-body"
    >
      <div className="detail-summary">
        <div className="detail-summary-text">
          <div className="detail-summary-label">
            <span className="alert-page-tier" style={{ '--alert-color': cfg.color }}>{tier}</span>
            <span className="alert-page-severity"> · {cfg.label}</span>
          </div>
          {areas.length > 0 && (
            <div className="detail-summary-note">
              {areas.slice(0, 3).join(', ')}{areas.length > 3 ? ` and ${areas.length - 3} more` : ''}
            </div>
          )}
        </div>
      </div>

      <div className="day-stats">
        <div className="day-stat">
          <span className="day-stat-label">{started ? 'In effect' : 'Starts'}</span>
          <span className="day-stat-value">{started ? 'Now' : whenText(startIso, timezone) ?? '-'}</span>
          <span className="day-stat-sub">{started && startIso ? `Since ${whenText(startIso, timezone)}` : 'Begins'}</span>
        </div>
        <div className="day-stat">
          <span className="day-stat-label">Ends</span>
          <span className="day-stat-value">{whenText(endIso, timezone) ?? 'Later'}</span>
          <span className="day-stat-sub">{!endIso ? 'Until further notice' : alertElsewhere(endIso, timezone) ? 'Local time there' : 'Unless extended'}</span>
        </div>
        <div className="day-stat">
          <span className="day-stat-label">Issued by</span>
          <span className="day-stat-value">{office || 'NWS'}</span>
          <span className="day-stat-sub">{alertSourceName(alert)}</span>
        </div>
      </div>

      <div className="alert-page-actions">
        {onStormCenter && (
          <button type="button" className="alert-page-action" onClick={onStormCenter}>
            <Radar size={18} aria-hidden="true" />
            Storm Center
            <ChevronRight size={16} className="alert-page-action-chevron" aria-hidden="true" />
          </button>
        )}
        <button type="button" className="alert-page-action" onClick={onMap}>
          <Map size={18} aria-hidden="true" />
          Affected area
          <ChevronRight size={16} className="alert-page-action-chevron" aria-hidden="true" />
        </button>
      </div>

      {(message || paragraphs.length > 0) && (
        <section className="detail-section alert-page-panel" aria-label="The alert">
          <div className="detail-section-label">Message</div>
          <AlertMessage headline={message} description={props.description} prefix="alert-page" />
        </section>
      )}

      {instruction.length > 0 && (
        <section className="detail-section alert-page-panel" aria-label="What to do">
          <div className="detail-section-label">What to do</div>
          {instruction.map((para, i) => <p key={i} className="alert-page-text alert-page-text--strong">{linkify(para)}</p>)}
        </section>
      )}
    </DetailCover>
  )
}

// On the page: from this many, one line each, and past this many the rest wait behind a button.
const COMPACT_FROM = 3

const isWarning = (alert) => /warning$/i.test((alert.properties?.event ?? '').trim())

const isTornado = (alert) => /^tornado warning$/i.test((alert.properties?.event ?? '').trim())

// How long the page takes to go (pageBgOut and its delay, App.css).
const PAGE_OUT_MS = 220

// `pill` (the phone styles with two columns) shows one button for the header instead of the
// card: it opens a lone alert, or a list of several.
export const WeatherAlerts = memo(function WeatherAlerts({ alerts, location, timezone, unit, units, onStormCenter = null, openRequest = null, pill = false }) {
  const [selected, setSelected] = useState(null)
  const [asPage, setAsPage] = useState(false)
  const [closing, setClosing] = useState(false)
  const closeTimer = useRef(null)
  const closePage = () => {
    setClosing(true)
    clearTimeout(closeTimer.current)
    closeTimer.current = setTimeout(() => { setSelected(null); setClosing(false) }, PAGE_OUT_MS)
  }
  const dismissPage = useCoverHistory(asPage && selected !== null && !closing, closePage)
  const openAlert = (id) => {
    setAsPage(document.documentElement.dataset.shell === 'mobile')
    clearTimeout(closeTimer.current)
    setClosing(false)
    setSelected(id)
  }
  useEffect(() => () => clearTimeout(closeTimer.current), [])
  useEffect(() => {
    if (!asPage || selected === null) return
    const onKey = (e) => { if (e.key === 'Escape') dismissPage() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [asPage, selected]) // eslint-disable-line react-hooks/exhaustive-deps
  const pageToStormCenter = () => leaveCover(dismissPage, onStormCenter)
  const [mapped, setMapped] = useState(null)
  const [listed, setListed] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const pillRef = useRef(null)
  useEffect(() => {
    if (!listed) return
    const onDown = (e) => { if (!pillRef.current?.contains(e.target)) setListed(false) }
    const onKey = (e) => { if (e.key === 'Escape') setListed(false) }
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [listed])

  // A tapped alert notification opens that alert's sheet once the alerts have loaded. Merged
  // alerts can carry another id, so the event name is the fallback.
  const openedFor = useRef(0)
  useEffect(() => {
    if (!openRequest || openedFor.current === openRequest.at || !alerts?.length) return
    const match = alerts.find(a => a.id === openRequest.id)
      ?? alerts.find(a => a.properties?.event === openRequest.event)
    if (!match) return
    openedFor.current = openRequest.at
    // Once per tap, from outside the card (a notification or widget).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    openAlert(match.id)
  }, [openRequest, alerts])

  // Keeps "38 min left" current.
  const [now, setNow] = useState(() => Date.now())
  const some = !!alerts?.length
  useEffect(() => {
    if (!some) return
    const tick = () => setNow(Date.now())
    const id = setInterval(tick, 30000)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick) }
  }, [some])

  if (!some) return null

  const selectedAlert = alerts.find(a => a.id === selected)
  const mappedAlert   = alerts.find(a => a.id === mapped)
  const sorted = sortAlerts(alerts)
  const first = sorted[0]
  // One line, so the weather itself leads the screen. Only warnings are never folded away.
  const lead = sorted.filter((a, i) => i === 0 || isWarning(a))
  const hidden = showAll ? 0 : sorted.length - lead.length
  const listing = pill || !hidden ? sorted : lead
  const rows = listing.map((alert, i) => {
    const props = alert.properties
    const cfg = resolveStyle(props)
    const until = alertUntil(alertEnd(props), timezone, now, props.onset)
    const event = props.event ?? ''
    const Icon = alertIcon(event)
    const line = alertLine(props, unit, units)
    const more = !pill && hidden > 0 && i === listing.length - 1
    return (
      <div key={alert.id} className="alert-row-wrap">
        <button
          className={`alert-row${isTornado(alert) ? ' alert-row--tornado' : ''}`}
          style={{ '--alert-color': cfg.color }}
          onClick={() => { setListed(false); openAlert(alert.id) }}
        >
          <span className="alert-row-icon" aria-hidden="true">
            <Icon size={17} />
          </span>
          <span className="alert-row-text">
            <span className="alert-row-event">{event}</span>
            {until && <span className="alert-row-when">{until}</span>}
            {line && <span className="alert-row-line">{line}</span>}
          </span>
          {more && <span className="alert-row-count" aria-hidden="true">+{hidden}</span>}
        </button>
        <button
          className="alert-map-btn"
          onClick={() => setMapped(alert.id)}
          aria-label={`Show the area affected by the ${props.event} on a map`}
          title="Show affected area on map"
        >
          <Map size={16} />
        </button>
        {more && (
          <button
            type="button"
            className="alerts-more"
            onClick={() => setShowAll(true)}
            aria-label={`Show ${hidden} more ${hidden === 1 ? 'alert' : 'alerts'}`}
          />
        )}
      </div>
    )
  })

  return (
    <>
      {pill ? (
        <div ref={pillRef} className="alert-pill-wrap">
          <button
            type="button"
            className={`alert-pill${isTornado(first) ? ' alert-pill--tornado' : ''}`}
            style={{ '--alert-color': resolveStyle(first.properties).color }}
            onClick={() => (sorted.length > 1 ? setListed(v => !v) : openAlert(first.id))}
            aria-expanded={sorted.length > 1 ? listed : undefined}
            aria-label={sorted.length > 1
              ? `${sorted.length} weather alerts, first ${first.properties?.event ?? 'alert'}`
              : `Weather alert: ${first.properties?.event ?? 'alert'}`}
          >
            <TriangleAlert size={18} strokeWidth={2.2} aria-hidden="true" />
            <span className="alert-pill-event">{first.properties?.event ?? 'Weather alert'}</span>
            {sorted.length > 1 && <span className="alert-pill-more">+{sorted.length - 1}</span>}
          </button>
          {listed && sorted.length > 1 && <div className="alert-menu"><div className="alerts-list">{rows}</div></div>}
        </div>
      ) : (
        <div className="card alerts-card" role="region" aria-label="Weather alerts">
          <div className={`alerts-list${hidden > 0 || rows.length >= COMPACT_FROM ? ' alerts-list--compact' : ''}`}>
            {rows}
          </div>
        </div>
      )}

      {selectedAlert && asPage && (
        <AlertPage
          alert={selectedAlert}
          timezone={timezone}
          closing={closing}
          onClose={dismissPage}
          onMap={() => setMapped(selectedAlert.id)}
          onStormCenter={onStormCenter && pageToStormCenter}
        />
      )}

      {selectedAlert && !asPage && createPortal(
        <AlertModal
          alert={selectedAlert}
          timezone={timezone}
          location={location}
          onClose={() => setSelected(null)}
          onStormCenter={onStormCenter && (() => { setSelected(null); onStormCenter() })}
        />,
        document.getElementById('alert-portal-root') ?? document.body
      )}

      {mappedAlert && createPortal(
        <AlertAreaMap key={mappedAlert.id} alert={mappedAlert} location={location} onClose={() => setMapped(null)} />,
        (selectedAlert && asPage ? null : document.getElementById('alert-portal-root')) ?? document.body
      )}
    </>
  )
})
