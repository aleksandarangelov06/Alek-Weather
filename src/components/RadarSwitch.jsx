import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { RadioTower, X } from 'lucide-react'
import { fetchRadarSites } from '../utils/mapLayers'
import { betterRadar, nearestSite } from '../utils/radarCoverage'
import { haptic } from '../utils/haptics'
import './RadarSwitch.css'

const GAP = 10

/**
 * Offers another radar once the map is moved past the one on show. `shownSite` or `mosaic` says
 * which that is (neither while it loads). `home` is the place whose nearest station Automatic
 * uses, or null when Settings has another source. `onPick` gets a station, WORLD_RADAR, or null
 * for back to automatic.
 */
export function RadarSwitch({ map, shownSite, mosaic, home, onPick }) {
  const [sites, setSites] = useState([])
  const [spot, setSpot] = useState(null)
  const [closed, setClosed] = useState(false)

  // Where the map is, once it has stopped. The stations are asked for again if they didn't load.
  useEffect(() => {
    let gone = false
    const look = () => {
      const c = map.getCenter().wrap()
      setSpot({ lat: c.lat, lon: c.lng })
      fetchRadarSites().then((list) => { if (!gone) setSites(list) }).catch(() => { /* next move */ })
    }
    look()
    map.on('moveend', look)
    return () => {
      gone = true
      map.off('moveend', look)
    }
  }, [map])

  const shown = shownSite ? { site: shownSite } : mosaic ? { mosaic } : null
  const offer = spot ? betterRadar(shown, sites, spot) : null
  // Closed, it stays away until the map has been back in range.
  if (closed && shown && !offer) setClosed(false)
  if (!offer || closed) return null

  const now = sites.find((s) => s.id === shownSite)
  const back = !!home && offer.id != null && nearestSite(sites, home)?.site.id === offer.id
  const pick = () => { haptic(); onPick(back ? null : offer) }
  return (
    <SwitchCard
      title={now ? `Out of ${now.label}’s range` : 'No US radar here'}
      note={offer.world ? 'The world radar may cover this area' : `${offer.label} is closer: ${offer.name}`}
      action={offer.world ? 'Use world radar' : back ? `Back to ${offer.label}` : `Switch to ${offer.label}`}
      onAction={pick}
      onClose={() => setClosed(true)}
    />
  )
}

/** Over a forecast frame, where the forecast has nothing to draw. */
export function ForecastGap({ onObserved }) {
  const [closed, setClosed] = useState(false)
  if (closed) return null
  return (
    <SwitchCard
      title="No forecast here"
      note="The radar forecast covers the US and nearby areas"
      action="Show observed"
      closeLabel="Close"
      onAction={() => { haptic(); onObserved() }}
      onClose={() => setClosed(true)}
    />
  )
}

function SwitchCard({ title, note, action, closeLabel = 'Keep this radar', onAction, onClose }) {
  const ref = useRef(null)

  // Just above the player, whatever its height and wherever it's centered.
  useLayoutEffect(() => {
    const el = ref.current
    const box = el.offsetParent
    const player = box?.querySelector('.radar-controls')
    if (!player) return
    const place = () => {
      // On the phone the location button floats over the player's corner: above that too.
      const locate = player.querySelector('.radar-locate-btn')
      const top = player.offsetTop + Math.min(0, locate?.offsetTop ?? 0)
      el.style.bottom = `${box.clientHeight - top + GAP}px`
      el.style.left = `${player.offsetLeft + player.offsetWidth / 2}px`
      el.style.maxWidth = `${player.offsetWidth}px`
    }
    place()
    const ro = new ResizeObserver(place)
    ro.observe(box)
    ro.observe(player)
    player.addEventListener('transitionend', place)
    return () => {
      ro.disconnect()
      player.removeEventListener('transitionend', place)
    }
  }, [])

  return (
    <div className="aw-glass radar-switch" ref={ref} data-map-keys="off">
      <RadioTower size={20} className="radar-switch-icon" aria-hidden="true" />
      <div className="radar-switch-text" role="status">
        <b>{title}</b>
        <span>{note}</span>
      </div>
      <button type="button" className="radar-switch-go" onClick={onAction}>{action}</button>
      <button type="button" className="radar-switch-x" onClick={onClose} aria-label={closeLabel} title={closeLabel}>
        <X size={16} />
      </button>
    </div>
  )
}
