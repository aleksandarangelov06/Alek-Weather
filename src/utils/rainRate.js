import { livePrecipRate, RAIN_CODES } from './weatherCodes'

// Rain intensity classes from the AMS Glossary of Meteorology, in inches per hour
// (light < 2.5 mm/h, moderate 2.5 to 7.6, heavy 7.6 to 50, violent above 50).
export const RAIN_CLASSES = [
  { id: 'light',    label: 'Light',    min: 0,    max: 0.10 },
  { id: 'moderate', label: 'Moderate', min: 0.10, max: 0.30 },
  { id: 'heavy',    label: 'Heavy',    min: 0.30, max: 2.0 },
  { id: 'violent',  label: 'Violent',  min: 2.0,  max: Infinity },
]

// The meter's scale: each class gets a quarter of the bar, log-spaced inside it,
// so a drizzle and a downpour both land somewhere readable.
const SCALE = [0.01, 0.10, 0.30, 2.0, 4.0]

// Below this (in/15 min) the nowcast is calling it dry; same cut as weatherCodes.
const TRACE_15 = 0.004

// Which class the app's live weather code already names, so the meter never
// disagrees with the "Moderate rain" shown elsewhere. Thunderstorms name no
// intensity, so they take whatever the rate says.
const CODE_CLASS = {
  51: 'light', 53: 'light', 55: 'light',
  61: 'light', 63: 'moderate', 65: 'heavy',
  66: 'light', 67: 'moderate',
  80: 'light', 81: 'moderate', 82: 'heavy',
}

const classIndex = (id) => RAIN_CLASSES.findIndex((c) => c.id === id)

// Marshall-Palmer Z = 200 R^1.6, the standard stratiform Z-R relation (R in mm/h).
function dbzToInHr(dbz) {
  return (((10 ** (dbz / 10)) / 200) ** (1 / 1.6)) / 25.4
}

// How hard it is raining right now, in inches per hour, and where that came from.
// Null when it is not raining (snow has no rain rate).
export function liveRainRate({ current, minutely, radarClear, liveCode }) {
  if (!RAIN_CODES.has(liveCode)) return null

  let inHr = null
  let source = 'conditions'
  // 1. Radar reflectivity over the spot (MRMS, US only), the most direct reading.
  if (radarClear === false && Number.isFinite(current?.radar_dbz)) {
    inHr = dbzToInHr(current.radar_dbz)
    source = 'radar'
  } else {
    // 2. The 15-minute nowcast for the current slot.
    const r15 = livePrecipRate(current, minutely)
    if (r15 != null && r15 >= TRACE_15) {
      inHr = r15 * 4
      source = 'nowcast'
    }
  }

  // Keep it inside the class the weather code names (radar, station and nowcast
  // already went into that code). With no rate at all, sit mid-class.
  const named = CODE_CLASS[liveCode]
  if (named) {
    const c = RAIN_CLASSES[classIndex(named)]
    const hi = liveCode === 82 ? Infinity : c.max
    if (inHr == null) inHr = c.id === 'light' ? 0.05 : Math.sqrt(c.min * c.max)
    // Capped a little under the class's top, so the shown rate (rounded to
    // 0.01 in or 0.1 mm) never lands on the next class's boundary.
    inHr = Math.min(Math.max(inHr, c.min || 0.01), hi * 0.9)
  } else if (inHr == null) {
    inHr = 0.2 // thunderstorm with no rate: call it moderate
  }

  const cls = RAIN_CLASSES.find((c) => inHr < c.max) ?? RAIN_CLASSES.at(-1)
  return { inHr, cls, source, position: meterPosition(inHr) }
}

// 0..1 along the four-class meter.
export function meterPosition(inHr) {
  const r = Math.min(Math.max(inHr, SCALE[0]), SCALE.at(-1))
  for (let i = 0; i < SCALE.length - 1; i++) {
    if (r <= SCALE[i + 1]) {
      const t = Math.log(r / SCALE[i]) / Math.log(SCALE[i + 1] / SCALE[i])
      return (i + t) / (SCALE.length - 1)
    }
  }
  return 1
}

const MELTS = 7        // inches of snow in the forecast to an inch of water, Open-Meteo's own ratio
const RAIN_ABOVE_F = 33 // colder than this, what falls with snow is snow

/**
 * The rain in an hour of the forecast, in inches. `precipitation` counts melted snow too, so
 * when both fall the snow's share comes out of it.
 */
export function rainAt(hourly, i) {
  const water = hourly.precipitation?.[i]
  const snow = hourly.snowfall?.[i]
  if (!(water > 0)) return 0
  if (!(snow > 0)) return water
  return hourly.temperature_2m?.[i] > RAIN_ABOVE_F ? Math.max(0, water - snow / MELTS) : 0
}
