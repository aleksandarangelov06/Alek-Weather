// Rough boxes, only consulted when a place carries no country.
const BOXES = {
  CA: [{ south: 41.6, north: 83.2, west: -141.1, east: -52.5 }],
  NO: [{ south: 57.9, north: 71.3, west: 4.4, east: 31.3 }, { south: 74, north: 81, west: 10, east: 34 }],
  DE: [{ south: 47.2, north: 55.1, west: 5.8, east: 15.1 }],
  // The US with Alaska and Hawaii.
  US: [
    { south: 24, north: 49.5, west: -125, east: -66.5 },
    { south: 51, north: 71.5, west: -179.9, east: -129.9 },
    { south: 18.5, north: 22.5, west: -160.5, east: -154.5 },
  ],
}
const COUNTRY_NAMES = {
  canada: 'CA', norway: 'NO', 'svalbard and jan mayen': 'NO', norge: 'NO', germany: 'DE', deutschland: 'DE',
  'united states': 'US', 'united states of america': 'US', usa: 'US',
}
// The US and the territories NWS issues alerts for.
const NWS_CODES = new Set(['US', 'PR', 'GU', 'VI', 'AS', 'MP', 'UM'])

const inBox = (b, lat, lon) => lat >= b.south && lat <= b.north && lon >= b.west && lon <= b.east

function countryOf(loc) {
  const code = String(loc?.country_code ?? '').trim().toUpperCase()
  // Svalbard has a code of its own, but MET Norway's alerts cover it.
  if (code) return code === 'SJ' ? 'NO' : code
  const name = String(loc?.country ?? '').trim()
  if (name) return name.length === 2 ? name.toUpperCase() : COUNTRY_NAMES[name.toLowerCase()] ?? name
  const { latitude: lat, longitude: lon } = loc ?? {}
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  // The US first: the Canada box takes in the northern states.
  for (const c of ['US', 'DE', 'NO', 'CA']) if (BOXES[c].some((b) => inBox(b, lat, lon))) return c
  return null
}

// Ray casting over one ring of [lon, lat] points.
function inRing(ring, lon, lat) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

// Inside the outer ring and outside every hole.
const inPolygon = (rings, lon, lat) =>
  !!rings?.length && inRing(rings[0], lon, lat) && !rings.slice(1).some((hole) => inRing(hole, lon, lat))

export function coversPoint(geometry, lon, lat) {
  if (geometry?.type === 'Polygon') return inPolygon(geometry.coordinates, lon, lat)
  if (geometry?.type === 'MultiPolygon') return (geometry.coordinates ?? []).some((p) => inPolygon(p, lon, lat))
  return false
}

// "snowfall warning" → "Snowfall Warning".
const titleCase = (s) => String(s ?? '').trim().replace(/\b\p{L}/gu, (c) => c.toUpperCase())

// The NWS-shaped alert, from the parts every source fills in.
function nwsShape({ id, geometry, source, senderName, event, severity, certainty, area, description, instruction, sent, onset, ends }) {
  return {
    id,
    type: 'Feature',
    geometry: geometry ?? null,
    properties: {
      id,
      event,
      severity: severity ?? 'Unknown',
      certainty: certainty ?? 'Unknown',
      status: 'Actual',
      headline: area ? `${event} in effect for ${area}` : event,
      description: description ?? '',
      instruction: instruction || null,
      areaDesc: area ?? '',
      sent: sent ?? null,
      effective: sent ?? null,
      onset: onset ?? null,
      ends: ends ?? null,
      expires: ends ?? null,
      senderName,
      affectedZones: [],
      references: [],
      source,
    },
  }
}

const EC_ALERTS_URL = 'https://api.weather.gc.ca/collections/weather-alerts/items'

const COLOUR_SEVERITY = { red: 'Extreme', orange: 'Severe', yellow: 'Moderate' }
function canadaSeverity(p, event) {
  const byColour = COLOUR_SEVERITY[String(p.risk_colour_en ?? '').toLowerCase()]
  if (byColour) return byColour
  if (/tornado warning/i.test(event)) return 'Extreme'
  if (/severe thunderstorm warning|hurricane warning/i.test(event)) return 'Severe'
  if (p.alert_type === 'warning' || p.alert_type === 'watch') return 'Moderate'
  return 'Minor'
}

const CERTAINTY = { high: 'Likely', moderate: 'Possible', low: 'Unlikely' }

