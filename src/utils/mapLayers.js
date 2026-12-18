// The extra layers on the Home map: national alerts, SPC outlooks and the
// NEXRAD sites. Each is free and needs no key.
import L from 'leaflet'
import { fetchWithin } from './fetchTimeout'

const LIST_TIMEOUT_MS = 10000

// Memoised for a while; a failure isn't kept, so the next call tries again.
function cached(ms) {
  const hits = new Map()
  return (key, load) => {
    const hit = hits.get(key)
    if (hit && Date.now() - hit.at < ms) return hit.promise
    const promise = load().catch((e) => { hits.delete(key); throw e })
    hits.set(key, { at: Date.now(), promise })
    return promise
  }
}

// ---- Alerts --------------------------------------------------------------

// NOAA's map of every active watch, warning and advisory, in the NWS's own colors.
export const ALERTS_MAP_URL =
  'https://mapservices.weather.noaa.gov/eventdriven/rest/services/WWA/watch_warn_adv/MapServer'
const NWS_ALERTS = 'https://api.weather.gov/alerts/active'
const ALERT_REFRESH_MS = 5 * 60 * 1000

const alertCache = cached(ALERT_REFRESH_MS)

// How many alerts are out across the country.
export function fetchAlertCount() {
  return alertCache('count', () =>
    fetchWithin(`${NWS_ALERTS}/count`, LIST_TIMEOUT_MS, { headers: { Accept: 'application/geo+json' } })
      .then((r) => { if (!r.ok) throw new Error(`alerts ${r.status}`); return r.json() })
      .then((d) => d.total ?? null))
}

// The alerts in effect at one spot (the NWS takes at most 4 decimals).
export function fetchAlertsAt(lat, lon) {
  const at = `${lat.toFixed(4)},${lon.toFixed(4)}`
  return alertCache(`at:${at}`, () =>
    fetchWithin(`${NWS_ALERTS}?status=actual&point=${at}`, LIST_TIMEOUT_MS, { headers: { Accept: 'application/geo+json' } })
      .then((r) => { if (!r.ok) throw new Error(`alerts ${r.status}`); return r.json() })
      .then((d) => d.features ?? []))
}

// An ArcGIS MapServer drawn as one picture of the view, fetched again after
// each pan or zoom, and every `refreshMs` for fresh data. The new picture
// replaces the old only once it has loaded, so the layer never blinks out.
export class ExportImageLayer {
  constructor(url, { pane = 'overlayPane', opacity = 1, refreshMs = 0, params = {} } = {}) {
    this.url = url
    this.opts = { pane, opacity, refreshMs, params }
    this._map = null
    this._overlay = null
    this._token = 0
    this._timer = 0
    this._redraw = this._redraw.bind(this)
  }

  addTo(map) {
    this._map = map
    map.on('moveend', this._redraw)
    this._redraw()
    if (this.opts.refreshMs) this._timer = setInterval(this._redraw, this.opts.refreshMs)
    return this
  }

  remove() {
    this._map?.off('moveend', this._redraw)
    clearInterval(this._timer)
    this._token++
    this._overlay?.remove()
    this._overlay = null
    this._map = null
  }

  setOpacity(v) {
    this.opts.opacity = v
    this._overlay?.setOpacity(v)
  }

  _redraw() {
    const map = this._map
    if (!map) return
    const bounds = map.getBounds()
    const size = map.getSize()
    if (!size.x || !size.y) return
    // Sharp on high-density screens, within the server's 4096px limit.
    const scale = Math.max(1, Math.min(window.devicePixelRatio || 1, 4096 / size.x, 4096 / size.y))
    const sw = L.CRS.EPSG3857.project(bounds.getSouthWest())
    const ne = L.CRS.EPSG3857.project(bounds.getNorthEast())
    const { refreshMs, params } = this.opts
    const q = new URLSearchParams({
      bbox: `${sw.x},${sw.y},${ne.x},${ne.y}`,
      bboxSR: '3857',
      imageSR: '3857',
      size: `${Math.round(size.x * scale)},${Math.round(size.y * scale)}`,
      dpi: String(Math.round(96 * scale)),
      format: 'png32',
      transparent: 'true',
      f: 'image',
      ...params,
    })
    // Changes only when fresh data is due, so the browser's cache serves the rest.
    if (refreshMs) q.set('_', String(Math.floor(Date.now() / refreshMs)))
    const src = `${this.url}/export?${q}`
    const token = ++this._token
    const img = new Image()
    img.onload = () => {
      if (token !== this._token || this._map !== map) return
      const next = L.imageOverlay(src, bounds, { pane: this.opts.pane, opacity: this.opts.opacity, interactive: false })
      next.addTo(map)
      this._overlay?.remove()
      this._overlay = next
    }
    img.src = src
  }
}

// The map's alert areas, one feature per area, with the alert's name in prod_type.
const ALERT_AREAS = `${ALERTS_MAP_URL}/1`
const colorCache = cached(24 * 60 * 60 * 1000)

// The fill the map draws each alert type in, read from the service's own style.
export function fetchAlertColors() {
  return colorCache('colors', () =>
    fetchWithin(`${ALERT_AREAS}?f=json`, LIST_TIMEOUT_MS)
      .then((r) => { if (!r.ok) throw new Error(`alert styles ${r.status}`); return r.json() })
      .then((d) => {
        const infos = d.drawingInfo?.renderer?.uniqueValueInfos
        if (!Array.isArray(infos)) throw new Error('alert styles missing')
        const colors = new Map()
        for (const u of infos) {
          const c = u.symbol?.color
          if (Array.isArray(c)) colors.set(u.value, `rgb(${c[0]}, ${c[1]}, ${c[2]})`)
        }
        return colors
      }))
}

