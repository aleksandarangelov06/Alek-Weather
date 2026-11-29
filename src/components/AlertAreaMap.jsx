import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { TriangleAlert, X } from 'lucide-react'
import { resolveStyle } from '../utils/alertStyle'
import { loadAlertArea } from '../utils/alertArea'
import { addBasemap } from '../utils/basemap'
import { lockScroll } from '../utils/scrollLock'

const FIT_MAX_ZOOM = 10

function areaSummary(areaDesc) {
  if (!areaDesc) return null
  const parts = areaDesc.split(';').map(s => s.trim()).filter(Boolean)
  if (parts.length <= 3) return parts.join(', ')
  return `${parts.slice(0, 3).join(', ')} +${parts.length - 3} more`
}

export function AlertAreaMap({ alert, location, onClose }) {
  const mapRef  = useRef(null)
  const mapInst = useRef(null)
  const [mapReady, setMapReady] = useState(false)
  // 'loading' → 'drawn' | 'empty' (the alert names no ground) | 'failed'
  const [area, setArea] = useState({ status: 'loading' })

  const props = alert.properties
  const cfg   = resolveStyle(props)

  useEffect(() => {
    const unlock = lockScroll()
    history.pushState({ overlay: 'alertMap' }, '')
    const onPop = () => onClose()
    const onKey = (e) => {
      if (e.key === 'Escape') { history.back(); return }
      if (e.key === 'ArrowUp')   { e.preventDefault(); mapInst.current?.zoomIn() }
      if (e.key === 'ArrowDown') { e.preventDefault(); mapInst.current?.zoomOut() }
    }
    window.addEventListener('popstate', onPop)
    window.addEventListener('keydown', onKey)
    return () => {
      unlock()
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  useEffect(() => {
    if (!mapRef.current || mapInst.current) return
    const map = L.map(mapRef.current, {
      zoomControl: true,
      attributionControl: false,
      keyboard: false,
      center: location ? [location.latitude, location.longitude] : [39.5, -98.35],
      zoom: location ? 7 : 4,
    })
    const removeBasemap = addBasemap(L, map)
    if (location) {
      L.marker([location.latitude, location.longitude], {
        icon: L.divIcon({ className: 'radar-here', iconSize: [12, 12], iconAnchor: [6, 6] }),
        interactive: false, keyboard: false,
      }).addTo(map)
    }
    mapInst.current = map
    setMapReady(true)
    return () => { removeBasemap(); map.remove(); mapInst.current = null; setMapReady(false) }
  }, [location])

  useEffect(() => {
    let cancelled = false
    loadAlertArea(alert)
      .then(res => {
        if (cancelled) return
        setArea(res ? { status: 'drawn', ...res } : { status: 'empty' })
      })
      .catch(() => { if (!cancelled) setArea({ status: 'failed' }) })
    return () => { cancelled = true }
  }, [alert])

  useEffect(() => {
    const map = mapInst.current
    if (!map || !mapReady || area.status !== 'drawn') return
    const layer = L.geoJSON(area.geo, {
      className: 'alert-area-shape',
      interactive: false,
      style: { weight: 2, opacity: 1, fillOpacity: 0.18 },
    }).addTo(map)
    const bounds = layer.getBounds()
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [28, 28], maxZoom: FIT_MAX_ZOOM })
    return () => { map.removeLayer(layer) }
  }, [mapReady, area])

  const summary = areaSummary(props.areaDesc)

  return (
    <div className="alert-map-overlay" style={{ '--alert-color': cfg.color }}>
      <header className="alert-map-bar">
        <TriangleAlert size={18} style={{ color: cfg.color, flexShrink: 0 }} />
        <div className="alert-map-titles">
          <span className="alert-map-event" style={{ color: cfg.color }}>{props.event}</span>
          {summary && <span className="alert-map-area">{summary}</span>}
        </div>
        <button className="alert-close-btn" onClick={() => history.back()} aria-label="Close map">
          <X size={18} />
        </button>
      </header>

      <div className="alert-map-wrap">
        <div ref={mapRef} className="alert-map" />
        {area.status === 'loading' && (
          <p className="alert-map-note">Loading affected area…</p>
        )}
        {area.status === 'empty' && (
          <p className="alert-map-note">This alert doesn’t include a mapped area.</p>
        )}
        {area.status === 'failed' && (
          <p className="alert-map-note">The affected area couldn’t be loaded.</p>
        )}
        {area.status === 'drawn' && area.drawn < area.zones && (
          <p className="alert-map-note">
            Showing {area.drawn} of {area.zones} affected zones
          </p>
        )}
      </div>
    </div>
  )
}
