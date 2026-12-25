import { createElement, memo, useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { TriangleAlert, X, Map, Radar } from 'lucide-react'
import { alertClock, alertElsewhere, alertEnd, alertUntil } from '../utils/alertTime'
import { sortAlerts } from '../utils/stormCenter'
import { resolveStyle } from '../utils/alertStyle'
import { alertParagraphs, alertTierName } from '../utils/alertText'
import { lockScroll } from '../utils/scrollLock'
import { alertLine } from '../utils/alertLine'
import { alertIcon } from './alertIcon'
import { AlertAreaMap } from './AlertAreaMapLazy'
import { AlertPage } from './AlertPage'
import { AlertMessage, LinkedText } from './AlertText'
import { leaveCover, useCoverHistory } from '../utils/detailCover'
import { PAGE_OUT_MS } from '../utils/growPage'

// "3:45 AM" today, "Sat 5:00 AM" on another day, on the place's own clock.
function whenText(iso, timezone) {
  const at = alertClock(iso, timezone)
  return at && [at.day, at.time].filter(Boolean).join(' ')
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
              {instruction.map((para, i) => <p key={i}><LinkedText text={para} /></p>)}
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
      <AlertAreaMap key={alert.id} alert={alert} location={location} timezone={timezone} onClose={() => setShowMap(false)} />,
      document.getElementById('alert-portal-root') ?? document.body
    )}
    </>
  )
}

// On the page: from this many, one line each, and past this many the rest wait behind a button.
const COMPACT_FROM = 3

const isWarning = (alert) => /warning$/i.test((alert.properties?.event ?? '').trim())

const isTornado = (alert) => /^tornado warning$/i.test((alert.properties?.event ?? '').trim())

const replaces = (alert, id) => !!alert.properties?.references?.some?.((r) => r['@id'] === id || r.identifier === id)

// The last request opened, by its time. Out here since the card goes away while a place loads,
// and coming back mustn't open the same alert again.
let openedRequest = 0

// `pill` (the phone styles with two columns) shows one button for the header instead of the
// card: it opens a lone alert, or a list of several.
export const WeatherAlerts = memo(function WeatherAlerts({ alerts, location, timezone, unit, units, onStormCenter = null, openRequest = null, pill = false, listed: hasList = true }) {
  const [selected, setSelected] = useState(null)
  // The alert as it was when opened: a refresh can drop it from the list, or give it a new id,
  // and that mustn't close it on whoever is reading it.
  const [opened, setOpened] = useState(null)
  const [asPage, setAsPage] = useState(false)
  const [closing, setClosing] = useState(false)
  const closeTimer = useRef(null)
  const closePage = () => {
    setClosing(true)
    clearTimeout(closeTimer.current)
    closeTimer.current = setTimeout(() => { setSelected(null); setClosing(false) }, PAGE_OUT_MS)
  }
  const dismissPage = useCoverHistory(asPage && selected !== null && !closing, closePage)
  const openAlert = (alert) => {
    setAsPage(document.documentElement.dataset.shell === 'mobile')
    clearTimeout(closeTimer.current)
    setClosing(false)
    setSelected(alert.id)
    setOpened(alert)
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

  // A tapped alert notification opens that alert. It brings the alert along, for when the list
  // doesn't have it yet. Without one (a widget, or an older notification) it waits for the list,
  // where merged alerts can carry another id, so the event name is the fallback.
  useEffect(() => {
    if (!openRequest || openedRequest === openRequest.at) return
    const carried = openRequest.alert?.id && openRequest.alert.properties?.event ? openRequest.alert : null
    const match = alerts?.find(a => a.id === openRequest.id)
      ?? carried
      ?? alerts?.find(a => a.properties?.event === openRequest.event)
    if (!match) return
    openedRequest = openRequest.at
    // Once per tap, from outside the card (a notification or widget).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    openAlert(match)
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

  // The latest word on the open alert: itself, or the update that replaced it.
  const selectedAlert = selected === null ? null
    : alerts?.find(a => a.id === selected) ?? alerts?.find(a => replaces(a, selected)) ?? opened
  if (!some && !selectedAlert) return null

  const mappedAlert = alerts?.find(a => a.id === mapped) ?? (selectedAlert && mapped === selectedAlert.id ? selectedAlert : null)
  const sorted = sortAlerts(alerts ?? [])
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
          onClick={() => { setListed(false); openAlert(alert) }}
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
      {!some || !hasList ? null : pill ? (
        <div ref={pillRef} className="alert-pill-wrap">
          <button
            type="button"
            className={`alert-pill${isTornado(first) ? ' alert-pill--tornado' : ''}`}
            style={{ '--alert-color': resolveStyle(first.properties).color }}
            onClick={() => (sorted.length > 1 ? setListed(v => !v) : openAlert(first))}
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
          location={location}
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
        <AlertAreaMap key={mappedAlert.id} alert={mappedAlert} location={location} timezone={timezone} onClose={() => setMapped(null)} />,
        (selectedAlert && asPage ? null : document.getElementById('alert-portal-root')) ?? document.body
      )}
    </>
  )
})
