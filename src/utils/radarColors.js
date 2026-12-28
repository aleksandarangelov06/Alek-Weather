// The radar's colors: Pixel Weather's, for rain, hail and snow. Its key shows them at 65%
// over a dark panel; these are the colors before that, as the map sees them through at the same
// 65% (RADAR_OPACITY). They are steps, not a blend.
//
// Each step is [dBZ it starts at, color]. Pixel Weather's are in inches an hour, turned into dBZ
// here with Z = 200 R^1.6 for rain and Z = 75 R^2 for snow. Weaker than the first is left clear.
export const RADAR_OPACITY = 0.65

export const RAIN_STEPS = [
  [13.5, '#45ef00'], // 0.01 in/hr
  [18.5, '#36bd00'], // 0.02
  [23, '#1f7c00'],   // 0.04
  [26, '#145a00'],   // 0.06
  [29, '#0e4300'],   // 0.09
  [32.5, '#fcfd03'], // 0.16
  [36.5, '#f6cd00'], // 0.28
  [42, '#f98400'],   // 0.59
]
export const HAIL_COLOR = '#8001fe'
/** Whether a pixel of NOAA's type map says hail: its purple. */
export const isHailPixel = (r, g, b) => r > 120 && b > 120 && g < 40
export const SNOW_STEPS = [
  [7, '#78d7eb'],    // 0.01
  [22.5, '#489ffe'], // 0.06
  [31, '#0248fe'],   // 0.16
]

// The forecast's model makes snow about this much weaker than radars see it (its rain matches).
// Set against RainViewer's radar on a night of snow, for forecasts 1 to 5 hours ahead: as it
// comes, most of the snow they had right was too weak to be drawn.
export const FORECAST_SNOW_DB = 10

// What is falling, as the type maps are read (hrrrCore.js). 0 is unknown.
export const RAIN = 1
export const SNOW = 2
export const HAIL = 3

// A drawn tile holds one number a pixel. Rain keeps its dBZ in half steps, as decoded, from
// 46 up. Snow has the numbers below that, a dBZ each from -9 to 35. Hail is one color.
const SNOW_MAX = 45
export const HAIL_INDEX = 255
export const rainIndex = (dbz) => Math.max(SNOW_MAX + 1, Math.min(HAIL_INDEX - 1, ((dbz + 32) * 2 + 1.5) | 0))
export const snowIndex = (dbz) => Math.max(1, Math.min(SNOW_MAX, Math.round(dbz) + 10))

const stepAt = (steps, dbz) => steps.findLast(([from]) => dbz >= from)
const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

function colorOf(i) {
  if (i === 0) return null
  if (i === HAIL_INDEX) return HAIL_COLOR
  return (i <= SNOW_MAX ? stepAt(SNOW_STEPS, i - 10) : stepAt(RAIN_STEPS, (i - 1) / 2 - 32))?.[1] ?? null
}

/** Those numbers to canvas pixels. */
export const LUT = Uint32Array.from({ length: 256 }, (_, i) => {
  const hex = colorOf(i)
  if (!hex) return 0
  const [r, g, b] = channels(hex)
  return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0
})

// Each color with the middle of its step.
const middles = (steps, snow) => steps.map(([from, hex], i) =>
  ({ rgb: channels(hex), dbz: (from + (steps[i + 1]?.[0] ?? from + 10)) / 2, snow }))
const ECHOES = [
  ...middles(RAIN_STEPS, false),
  { rgb: channels(HAIL_COLOR), dbz: 58, snow: false },
  ...middles(SNOW_STEPS, true),
]
const seen = new Map()

/** A color off the map back to what it stands for: { dbz, snow }. */
export function echoOf(r, g, b) {
  const q = (r << 16) | (g << 8) | b
  let best = seen.get(q)
  if (best) return best
  let bestD = Infinity
  for (const e of ECHOES) {
    const d = (e.rgb[0] - r) ** 2 + (e.rgb[1] - g) ** 2 + (e.rgb[2] - b) ** 2
    if (d < bestD) { bestD = d; best = e }
  }
  if (seen.size > 4000) seen.clear()
  seen.set(q, best)
  return best
}