export function fromCanada(f) {
  const p = f?.properties ?? {}
  if (/ended|cancel/i.test(p.status_en ?? '')) return null
  const event = titleCase(p.alert_name_en)
  if (!event) return null
  return nwsShape({
    id: `ec-${f.id}`,
    geometry: f.geometry,
    source: 'eccc',
    senderName: 'Environment Canada',
    event,
    severity: canadaSeverity(p, event),
    certainty: CERTAINTY[String(p.confidence_en ?? '').toLowerCase()],
    area: p.feature_name_en,
    description: p.alert_text_en,
    sent: p.publication_datetime,
    ends: p.event_end_datetime ?? p.expiration_datetime,
  })
}

async function canadaAlerts({ latitude: lat, longitude: lon }, get) {
  const d = 0.01
  const q = new URLSearchParams({
    f: 'json',
    lang: 'en',
    limit: '100',
    bbox: [lon - d, lat - d, lon + d, lat + d].map((v) => v.toFixed(4)).join(','),
  })
  const res = await get(`${EC_ALERTS_URL}?${q}`)
  if (!res.ok) return []
  return ((await res.json()).features ?? [])
    .filter((f) => coversPoint(f.geometry, lon, lat))
    .map(fromCanada)
}

const METNO_ALERTS_URL = 'https://api.met.no/weatherapi/metalerts/2.0/current.json'

// MetAlerts' event codes, as NWS-style names.
const METNO_EVENTS = {
  snow: 'Snowfall', blowingSnow: 'Blowing Snow', ice: 'Icy Roads', wind: 'Wind', gale: 'Gale',
  rain: 'Rainfall', rainFlood: 'Flood', flood: 'Flood', stormSurge: 'Storm Surge', lightning: 'Thunderstorm',
  forestFire: 'Forest Fire Danger', avalanches: 'Avalanche', polarLow: 'Polar Low', icing: 'Ship Icing',
}

export function fromNorway(f) {
  const p = f?.properties ?? {}
  if (p.geographicDomain === 'marine') return null
  const name = METNO_EVENTS[p.event] ?? titleCase(p.eventAwarenessName ?? p.event)
  if (!name) return null
  const colour = String(p.riskMatrixColor ?? p.awareness_level?.split(';')[1] ?? '').trim().toLowerCase()
  const event = `${name} ${colour === 'yellow' ? 'Advisory' : 'Warning'}`
  const [onset, ends] = f.when?.interval ?? []
  return nwsShape({
    id: `metno-${p.id ?? f.id}`,
    geometry: f.geometry,
    source: 'metno',
    senderName: 'MET Norway',
    event,
    severity: p.severity,
    certainty: p.certainty,
    area: p.area,
    // What is coming, then what it may do.
    description: [p.description, p.consequences].map((s) => String(s ?? '').trim()).filter(Boolean).join('\n\n'),
    instruction: String(p.instruction ?? '').trim(),
    onset,
    ends: p.eventEndingTime ?? ends,
  })
}

async function norwayAlerts({ latitude: lat, longitude: lon }, get) {
  const q = new URLSearchParams({ lat: lat.toFixed(4), lon: lon.toFixed(4), lang: 'en' })
  const res = await get(`${METNO_ALERTS_URL}?${q}`)
  if (!res.ok) return []
  return ((await res.json()).features ?? [])
    .filter((f) => !f.geometry || coversPoint(f.geometry, lon, lat))
    .map(fromNorway)
}

const DWD_WFS_URL = 'https://maps.dwd.de/geoserver/dwd/ows'

const DWD_GROUPS = {
  THUNDERSTORM: 'Thunderstorm', WIND: 'Wind', TORNADO: 'Tornado', RAIN: 'Rainfall', HAIL: 'Hail',
  SNOWFALL: 'Snowfall', SNOWDRIFT: 'Blowing Snow', FOG: 'Fog', FROST: 'Frost', GLAZE: 'Icy Roads',
  THAW: 'Thaw', POWERLINEVIBRATION: 'Power Line Icing', UV: 'UV', HEAT: 'Heat',
}

