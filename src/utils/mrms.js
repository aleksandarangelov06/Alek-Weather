export const MRMS_BASE =
  'https://mapservices.weather.noaa.gov/eventdriven/rest/services/radar/radar_base_reflectivity_time/ImageServer'

const MRMS_REGIONS = [
  [21, 53, -134, -60],    // CONUS
  [50, 73, -180, -129],   // Alaska
  [17, 24, -162, -153],   // Hawaii
  [16, 20, -68, -63],     // Puerto Rico / Caribbean
  [12, 15, 143, 147],     // Guam
]

export const inMrmsDomain = (lat, lon) =>
  MRMS_REGIONS.some(([s, n, w, e]) => lat >= s && lat <= n && lon >= w && lon <= e)

const US_VIEW_REGIONS = [
  [[24.0, -125.5], [49.6, -66.5]],   // Lower 48
  [[51.0, -179.9], [71.6, -129.5]],  // Alaska
  [[18.6, -160.6], [22.5, -154.5]],  // Hawaii
  [[17.6, -67.5], [18.8, -65.1]],    // Puerto Rico & USVI
  [[13.1, 144.5], [13.8, 145.1]],    // Guam
]

export function usViewBounds(lat, lon) {
  const contains = ([[s, w], [n, e]], pad) =>
    lat >= s - pad && lat <= n + pad && lon >= w - pad && lon <= e + pad
  return US_VIEW_REGIONS.find((r) => contains(r, 0))
    ?? US_VIEW_REGIONS.find((r) => contains(r, 3))
    ?? null
}
