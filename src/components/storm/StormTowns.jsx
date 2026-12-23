import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { addBasemap } from '../../utils/basemap'
import { loadAlertArea } from '../../utils/alertArea'
import { fetchTownTotals, sampleTownTotals } from '../../utils/townTotals'

// The first zoom whose map data has the smaller towns in it, not only the big cities.
const ZOOM = 8
const CLOSEST = 11
const MAX_TOWNS = 10
// Room each label needs, in px, so none overlap.
const GAP_X = 92
const GAP_Y = 46
const EDGE_X = 32
const EDGE_Y = 30
// The basemap's own names and road shields, which ours replace.
const HIDDEN = new Set(['place', 'transportation_name'])

function hideNames(gl) {
  for (const l of gl.getStyle()?.layers ?? []) {
    if (l.type === 'symbol' && HIDDEN.has(l['source-layer']) && gl.getLayoutProperty(l.id, 'visibility') !== 'none') {
      gl.setLayoutProperty(l.id, 'visibility', 'none')
    }
  }
}

// The biggest towns in view, spread out, read from the basemap's own data.
function townsInView(gl, map, home) {
  const source = Object.entries(gl.getStyle()?.sources ?? {}).find(([, s]) => s.type === 'vector')?.[0]
  if (!source) return []
  const size = map.getSize()
  const found = new Map()
  for (const f of gl.querySourceFeatures(source, { sourceLayer: 'place' })) {
    const { class: size_, rank, name } = f.properties
    if (!/^(city|town|village)$/.test(size_) || f.geometry.type !== 'Point') continue
    const label = f.properties['name:en'] ?? f.properties.name_en ?? name
    if (!label || label === home.name || found.has(label)) continue
    const [longitude, latitude] = f.geometry.coordinates
    found.set(label, { name: label, latitude, longitude, order: (size_ === 'city' ? 0 : size_ === 'town' ? 100 : 200) + (rank ?? 50) })
  }
  const taken = [map.latLngToContainerPoint([home.latitude, home.longitude])]
  const out = []
  for (const t of [...found.values()].sort((a, b) => a.order - b.order)) {
    const p = map.latLngToContainerPoint([t.latitude, t.longitude])
    const edge = Math.max(EDGE_X, t.name.length * 4 + 6) // half a long name's width
    if (p.x < edge || p.x > size.x - edge || p.y < EDGE_Y || p.y > size.y - EDGE_Y) continue
    if (taken.some((q) => Math.abs(q.x - p.x) < GAP_X && Math.abs(q.y - p.y) < GAP_Y)) continue
    taken.push(p)
    out.push(t)
    if (out.length >= MAX_TOWNS) break
  }
  return out
}

// Home in the middle, as close in as shows the whole of the alert's area: one the size of a
// city would otherwise be hidden under home's own label.
function frame(map, [lat, lon], area) {
  let zoom = ZOOM
  if (area?.isValid()) {
    const up = Math.max(Math.abs(area.getNorth() - lat), Math.abs(area.getSouth() - lat))
    const out = Math.max(Math.abs(area.getEast() - lon), Math.abs(area.getWest() - lon))
    const fits = map.getBoundsZoom([[lat - up, lon - out], [lat + up, lon + out]])
    if (Number.isFinite(fits)) zoom = Math.min(CLOSEST, Math.max(ZOOM, Math.floor(fits)))
  }
  map.setView([lat, lon], zoom, { animate: false })
}

function label(name, value, home) {
  const el = document.createElement('span')
  const b = document.createElement('b')
  b.textContent = value
  const s = document.createElement('span')
  s.textContent = name
  el.append(b, s)
  return L.divIcon({ className: `sc-town${home ? ' sc-town--home' : ''}`, html: el, iconSize: [0, 0] })
}

// Small arrows over the map, as on a radar with its storm tracks, clear of every label.
const ARROW_GAP = 62

function arrowSpots(map, places) {
  const size = map.getSize()
  const at = places.map((p) => ({ ...p, point: map.latLngToContainerPoint([p.latitude, p.longitude]) }))
  const spots = []
  for (let row = 0, y = ARROW_GAP / 2; y < size.y; y += ARROW_GAP, row++) {
    for (let x = ARROW_GAP * (row % 2 ? 0.95 : 0.45); x < size.x - 12; x += ARROW_GAP) {
      if (at.some((p) => Math.abs(p.point.x - x) < 46 && Math.abs(p.point.y - y) < 32)) continue
      const near = at.filter((p) => p.toward != null)
        .sort((a, b) => Math.hypot(a.point.x - x, a.point.y - y) - Math.hypot(b.point.x - x, b.point.y - y))[0]
      if (near) spots.push({ at: map.containerPointToLatLng([x, y]), toward: near.toward })
    }
  }
  return spots
}