export function fromGermany(f) {
  const p = f?.properties ?? {}
  if (p.MSGTYPE === 'Cancel' || p.STATUS === 'Test' || /^TEST/i.test(p.EVENT ?? '')) return null
  // An early notice that severe weather may come: a watch, in the NWS's words.
  const early = /^VORABINFORMATION/i.test(p.EVENT ?? '')
  const group = String(p.EC_GROUP ?? '').split(';')[0].trim().toUpperCase()
  const code = Number(p.EC_II)
  let name = DWD_GROUPS[group] ?? titleCase(String(p.EVENT ?? '').toLowerCase())
  if (!name) return null
  if (group === 'GLAZE' && code >= 85 && code <= 87) name = 'Freezing Rain'
  const severity = p.SEVERITY ?? 'Unknown'
  if (name === 'Thunderstorm' && (severity === 'Severe' || severity === 'Extreme')) name = 'Severe Thunderstorm'
  if (name === 'Wind' && severity === 'Extreme') name = 'Extreme Wind'
  const event = `${name} ${early ? 'Watch' : severity === 'Minor' ? 'Advisory' : 'Warning'}`
  const names = String(p.PARAMETERNAME ?? '').split(';')
  const values = String(p.PARAMETERVALUE ?? '').split(';')
  const figures = names.map((n, i) => (n.trim() && values[i]?.trim() ? `${n.trim()}: ${values[i].trim()}` : null)).filter(Boolean)
  return nwsShape({
    id: `dwd-${p.IDENTIFIER ?? f.id}-${p.WARNCELLID ?? ''}`,
    geometry: f.geometry,
    source: 'dwd',
    senderName: 'Deutscher Wetterdienst',
    event,
    severity: early ? 'Moderate' : severity,
    certainty: p.CERTAINTY,
    area: p.AREADESC,
    description: [figures.length ? `Forecast: ${figures.join('; ')}.` : '', p.HEADLINE, p.DESCRIPTION]
      .map((s) => String(s ?? '').trim()).filter(Boolean).join('\n\n'),
    instruction: String(p.INSTRUCTION ?? '').trim(),
    sent: p.SENT,
    onset: p.ONSET,
    ends: p.EXPIRES,
  })
}

async function germanyAlerts({ latitude: lat, longitude: lon }, get) {
  // The layer's own axis order for the point: latitude first.
  const q = new URLSearchParams({
    service: 'WFS',
    version: '2.0.0',
    request: 'GetFeature',
    typeName: 'dwd:Warnungen_Gemeinden',
    outputFormat: 'application/json',
    CQL_FILTER: `INTERSECTS(THE_GEOM,POINT(${lat.toFixed(4)} ${lon.toFixed(4)}))`,
  })
  const res = await get(`${DWD_WFS_URL}?${q}`)
  if (!res.ok) return []
  return ((await res.json()).features ?? []).map(fromGermany)
}

const SOURCES = { CA: canadaAlerts, NO: norwayAlerts, DE: germanyAlerts }

// Without a country, a place near the border (Toronto) sits in the US box and Canada's both, so
// Canada is asked too: its alerts carry their own areas, and only one over the place counts.
function sourceOf(loc) {
  const country = countryOf(loc)
  const named = String(loc?.country_code ?? '').trim() || String(loc?.country ?? '').trim()
  if (country === 'US' && !named && BOXES.CA.some((b) => inBox(b, loc.latitude, loc.longitude))) return SOURCES.CA
  return SOURCES[country]
}

export const hasWorldAlerts = (loc) => !!sourceOf(loc)
export const hasNwsAlerts = (loc) => NWS_CODES.has(countryOf(loc))

export async function fetchWorldAlerts(loc, get) {
  const source = sourceOf(loc)
  if (!source) return []
  try {
    return (await source(loc, get)).filter(Boolean)
  } catch {
    return []
  }
}

const AGENCIES = {
  eccc: { name: 'Environment Canada', full: 'Meteorological Service of Canada' },
  metno: { name: 'MET Norway', full: 'Norwegian Meteorological Institute' },
  dwd: { name: 'German Weather Service (DWD)', full: 'Deutscher Wetterdienst' },
  nws: { name: 'National Weather Service', full: 'National Weather Service' },
}
const COUNTRY_SOURCE = { CA: 'eccc', NO: 'metno', DE: 'dwd' }

// Which service an alert came from: 'eccc', 'metno', 'dwd' or 'nws'.
export const alertSource = (alert) => alert?.properties?.source ?? 'nws'

// The full name of the service behind an alert, for the alert sheet.
export const alertSourceName = (alert) => AGENCIES[alertSource(alert)].full

export function alertAgency(location, alerts = []) {
  let source = alerts.length ? alertSource(alerts[0]) : null
  if (!source) {
    const country = countryOf(location)
    source = COUNTRY_SOURCE[country] ?? (NWS_CODES.has(country) ? 'nws' : null)
  }
  if (!source) return null
  const { name } = AGENCIES[source]
  return { name, the: source === 'nws' || source === 'dwd' }
}
