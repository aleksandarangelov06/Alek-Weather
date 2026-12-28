import { createElement, lazy, Suspense, useEffect, useState } from 'react'
import { ChevronDown, Maximize2, Radar } from 'lucide-react'
import { alertElsewhere, alertEnd, alertUntil } from '../utils/alertTime'
import { alertSections } from '../utils/alertSections'
import { resolveStyle } from '../utils/alertStyle'
import { alertParagraphs } from '../utils/alertText'
import { alertSourceName } from '../utils/worldAlerts'
import { preloadAlertMap } from './alertMapChunk'
import { alertIcon } from './alertIcon'
import { AlertMessage, LinkedText } from './AlertText'
import { ChunkBoundary } from './ChunkBoundary'
import { DetailCover } from './DetailCover'

const AlertAreaPreview = lazy(() => import('./AlertAreaPreview').then((m) => ({ default: m.AlertAreaPreview })))

// The map is heavy to start, so it waits for the page to finish sliding in.
const MAP_AFTER_MS = 420

function AreaButton({ alert, location, onMap }) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => { setReady(true); preloadAlertMap() }, MAP_AFTER_MS)
    return () => clearTimeout(t)
  }, [])
  const none = <span className="alert-page-map-none">The map couldn’t load</span>
  return (
    <button type="button" className="alert-page-map" onClick={onMap} aria-label="Open the map of the affected area">
      {ready && (
        <ChunkBoundary fallback={() => none}>
          <Suspense fallback={null}><AlertAreaPreview alert={alert} location={location} /></Suspense>
        </ChunkBoundary>
      )}
      <span className="alert-page-map-open" aria-hidden="true"><Maximize2 size={16} /></span>
    </button>
  )
}

function Part({ title, paragraphs }) {
  if (!paragraphs?.length) return null
  return (
    <section className="alert-page-part">
      <h3>{title}</h3>
      {paragraphs.map((p, i) => <p key={i} className="alert-page-text"><LinkedText text={p} /></p>)}
    </section>
  )
}

/** A weather alert as a page of its own, on phones. */
export function AlertPage({ alert, location, timezone, closing, onClose, onMap, onStormCenter }) {
  const [full, setFull] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(id)
  }, [])

  const props = alert.properties
  const endIso = alertEnd(props)
  const until = alertUntil(endIso, timezone, now, props.onset ?? props.effective) ?? 'Until further notice'
  const areas = (props.areaDesc ?? '').split(';').map((x) => x.trim()).filter(Boolean)
  const nwsHeadline = props.parameters?.NWSheadline?.[0]?.replace(/^\.+|\.+$/g, '').trim()
  const parts = alertSections(props.description)
  const mapped = !!(alert.geometry || props.affectedZones?.length)
  const office = (props.senderName ?? '').replace(/^NWS\s+/, '')
  const source = alertSourceName(alert)
  const message = <AlertMessage headline={nwsHeadline || props.headline} description={props.description} prefix="alert-page" />

  return (
    <DetailCover
      variant="alert"
      closing={closing}
      title={props.event}
      icon={createElement(alertIcon(props.event), { size: 28, 'aria-hidden': true })}
      iconStyle={{ color: resolveStyle(props).color }}
      onClose={onClose}
      bodyClass="alert-page-body"
    >
      <div className="alert-page-lead" style={{ '--alert-color': resolveStyle(props).color }}>
        <p className="alert-page-until">{until}{alertElsewhere(endIso, timezone) && ' local time'}</p>
        {areas.length > 0 && (
          <p className="alert-page-where">{areas.slice(0, 3).join(', ')}{areas.length > 3 ? ` and ${areas.length - 3} more` : ''}</p>
        )}
        {mapped && <AreaButton key={alert.id} alert={alert} location={location} onMap={onMap} />}
        {onStormCenter && (
          <button type="button" className="alert-page-action" onClick={onStormCenter}>
            <Radar size={18} aria-hidden="true" />
            Open Storm Center
          </button>
        )}
      </div>

      <Part title="What to expect" paragraphs={parts?.expect} />
      <Part title="Impacts" paragraphs={parts?.impacts} />
      {!parts && (props.description || props.headline) && <section className="alert-page-part"><h3>Details</h3>{message}</section>}
      <Part title="What to do" paragraphs={alertParagraphs(props.instruction)} />
      <Part title="More details" paragraphs={parts?.more} />

      <footer className="alert-page-foot">
        {parts && (
          <>
            <button type="button" className="alert-page-full" aria-expanded={full} onClick={() => setFull(!full)}>
              Official message
              <ChevronDown size={18} aria-hidden="true" />
            </button>
            {full && <div className="alert-page-official">{message}</div>}
          </>
        )}
        <p className="alert-page-source">Issued by {[source, office].filter((x, i, all) => x && all.indexOf(x) === i).join(', ') || 'the weather service'}.{mapped && ' Map data from OpenStreetMap.'}</p>
      </footer>
    </DetailCover>
  )
}
