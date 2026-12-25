// The strong storm that matters most here, from the ones the radar is tracking (stormTracks.js).
import { ahead } from './stormTracks'

const NEAR_KM = 100
const OVERHEAD_KM = 5
const HITS_KM = 12 // passing this close counts as coming here
const LOOK_MIN = 60
const MAX_AGE_SEC = 20 * 60
const KM_PER_MILE = 1.609
const RAD = Math.PI / 180
const SIDES = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest']

function from(lat, lon, [toLat, toLon]) {
  const y = (toLat - lat) * 111.32
  const x = (toLon - lon) * 111.32 * Math.cos(((lat + toLat) / 2) * RAD)
  return { km: Math.hypot(x, y), bearing: (Math.atan2(x, y) / RAD + 360) % 360 }
}

/**
 * { km, bearing, toward, course: 'here' | 'coming' | 'passing' | 'leaving' } or null with none near.
 * One on its way here comes before a closer one that isn't. `nowSec` is the clock, in seconds.
 */
export function nearStorm(storms, { latitude, longitude }, nowSec) {
  const near = storms.filter((s) => nowSec - s.time <= MAX_AGE_SEC).map((s) => {
    const age = Math.max(0, nowSec - s.time) / 60
    const at = from(latitude, longitude, ahead(s, age))
    let least = at.km
    for (let min = 5; min <= LOOK_MIN; min += 5) least = Math.min(least, from(latitude, longitude, ahead(s, age + min)).km)
    const course = at.km <= OVERHEAD_KM ? 'here' : least <= HITS_KM && least < at.km - 1 ? 'coming' : least < at.km - 1 ? 'passing' : 'leaving'
    return { ...at, toward: s.toward, course }
  }).filter((s) => s.km <= NEAR_KM)
  const rank = (s) => (s.course === 'here' ? 0 : s.course === 'coming' ? 1 : 2)
  return near.sort((a, b) => rank(a) - rank(b) || a.km - b.km)[0] ?? null
}

const COURSE = { here: 'Over you now', coming: 'Heading toward you', passing: 'Likely to pass by', leaving: 'Moving away' }

/** { where: "12 mi west", course: "Heading toward you" } */
export function nearWords(s, units) {
  const metric = units?.visibility === 'km'
  const far = Math.max(1, Math.round(metric ? s.km : s.km / KM_PER_MILE))
  return {
    where: s.course === 'here' ? 'Overhead' : `${far} ${metric ? 'km' : 'mi'} ${SIDES[Math.round(s.bearing / 45) % 8]}`,
    course: COURSE[s.course],
  }
}
