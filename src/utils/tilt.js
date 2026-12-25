// The lean of the rain, snow and clouds as the phone tilts (WeatherCanvas.jsx).
//
// Measured from how the phone is being held, not from level: nobody holds one dead straight,
// so the rain would start out slanted. The held angle is followed slowly, so a tilt leans the
// rain and keeping the new angle lets it settle upright again.
const RAD = Math.PI / 180
const RECENTRE_S = 7      // how slowly the held angle follows
const QUIET = 1.5         // degrees: a hand's tremble, eased out rather than cut off
const GAIN = 1            // lean per degree of tilt, at first
const MAX_LEAN = 28       // degrees, approached softly instead of stopped at

// A slightly loose spring: it gets going quickly, swings a little past and settles.
const STIFFNESS = 8       // rad/s
const DAMPING = 0.55      // 1 would never swing past

/** `roll` in degrees or null, `neutral` the held angle, `cur` the lean in radians. */
export const newTilt = () => ({ roll: null, neutral: null, cur: 0, vel: 0 })

/** Takes the way the phone is held now as straight down. */
export function recentre(t) {
  t.neutral = null
  t.cur = 0
  t.vel = 0
}

export function leanFor(degrees) {
  const eased = degrees * degrees * degrees / (degrees * degrees + QUIET * QUIET)
  return MAX_LEAN * Math.tanh(eased * GAIN / MAX_LEAN) * RAD
}

/** Moves the lean on by `dt` seconds (a frame's worth). */
export function stepTilt(t, dt) {
  let target = 0
  if (t.roll != null) {
    if (t.neutral == null) t.neutral = t.roll
    t.neutral += (t.roll - t.neutral) * (1 - Math.exp(-dt / RECENTRE_S))
    target = leanFor(t.roll - t.neutral)
  }
  t.vel += ((target - t.cur) * STIFFNESS * STIFFNESS - 2 * DAMPING * STIFFNESS * t.vel) * dt
  t.cur += t.vel * dt
}
