import { useEffect, useEffectEvent, useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, X } from 'lucide-react'
import L from 'leaflet'
import { WeatherIcon } from './WeatherIcon'
import { loadConditions } from '../hooks/placeConditions'
import { haptic } from '../utils/haptics'
import { placeRegion } from '../utils/location'
import { coordsName, placeAt } from '../utils/placeAt'
import { getWeatherInfo, toTemp } from '../utils/weatherCodes'
import './RadarPlacePick.css'

const HOLD_MS = 500
// A finger is never quite still: this far is a drag, not a hold.
const HOLD_SLOP = 10
const CARD_W = 236

/** Hold a spot on the open radar map (or right-click it) to see what's there and open it. */
export function RadarPlacePick({ map, unit, onOpen }) {
  const [spot, setSpot] = useState(null) // { at: LatLng, n }

  useEffect(() => {
    const el = map.getContainer()
    let timer = 0
    let from = null
    let picked = false // by the press under way: its click is not a tap on the map

    const cancel = () => { clearTimeout(timer); from = null }
    const pick = (x, y) => {
      cancel()
      picked = true
      const box = el.getBoundingClientRect()
      haptic('heavy')
      map.fire('placepick')
      setSpot((s) => ({ at: map.containerPointToLatLng([x - box.left, y - box.top]), n: (s?.n ?? 0) + 1 }))
    }
    const inCard = (e) => !!e.target.closest?.('.leaflet-popup')

    const down = (e) => {
      cancel()
      if (!e.isPrimary) return // a second finger: a pinch
      picked = false
      if (e.button !== 0 || inCard(e)) return
      from = { x: e.clientX, y: e.clientY }
      timer = setTimeout(() => pick(from.x, from.y), HOLD_MS)
    }
    const move = (e) => {
      if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > HOLD_SLOP) cancel()
    }
    // A right-click, or the phone's own long press, which may beat the timer.
    const menu = (e) => {
      if (inCard(e)) return
      e.preventDefault()
      if (!picked) pick(e.clientX, e.clientY)
    }
    const click = (e) => {
      if (!picked || inCard(e)) return
      picked = false
      e.stopImmediatePropagation()
      e.preventDefault()
    }

    el.addEventListener('pointerdown', down)
    el.addEventListener('contextmenu', menu)
    el.addEventListener('click', click, true)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', cancel)
    window.addEventListener('pointercancel', cancel)
    return () => {
      cancel()
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('contextmenu', menu)
      el.removeEventListener('click', click, true)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', cancel)
      window.removeEventListener('pointercancel', cancel)
    }
  }, [map])

  if (!spot) return null
  return (
    <SpotCard
      key={spot.n}
      map={map}
      at={spot.at}
      unit={unit}
      onOpen={onOpen}
      onClose={() => setSpot((s) => (s?.n === spot.n ? null : s))}
    />
  )
}

// Room for the card to stay clear of what floats over the map's edges.
function clearance(map) {
  const box = map.getContainer().getBoundingClientRect()
  const rect = (sel) => document.querySelector(sel)?.getBoundingClientRect()
  const zoom = rect('.radar-expanded .radar-zoom-btns')
  const dock = rect('.wm .wm-dock') ?? rect('.wm .wm-rail')
  const layers = rect('.wm .wm-layers')
  let left = dock?.width ? dock.right - box.left + 12 : 12
  let right = layers?.width ? box.right - layers.left + 12 : 12
  if (box.width - left - right < CARD_W + 40) left = right = 12
  return { topLeft: [left, zoom?.height ? zoom.bottom - box.top + 12 : 80], bottomRight: [right, 12] }
}

function SpotCard({ map, at, unit, onOpen, onClose }) {
  const [host] = useState(() => document.createElement('div'))
  const [place, setPlace] = useState(null)
  const [cond, setCond] = useState(undefined) // null once it couldn't be read
  const { lat, lng } = at.wrap()

  const close = useEffectEvent(onClose)

  useLayoutEffect(() => {
    const pin = L.marker(at, {
      icon: L.divIcon({ className: 'radar-pick-pin', iconSize: [16, 16], iconAnchor: [8, 8] }),
      interactive: false,
      keyboard: false,
    }).addTo(map)
    const pad = clearance(map)
    const popup = L.popup({
      className: 'radar-pick', closeButton: false, minWidth: CARD_W, maxWidth: CARD_W, offset: [0, -6],
      autoPanPaddingTopLeft: pad.topLeft, autoPanPaddingBottomRight: pad.bottomRight,
    }).setLatLng(at).setContent(host).openOn(map)
    const onGone = (e) => { if (e.popup === popup) close() }
    map.on('popupclose', onGone)
    return () => {
      map.off('popupclose', onGone)
      popup.remove()
      pin.remove()
    }
  }, [map, at, host])

  useEffect(() => {
    const ctl = new AbortController()
    ;(async () => {
      const found = await placeAt(lat, lng, ctl.signal)
      if (ctl.signal.aborted) return
      setPlace(found)
      const now = await loadConditions(found, { urgent: true }).catch(() => null)
      if (!ctl.signal.aborted) setCond(now)
    })()
    return () => ctl.abort()
  }, [lat, lng])

  // Escape closes the card, before the radar itself.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      e.stopPropagation()
      close()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const info = cond ? getWeatherInfo(cond.code, !cond.isDay) : null
  const region = place ? placeRegion(place) : ''
  return createPortal(
    <div className="radar-pick-card" role="dialog" aria-label={place?.name ?? 'Picked place'} data-map-keys="off">
      <div className="radar-pick-head">
        <div className="radar-pick-text" aria-live="polite">
          <div className="radar-pick-name">{place?.name ?? 'Finding this place'}</div>
          <div className="radar-pick-region">{region || coordsName(lat, lng)}</div>
        </div>
        <button type="button" className="radar-pick-x" onClick={onClose} aria-label="Close"><X size={16} /></button>
      </div>
      <div className="radar-pick-now">
        {info ? (
          <>
            <span className="radar-pick-icon"><WeatherIcon id={info.icon} /></span>
            <span className="radar-pick-temp">{toTemp(cond.temp, unit)}°</span>
            <span className="radar-pick-cond">{info.label}</span>
          </>
        ) : (
          <span className="radar-pick-cond">{cond === null ? 'Couldn’t get the weather here' : 'Checking the weather'}</span>
        )}
      </div>
      <button type="button" className="radar-pick-open" disabled={!place} onClick={() => onOpen(place)}>
        Open forecast
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </div>,
    host,
  )
}