function arrow(toward) {
  const el = document.createElement('i')
  el.style.rotate = `${Math.round(toward)}deg`
  return L.divIcon({ className: 'sc-arrow', html: el, iconSize: [0, 0] })
}

/**
 * A still map of what the storm brings to each town: the alert's area in pink, amounts by
 * name. It doesn't pan, so a finger on it scrolls the page. `sample` is home's amount when
 * the storm is made up, which the towns' are then made up from. `onArea` is told whether
 * there's an area on it. `nws` when home's amounts are the National Weather Service's.
 */
export function StormTowns({ location, brief, homeValue, format, sample = null, onArea, nws = false }) {
  const el = useRef(null)
  const area = useRef(null) // the alert's, as bounds
  const [base, setBase] = useState(null) // { map, gl }
  const [towns, setTowns] = useState([])
  const [values, setValues] = useState(null)
  const [failed, setFailed] = useState(false)
  const { latitude, longitude, name } = location
  const { alert, kind } = brief
  const { start, finish: end } = brief

  useEffect(() => {
    const map = L.map(el.current, {
      center: [latitude, longitude], zoom: ZOOM, attributionControl: false, zoomControl: false, keyboard: false,
      dragging: false, touchZoom: false, doubleClickZoom: false, scrollWheelZoom: false, boxZoom: false,
    })
    let gone = false
    const removeBasemap = addBasemap(L, map, (layer) => {
      const gl = layer.getMaplibreMap()
      const read = () => {
        if (gone) return
        hideNames(gl)
        setTowns((had) => {
          const next = townsInView(gl, map, { latitude, longitude, name })
          return next.length && next.map((t) => t.name).join() !== had.map((t) => t.name).join() ? next : had
        })
      }
      gl.on('styledata', () => { if (!gone && gl.isStyleLoaded()) hideNames(gl) })
      gl.on('idle', read)
      if (gl.loaded()) read()
    })
    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false })
      frame(map, [latitude, longitude], area.current)
    })
    ro.observe(el.current)
    setBase(map)
    return () => { gone = true; ro.disconnect(); removeBasemap(); map.remove(); setBase(null); setTowns([]) }
  }, [latitude, longitude, name])

  useEffect(() => {
    if (!base || !alert) return
    let layer = null
    let gone = false
    loadAlertArea(alert).then((res) => {
      if (gone || !res) return
      layer = L.geoJSON(res.geo, { className: 'sc-map-area', interactive: false, style: { stroke: false, fillOpacity: 1 } }).addTo(base)
      area.current = layer.getBounds()
      frame(base, [latitude, longitude], area.current)
      onArea?.(true)
    }).catch(() => { /* the amounts still stand without it */ })
    return () => { gone = true; layer?.remove(); area.current = null; onArea?.(false) }
  }, [base, alert?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!towns.length) return
    let gone = false
    const totals = sample != null ? sampleTownTotals(towns, sample) : fetchTownTotals(towns, { kind, start, end, nws })
    totals.then(
      (v) => { if (!gone) { setValues({ towns, v }); setFailed(false) } },
      () => { if (!gone) setFailed(true) },
    )
    return () => { gone = true }
  }, [towns, kind, start, end, sample, nws])

  const shown = values?.towns === towns ? values.v : null
  const texts = towns.map((_, i) => (shown ? format(shown[i].value) : ''))
  const signature = texts.join('|')
  useEffect(() => {
    if (!base) return
    const group = L.layerGroup().addTo(base)
    const add = (t, text, home) => L.marker([t.latitude, t.longitude], { icon: label(t.name, text, home), interactive: false, keyboard: false }).addTo(group)
    towns.forEach((t, i) => add(t, signature.split('|')[i], false))
    add({ latitude, longitude, name }, homeValue, true)
    return () => { group.remove() }
  }, [base, towns, signature, homeValue, latitude, longitude, name])

  useEffect(() => {
    if (!base || !shown) return
    const group = L.layerGroup().addTo(base)
    const draw = () => {
      group.clearLayers()
      const places = [...towns.map((t, i) => ({ ...t, toward: shown[i].toward })), { latitude, longitude, toward: null }]
      for (const s of arrowSpots(base, places)) {
        L.marker(s.at, { icon: arrow(s.toward), interactive: false, keyboard: false, zIndexOffset: -1000 }).addTo(group)
      }
    }
    draw()
    base.on('resize zoomend', draw)
    return () => { base.off('resize zoomend', draw); group.remove() }
  }, [base, towns, shown, latitude, longitude])

  const summary = shown
    ? `${name} ${homeValue}. ${towns.map((t, i) => `${t.name} ${texts[i]}`).join('. ')}.`
    : `Map around ${name}`
  return (
    <>
      <div className="sc-towns-frame">
        <div ref={el} className="sc-towns" role="img" aria-label={summary} />
      </div>
      {failed && !shown && <p className="sc-fine" role="status">Amounts for nearby towns couldn’t load.</p>}
    </>
  )
}
