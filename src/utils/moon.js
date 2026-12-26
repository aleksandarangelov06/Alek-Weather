const SYNODIC_DAYS = 29.530588853
const DAY_MS = 86400000

const PHASES = [
  [0.034, 'New Moon'],
  [0.216, 'Waxing Crescent'],
  [0.284, 'First Quarter'],
  [0.466, 'Waxing Gibbous'],
  [0.534, 'Full Moon'],
  [0.716, 'Waning Gibbous'],
  [0.784, 'Last Quarter'],
  [0.966, 'Waning Crescent'],
  [1, 'New Moon'],
]

const J2000 = Date.UTC(2000, 0, 1, 12)
const sinDeg = (deg) => Math.sin((deg * Math.PI) / 180)

// How far the moon is round from the sun, 0 → 1, from Meeus, Astronomical Algorithms (ch. 48).
// The moon speeds up and slows down, so counting even months from one new moon can be half a day off.
function phaseAt(ms) {
  const t = (ms - J2000) / DAY_MS / 36525
  const d = 297.8501921 + 445267.1114034 * t   // mean elongation
  const m = 357.5291092 + 35999.0502909 * t    // the sun's mean anomaly
  const mp = 134.9633964 + 477198.8675055 * t  // the moon's
  const angle = d + 6.289 * sinDeg(mp) - 2.1 * sinDeg(m) + 1.274 * sinDeg(2 * d - mp)
    + 0.658 * sinDeg(2 * d) + 0.214 * sinDeg(2 * mp) + 0.11 * sinDeg(d)
  return (((angle % 360) + 360) % 360) / 360
}

// The next moment the moon reaches `target`: a guess at the usual pace, then closed in on.
function nextPhase(ms, target) {
  let at = ms + ((target - phaseAt(ms) + 1) % 1) * SYNODIC_DAYS * DAY_MS
  for (let i = 0; i < 6; i++) {
    const off = ((target - phaseAt(at) + 1.5) % 1) - 0.5
    at += off * SYNODIC_DAYS * DAY_MS
  }
  return new Date(at)
}

// `phase` runs 0 → 1 from new moon through full (0.5) and back. The days to go are counted
// on the calendar of `timezone`, like the dates shown beside them.
export function getMoonInfo(date = new Date(), timezone = undefined) {
  const phase = phaseAt(+date)
  const illumination = (1 - Math.cos(2 * Math.PI * phase)) / 2
  const name = PHASES.find(([end]) => phase < end)[1]
  const nextFull = nextPhase(+date, 0.5)
  const nextNew = nextPhase(+date, 0)
  const day = (d) => Date.parse(d.toLocaleDateString('en-CA', { timeZone: timezone }))
  const daysTo = (d) => Math.max(0, Math.round((day(d) - day(date)) / DAY_MS))
  return {
    phase,
    illumination,
    name,
    waxing: phase < 0.5,
    nextFull,
    nextNew,
    daysToFull: daysTo(nextFull),
    daysToNew: daysTo(nextNew),
  }
}
