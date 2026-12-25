import { useEffect, useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import { fetchRadarSites } from '../utils/mapLayers'
import { inMrmsDomain } from '../utils/mrms'
import { nearestSite, sitesNear } from '../utils/radarCoverage'
import { haptic } from '../utils/haptics'
import './RadarPicker.css'

const SOURCES = [
  { id: 'auto', label: 'Automatic' },
  { id: 'mrms', label: 'National radar' },
  { id: 'rainviewer', label: 'World radar' },
]
const STATIONS = 3

/**
 * The phone's radar sheet: the source, kept in Settings, and the stations near the map's center,
 * used until the radar is closed. `site` is the station picked, `world` the world radar taken
 * from a prompt.
 */
export function RadarPicker({ map, home, source, site, world, onSource, onSite, closing, onClose }) {
  const [state, setState] = useState({ sites: [], failed: false, loading: true })
  const [tries, setTries] = useState(0)
  const [spot] = useState(() => {
    const c = map.getCenter().wrap()
    return { lat: c.lat, lon: c.lng }
  })
  const closeRef = useRef(null)

  useEffect(() => { closeRef.current?.focus({ preventScroll: true }) }, [])
  useEffect(() => {
    let gone = false
    fetchRadarSites()
      .then((sites) => { if (!gone) setState({ sites, failed: false, loading: false }) })
      .catch(() => { if (!gone) setState({ sites: [], failed: true, loading: false }) })
    return () => { gone = true }
  }, [tries])

  const near = sitesNear(state.sites, spot, STATIONS)
  const inUs = inMrmsDomain(home.lat, home.lon)
  const now = site ? null : world ? 'rainviewer' : source
  // Settings can hold the radar to the place's nearest station: that one is ticked.
  const station = site ?? (now === 'nexrad' ? nearestSite(state.sites, home)?.site.id : null)
  const choose = (apply) => () => { haptic(); apply(); onClose() }

  return (
    <div className={`radar-picker${closing ? ' is-closing' : ''}`} data-map-keys="off">
      <button type="button" className="radar-picker-scrim" onClick={onClose} aria-label="Close" tabIndex={-1} />
      <section className={`radar-picker-sheet${closing ? ' closing' : ''}`} role="dialog" aria-modal="true" aria-label="Choose a radar">
        <header>
          <h2>Radar</h2>
          <button ref={closeRef} type="button" className="radar-picker-x" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        <div className="radar-picker-body">
          {inUs ? SOURCES.map((s) => (
            <Row key={s.id} on={now === s.id} label={s.label} onClick={choose(() => onSource(s.id))} />
          )) : (
            <p className="radar-picker-note">This place uses the world radar.</p>
          )}

          <hr />
          {near.map(({ site: s }) => (
            <Row
              key={s.id}
              on={station === s.id}
              label={s.label}
              note={s.name}
              onClick={choose(() => onSite(site === s.id ? null : s))}
            />
          ))}
          {!near.length && (
            <p className="radar-picker-note" role="status">
              {state.loading ? 'Finding stations'
                : state.failed ? <>Couldn’t load the stations. <button type="button" onClick={() => { setState((v) => ({ ...v, loading: true })); setTries((n) => n + 1) }}>Try again</button></>
                : 'No stations near here'}
            </p>
          )}
        </div>
      </section>
    </div>
  )
}

function Row({ on, label, note, onClick }) {
  return (
    <button type="button" className={`radar-picker-row${on ? ' is-on' : ''}`} aria-pressed={on} onClick={onClick}>
      <span className="radar-picker-text">
        <b>{label}</b>
        {note && <small>{note}</small>}
      </span>
      <Check size={20} className="radar-picker-check" aria-hidden="true" />
    </button>
  )
}
