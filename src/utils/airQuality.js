// EPA US AQI breakpoints per pollutant, each [low, high] concentration in the
// pollutant's own EPA unit, matched to AQI bands 0-50, 51-100, 101-150,
// 151-200, 201-300 and 301-500. `toUnit` turns the µg/m³ reading into that
// unit (gases at 25 °C: ppb = µg/m³ × 24.45 / molar mass).
const AQI_BANDS = [[0, 50], [51, 100], [101, 150], [151, 200], [201, 300], [301, 500]]

export const POLLUTANTS = [
  { key: 'pm2_5', name: 'PM2.5', desc: 'Fine particles',
    toUnit: (v) => v, // µg/m³, 24-hour
    bp: [[0, 9.0], [9.1, 35.4], [35.5, 55.4], [55.5, 125.4], [125.5, 225.4], [225.5, 325.4]] },
  { key: 'pm10', name: 'PM10', desc: 'Coarse particles',
    toUnit: (v) => v, // µg/m³, 24-hour
    bp: [[0, 54], [55, 154], [155, 254], [255, 354], [355, 424], [425, 604]] },
  { key: 'ozone', name: 'O₃', desc: 'Ground-level ozone',
    toUnit: (v) => v * 24.45 / 48.00, // ppb, 8-hour
    bp: [[0, 54], [55, 70], [71, 85], [86, 105], [106, 200], [201, 604]] },
  { key: 'nitrogen_dioxide', name: 'NO₂', desc: 'Traffic emissions',
    toUnit: (v) => v * 24.45 / 46.01, // ppb, 1-hour
    bp: [[0, 53], [54, 100], [101, 360], [361, 649], [650, 1249], [1250, 2049]] },
  { key: 'sulphur_dioxide', name: 'SO₂', desc: 'Industrial burning',
    toUnit: (v) => v * 24.45 / 64.07, // ppb, 1-hour
    bp: [[0, 35], [36, 75], [76, 185], [186, 304], [305, 604], [605, 1004]] },
  { key: 'carbon_monoxide', name: 'CO', desc: 'Combustion gas',
    toUnit: (v) => v * 24.45 / 28.01 / 1000, // ppm, 8-hour
    bp: [[0, 4.4], [4.5, 9.4], [9.5, 12.4], [12.5, 15.4], [15.5, 30.4], [30.5, 50.4]] },
]

// The pollutant's own AQI from a µg/m³ reading, interpolated linearly within
// its band. Readings between two bands' printed limits count as the upper band.
export function pollutantAqi(p, value) {
  if (value == null || !Number.isFinite(value)) return null
  const c = Math.max(0, p.toUnit(value))
  const i = p.bp.findIndex(([, hi]) => c <= hi)
  if (i === -1) return 500
  const [cLo, cHi] = p.bp[i]
  const [iLo, iHi] = AQI_BANDS[i]
  const at = Math.max(cLo, c)
  return Math.round(iLo + (iHi - iLo) * (at - cLo) / (cHi - cLo))
}

// Each reported pollutant with its value, its AQI and its bar fill (full at AQI 150).
export function pollutantReadings(airQuality) {
  return POLLUTANTS
    .map((p) => ({ ...p, value: airQuality?.[p.key] }))
    .filter((p) => p.value != null && Number.isFinite(p.value))
    .map((p) => {
      const aqi = pollutantAqi(p, p.value)
      return { ...p, aqi, ratio: Math.min(aqi / 150, 1) }
    })
}

export function aqiDriver(airQuality) {
  const top = pollutantReadings(airQuality).sort((a, b) => b.aqi - a.aqi)[0]
  return top ?? null
}

export const POLLENS = [
  { key: 'grass_pollen',   name: 'Grass' },
  { key: 'birch_pollen',   name: 'Birch' },
  { key: 'alder_pollen',   name: 'Alder' },
  { key: 'olive_pollen',   name: 'Olive' },
  { key: 'mugwort_pollen', name: 'Mugwort' },
  { key: 'ragweed_pollen', name: 'Ragweed' },
]

export function pollenLevel(v) {
  if (v < 10)  return { label: 'Low',       color: 'var(--cond-green)' }
  if (v < 50)  return { label: 'Moderate',  color: 'var(--cond-yellow)' }
  if (v < 200) return { label: 'High',      color: 'var(--cond-orange)' }
  return              { label: 'Very high', color: 'var(--cond-red)' }
}