// Warnings first, then watches, advisories and the rest.
const ALERT_RANK = [/warning$/i, /watch$/i, /advisory$/i]
const alertRank = (name) => {
  const i = ALERT_RANK.findIndex((re) => re.test(name))
  return i < 0 ? ALERT_RANK.length : i
}

// The alert types with an area in the given bounds, most serious first, each
// with its map color and how many areas it covers there.
export function fetchAlertTypesIn(bounds) {
  const r = (v) => v.toFixed(2)
  const box = [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()].map(r).join(',')
  return alertCache(`in:${box}`, () => {
    const q = new URLSearchParams({
      where: '1=1',
      geometry: box,
      geometryType: 'esriGeometryEnvelope',
      inSR: '4326',
      spatialRel: 'esriSpatialRelIntersects',
      groupByFieldsForStatistics: 'prod_type',
      outStatistics: JSON.stringify([{ statisticType: 'count', onStatisticField: 'objectid', outStatisticFieldName: 'n' }]),
      f: 'json',
    })
    return Promise.all([
      fetchWithin(`${ALERT_AREAS}/query?${q}`, LIST_TIMEOUT_MS)
        .then((res) => { if (!res.ok) throw new Error(`alert types ${res.status}`); return res.json() })
        .then((d) => { if (d.error) throw new Error('alert types query'); return d.features ?? [] }),
      fetchAlertColors(),
    ]).then(([features, colors]) => features
      .map((f) => ({ name: f.attributes?.prod_type, n: Number(f.attributes?.n) || 0 }))
      .filter((t) => t.name)
      .map((t) => ({ ...t, color: colors.get(t.name) ?? '#c0c0c0' }))
      .sort((a, b) => alertRank(a.name) - alertRank(b.name) || b.n - a.n || a.name.localeCompare(b.name)))
  })
}

export function alertsMapLayer(pane) {
  return new ExportImageLayer(ALERTS_MAP_URL, { pane, opacity: 0.55, refreshMs: ALERT_REFRESH_MS })
}

// ---- SPC convective outlooks ---------------------------------------------

const OUTLOOK_URL = (day) => `https://www.spc.noaa.gov/products/outlook/day${day}otlk_cat.lyr.geojson`
const outlookCache = cached(10 * 60 * 1000)

export function fetchOutlook(day) {
  return outlookCache(day, () =>
    fetchWithin(OUTLOOK_URL(day), LIST_TIMEOUT_MS)
      .then((r) => { if (!r.ok) throw new Error(`outlook ${r.status}`); return r.json() }))
}

// The categories, lowest to highest, in SPC's colors, for the legend.
export const OUTLOOK_LEVELS = [
  { id: 'TSTM', name: 'Thunder',  fill: '#C1E9C1' },
  { id: 'MRGL', name: 'Marginal', fill: '#66A366' },
  { id: 'SLGT', name: 'Slight',   fill: '#FFE066' },
  { id: 'ENH',  name: 'Enhanced', fill: '#FFA366' },
  { id: 'MDT',  name: 'Moderate', fill: '#E06666' },
  { id: 'HIGH', name: 'High',     fill: '#EE99EE' },
]

export function outlookLayer(geojson, pane) {
  return L.geoJSON(geojson, {
    pane,
    style: (f) => ({
      color: f.properties?.stroke ?? '#555',
      weight: 1.5,
      fillColor: f.properties?.fill ?? '#888',
      fillOpacity: 0.38,
      opacity: 0.9,
    }),
    onEachFeature: (f, layer) => {
      const label = f.properties?.LABEL2
      if (label) layer.bindTooltip(label, { sticky: true, className: 'wm-tip', direction: 'top', offset: [0, -8] })
    },
  })
}

// ---- NEXRAD sites --------------------------------------------------------

const SITES_URL = 'https://mesonet.agron.iastate.edu/geojson/network/NEXRAD.geojson'
const sitesCache = cached(24 * 60 * 60 * 1000)

// ICAO prefix: P for Alaska, Hawaii and Guam, T for Puerto Rico, K elsewhere.
const icao = (id, state) =>
  `${state === 'AK' || state === 'HI' || state === 'GU' ? 'P' : state === 'PR' ? 'T' : 'K'}${id}`

export function fetchRadarSites() {
  return sitesCache('nexrad', () =>
    fetchWithin(SITES_URL, LIST_TIMEOUT_MS)
      .then((r) => { if (!r.ok) throw new Error(`sites ${r.status}`); return r.json() })
      .then((d) => (d.features ?? [])
        .filter((f) => f.properties?.online !== false && Array.isArray(f.geometry?.coordinates))
        .filter((f) => ['US', 'PR', 'GU'].includes(f.properties.country ?? 'US'))
        .map((f) => ({
          id: f.properties.sid ?? f.id,
          label: icao(f.properties.sid ?? f.id, f.properties.state),
          name: [f.properties.sname, f.properties.state].filter(Boolean).join(', '),
          lat: f.geometry.coordinates[1],
          lon: f.geometry.coordinates[0],
        }))))
}
