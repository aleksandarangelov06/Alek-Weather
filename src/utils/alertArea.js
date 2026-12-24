const NWS_HEADERS = { 'User-Agent': 'AlekWeatherApp/1.0 (+https://github.com/aleksandarangelov06/Alek-Weather)' }

const MAX_ZONES = 60

const zoneCache = new Map()

const CONCURRENCY = 6

async function fetchZone(url) {
  if (zoneCache.has(url)) return zoneCache.get(url)
  const res = await fetch(url, { headers: NWS_HEADERS })
  if (!res.ok) throw new Error(`zone ${res.status}`)
  const json = await res.json()
  const geometry = json.geometry ?? null
  zoneCache.set(url, geometry)
  return geometry
}

async function pooled(items, job) {
  const out = new Array(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      try { out[i] = await job(items[i]) } catch { out[i] = null }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker))
  return out
}

export async function loadAlertArea(alert) {
  if (alert.geometry) {
    return {
      geo: { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: alert.geometry, properties: {} }] },
      zones: 1, drawn: 1, truncated: false,
    }
  }

  const all = alert.properties?.affectedZones ?? []
  if (!all.length) return null

  const zones = all.slice(0, MAX_ZONES)
  const geometries = (await pooled(zones, fetchZone)).filter(Boolean)
  if (!geometries.length) throw new Error('No zone geometry could be loaded')

  return {
    geo: {
      type: 'FeatureCollection',
      features: geometries.map(geometry => ({ type: 'Feature', geometry, properties: {} })),
    },
    zones: all.length,
    drawn: geometries.length,
    truncated: all.length > MAX_ZONES,
  }
}
