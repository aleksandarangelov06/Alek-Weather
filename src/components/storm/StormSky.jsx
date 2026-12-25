import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { loadPlaces, placeKind } from '../../utils/stormPlace'
import { backgroundPlace, useStormBackground } from '../../utils/stormBackground'
import { createStormSky } from './skyPainter'
import './StormSky.css'

const SHOW = import.meta.env.DEV ? new URLSearchParams(location.search).get('scene') : null
const DEV_PLACES = {
  wind: { kind: 'wind' },
  coast: { kind: 'coast', palms: true },
  lighthouse: { kind: 'coast' },
  mountains: { kind: 'mountains', peaks: true },
  city: { kind: 'city' },
  peaks: { kind: 'city', peaks: true },
}

// What kind of country to show: the one picked in Settings, else the place's own, or null for the moment it takes to look up.
function usePlaceKind(lat, lon, scenery) {
  const [places, setPlaces] = useState(null)
  const chosen = backgroundPlace(useStormBackground())
  useEffect(() => {
    let on = true
    // Without the map, open country suits anywhere.
    loadPlaces().catch(() => ({ rows: [], cities: [] })).then((p) => { if (on) setPlaces(p) })
    return () => { on = false }
  }, [])
  return useMemo(() => scenery ?? DEV_PLACES[SHOW] ?? chosen ?? (places && placeKind(places, lat, lon)), [scenery, chosen, places, lat, lon])
}

// How far into the page in front the ground still shows: the fade in StormCenter.css (.sc-under).
const FADE_PX = 420

/**
 * The live backdrop: the country around the place, under the hour's own weather. `animate`
 * off (the reader's choice, or the system's) draws the same picture standing still.
 * `scenery` picks the country itself (see testMode.js). `under` is the part of the page that
 * closes over it, if one does: what's behind that isn't drawn in full.
 */
export function StormSky({ scene, animate, wide, lat, lon, scenery = null, under = null, onShown = null }) {
  const place = usePlaceKind(lat, lon, scenery)
  const root = useRef(null)
  const painter = useRef(null)
  const latest = useRef({ scene, animate })
  const [plain, setPlain] = useState(false)
  const shown = useEffectEvent(() => onShown?.())

  useEffect(() => {
    if (!place) return
    const el = root.current
    // New canvases each time: one whose drawing context was let go can't be drawn on again.
    const [sky, front] = [0, 1].map(() => el.appendChild(document.createElement('canvas')))
    const p = createStormSky({ sky, front, horizon: wide ? 0.43 : 0.42, wide, place, coveredFrom: () => { const el = under?.current; return el ? el.getBoundingClientRect().top + FADE_PX : undefined }, onSky: (drawn) => setPlain(!drawn), onShown: () => shown() })
    painter.current = p
    p.set(latest.current.scene, true)
    const run = () => {
      if (latest.current.animate && !document.hidden) p.start()
      else p.stop()
    }
    const ro = new ResizeObserver(() => {
      p.resize(el.clientWidth, el.clientHeight)
      if (!latest.current.animate) p.still()
    })
    ro.observe(el)
    document.addEventListener('visibilitychange', run)
    if (under) document.addEventListener('scroll', p.moved, { capture: true, passive: true })
    run()
    return () => {
      document.removeEventListener('visibilitychange', run)
      document.removeEventListener('scroll', p.moved, { capture: true })
      ro.disconnect()
      p.dispose()
      sky.remove()
      front.remove()
      painter.current = null
    }
  }, [wide, place, under])

  useEffect(() => {
    latest.current = { scene, animate }
    const p = painter.current
    if (!p) return
    p.set(scene)
    if (animate && !document.hidden) p.start()
    else { p.stop(); if (!animate) p.still() }
  }, [scene, animate])

  return <div ref={root} className={`sc-sky${plain ? ' is-plain' : ''}${wide ? ' is-wide' : ''}`} data-night={scene.day < 0.4 || undefined} />
}
