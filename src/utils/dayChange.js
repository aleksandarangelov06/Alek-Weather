import { addDays, hourWet } from './briefing'
import { SNOW_CODES } from './weatherCodes'

const LIQUID = { storm: 'Storms', rain: 'Rain', showers: 'Showers', drizzle: 'Drizzle' }
const RANK = { storm: 3, rain: 2, showers: 2, drizzle: 1 }
const NIGHT_ENDS = 6 // a day's night runs to 6 AM the next morning
const MIN_HOURS = 2  // one odd hour isn't a change

/**
 * A day that changes between rain and snow, in a few words: "Storms, then snow",
 * "Rain, snow overnight" or "Snow, then rain". Null when it stays one or the other, so the
 * day's own label will do. `from` leaves out the hours before it.
 */
export function dayChange(hourly, date, from = '') {
  const next = addDays(date, 1)
  const liquid = [], snow = []
  hourly.time.forEach((time, i) => {
    const overnight = time.startsWith(next) && +time.slice(11, 13) < NIGHT_ENDS
    if (time < from || !(time.startsWith(date) || overnight)) return
    const wet = hourWet(hourly, i)
    if (!wet?.sure) return
    if (wet.kind === 'snow' || SNOW_CODES.has(hourly.weather_code[i])) snow.push({ time, overnight })
    else if (LIQUID[wet.kind]) liquid.push({ time, overnight, kind: wet.kind })
  })
  if (snow.length < MIN_HOURS || !liquid.length) return null

  if (liquid[0].time < snow[0].time) {
    if (liquid[0].overnight) return null
    const before = liquid.filter((h) => h.time < snow[0].time)
    const worst = before.reduce((a, h) => (RANK[h.kind] > RANK[a.kind] ? h : a))
    return `${LIQUID[worst.kind]}, ${snow[0].overnight ? 'snow overnight' : 'then snow'}`
  }
  if (snow[0].overnight) return null
  const after = liquid.filter((h) => !h.overnight && h.time > snow[0].time)
  return after.length >= MIN_HOURS ? 'Snow, then rain' : null
}
