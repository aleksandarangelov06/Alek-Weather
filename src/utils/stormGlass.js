// The Storm Center's glass: how much of the storm's rain or snow is down. Added up from the forecast's hours, not measured, so its words say so.
import { RAIN_GAUGE_MIN, SNOW_GAUGE_MIN } from './stormCenter'
import { formatPrecip, snowText } from './units'

const LEAST = { snow: SNOW_GAUGE_MIN, rain: RAIN_GAUGE_MIN, thunder: RAIN_GAUGE_MIN }

/** Whether the storm fills a glass: not wind, nor ice, nor next to nothing. `b` is the brief. */
export const hasGlass = (b) => b.total >= (LEAST[b.kind] ?? Infinity)

/** "3.2 of 5.0 in forecast", or only the total while none of it is down. */
export function glassWords(b, fallen, units) {
  const text = (v) => (b.kind === 'snow' ? snowText(v, units) : formatPrecip(v, units))
  const total = `${b.open ? 'at least ' : ''}${text(b.total)} forecast`
  return text(fallen) === text(0) ? total.replace(/^a/, 'A') : `${text(fallen).split(' ')[0]} of ${total}`
}
