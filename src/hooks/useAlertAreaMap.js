import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { loadAlertArea } from '../utils/alertArea'
import { addBasemap } from '../utils/basemap'

const FIT_MAX_ZOOM = 10
const STILL = { dragging: false, touchZoom: false, doubleClickZoom: false, scrollWheelZoom: false, boxZoom: false }

/**
 * A map of the ground an alert covers, for the element given `ref`. `still` makes it a picture:
 * no controls or gestures. `area.status`: 'loading', then 'drawn', 'empty' (the alert names no
 * ground) or 'failed'.
 */
export function useAlertAreaMap({ alert, location, still = false }) {
  const ref = useRef(null)
  const mapInst = useRef(null)
  const [mapReady, setMapReady] = useState(false)
  const [area, setArea] = useState({ status: 'loading' })

  useEffect(() => {
    if (!ref.current || mapInst.current) return
    const map = L.map(ref.current, {
      zoomControl: false,
      ...(still && STILL),
      attributionControl: false,
      keyboard: false,
      center: location ? [location.latitude, location.longitude] : [39.5, -98.35],
      zoom: location ? 7 : 4,
    })
    if (!still) L.control.zoom({ position: 'topright' }).addTo(map)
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
  }, [location, still])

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
    // Clear of the button above and the panel below on the full map.
    const [side, top, foot] = still ? [18, 18, 18] : [28, 84, 170]
    if (bounds.isValid()) map.fitBounds(bounds, { paddingTopLeft: [side, top], paddingBottomRight: [side, foot], maxZoom: FIT_MAX_ZOOM, animate: !still })
    return () => { map.removeLayer(layer) }
  }, [mapReady, area, still])

  return { ref, map: mapInst, area }
}
