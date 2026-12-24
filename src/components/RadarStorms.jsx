import { useEffect, useEffectEvent, useState } from 'react'
import { arrowsAt, fetchStormTracks } from '../utils/stormTracks'
import './RadarStorms.css'

const REFRESH_MS = 2 * 60 * 1000
const GAP = 40 // px between two arrows: the stronger storm keeps its own
const SVG = 'http://www.w3.org/2000/svg'
const SHAPE = 'M0 8V-8M-5 -3L0 -8L5 -3' // pointing north, centered on the storm

function arrow() {
  const g = document.createElementNS(SVG, 'g')
  for (let i = 0; i < 2; i++) {
    const path = document.createElementNS(SVG, 'path')
    path.setAttribute('d', SHAPE)
    g.append(path)
  }
  return g
}

/**
 * A small arrow on each strong storm on the frame of `time`, pointing where it's heading.
 * `onShown` is told whether any are in view.
 */
export function RadarStorms({ map, time, onShown }) {
  const [storms, setStorms] = useState([])
  const tell = useEffectEvent((shown) => onShown(shown))

  useEffect(() => {
    let gone = false
    const load = () => {
      if (document.hidden) return
      // Without them the radar still stands; arrowsAt drops the old ones in time.
      fetchStormTracks().then((s) => { if (!gone) setStorms(s) }).catch(() => {})
    }
    load()
    const id = setInterval(load, REFRESH_MS)
    return () => { gone = true; clearInterval(id) }
  }, [])

  useEffect(() => {
    const arrows = arrowsAt(storms, time)
    // Changing place removes the old map just before the new one is handed over.
    if (!arrows.length || !map.getPane('mapPane')) return
    // Above the radar, below the place's own marker (markerPane, 600).
    const pane = map.createPane('storms')
    pane.style.zIndex = '450'
    const svg = pane.appendChild(document.createElementNS(SVG, 'svg'))
    svg.setAttribute('class', 'radar-storms')
    svg.setAttribute('aria-hidden', 'true')
    let drawn = [] // { at, toward, el }

    // A pan carries the pane along. A zoom comes a frame at a time (glideZoom), and each one
    // puts the arrows back on their storms: to the fraction of a pixel, as the radar is, where
    // Leaflet's own markers round and would jitter against it.
    const place = () => {
      const origin = map.getPixelOrigin()
      for (const { at, toward, el } of drawn) {
        const p = map.project(at).subtract(origin)
        el.setAttribute('transform', `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${Math.round(toward)})`)
      }
    }
    // Which storms have room for one, once the map is still.
    const pick = () => {
      const size = map.getSize()
      const had = new Map(drawn.map((d) => [d.at, d]))
      const taken = []
      const next = []
      let shown = false
      for (const { at, toward } of arrows) {
        const p = map.latLngToContainerPoint(at)
        // A screen's width around the view too, for a drag.
        if (p.x < -size.x || p.y < -size.y || p.x > 2 * size.x || p.y > 2 * size.y) continue
        if (taken.some((t) => t.distanceTo(p) < GAP)) continue
        taken.push(p)
        if (p.x > 0 && p.y > 0 && p.x < size.x && p.y < size.y) shown = true
        next.push(had.get(at) ?? { at, toward, el: arrow() })
      }
      drawn = next
      svg.replaceChildren(...drawn.map((d) => d.el))
      place()
      tell(shown)
    }
    pick()
    map.on('zoom viewreset', place)
    map.on('moveend resize', pick)
    return () => {
      map.off('zoom viewreset', place)
      map.off('moveend resize', pick)
      pane.remove()
      delete map._panes.storms
      tell(false)
    }
  }, [map, storms, time])

  return null
}
