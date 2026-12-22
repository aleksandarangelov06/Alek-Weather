import { inMrmsDomain } from './mrms'

// Which radar to offer when the map is moved past the one on show.

// Past this a station's beam is some 8 km up, over the top of most rain.
const GOOD_KM = 300
// A station's picture ends here.
const EDGE_KM = 460

/** RainViewer's global mosaic, picked like a station. */
export const WORLD_RADAR = { id: null, world: true, label: 'World radar', name: 'RainViewer, worldwide' }

export function distanceKm(a, b) {
  const rad = Math.PI / 180
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)))
}

/**
 * The frame playback goes to after `idx`. Forecast frames are passed over where the forecast has
 * nothing to draw (`forecastHere` false), unless they're all there is.
 */
export function nextFrame(frames, idx, forecastHere) {
  const n = frames.length
  if (!forecastHere) {
    for (let d = 1; d <= n; d++) {
      if (frames[(idx + d) % n].src !== 'hrrr') return (idx + d) % n
    }
  }
  return (idx + 1) % n
}

/** The station closest to a spot: { site, km }, or null with no stations. */
export function nearestSite(sites, spot) {
  let best = null
  for (const site of sites) {
    const km = distanceKm(site, spot)
    if (!best || km < best.km) best = { site, km }
  }
  return best
}

/** The stations whose picture reaches a spot, closest first: [{ site, km }]. */
export function sitesNear(sites, spot, max = 6) {
  return sites
    .map((site) => ({ site, km: distanceKm(site, spot) }))
    .filter((s) => s.km <= EDGE_KM)
    .sort((a, b) => a.km - b.km)
    .slice(0, max)
}

/**
 * The radar to switch to for `spot`, or null while the one on show covers it (or can't be told).
 * `shown` is { site: id } for one station or { mosaic: 'mrms' } for NOAA's national one.
 */
export function betterRadar(shown, sites, spot) {
  if (!shown || !sites.length) return null
  const near = nearestSite(sites, spot)
  if (shown.site) {
    const now = sites.find((s) => s.id === shown.site)
    if (!now) return null
    const km = distanceKm(now, spot)
    if (km <= GOOD_KM) return null
    if (near.km <= GOOD_KM) return near.site
    if (km <= EDGE_KM) return null
  } else {
    if (shown.mosaic !== 'mrms' || inMrmsDomain(spot.lat, spot.lon)) return null
    if (near.km <= GOOD_KM) return near.site
  }
  return near.km <= EDGE_KM ? near.site : WORLD_RADAR
}
