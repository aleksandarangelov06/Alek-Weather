// What the rain card's page shows past its two hours (RainPage.jsx). Pure, so it can be tested.
import { MELTS, meterPosition, RAIN_CLASSES, rainAt } from './rainRate'
import { hourAt } from './spellText'
import { formatPrecip, snowText } from './units'

export const HOURS_AHEAD = 24
const STEP_MS = 15 * 60000
const WET_HOUR = 0.005  // inches in an hour: enough to count as falling
const HARD = 0.24       // where the card's bars turn the deeper blue
const SNOW_FLOOR = 0.02 // so a flurry doesn't fill the chart

/**
 * The next 24 hours from index `start`, as bars like the card's own. An hour's amount is
 * stamped at its end, so as a rate it's the next one's. `snow` marks the hours that are
 * mostly snow; `rate` is inches of water an hour. The first bar is the card's, so the two
 * agree on now.
 */
export function hourBars(hourly, start, { bars, snow }) {
  const times = hourly?.time ?? []
  const hours = times.slice(start, start + HOURS_AHEAD).flatMap((time, n) => {
    const i = start + n + 1
    const rate = hourly.precipitation?.[i]
    if (!Number.isFinite(rate)) return []
    const flakes = (hourly.snowfall?.[i] ?? 0) / MELTS
    return [{ time, rate, snow: flakes > 0 && rainAt(hourly, i) < flakes, level: rate < WET_HOUR ? 'dry' : rate >= HARD ? 'heavy' : 'light' }]
  })
  const { rate, level } = bars[0]
  return [{ time: times[start] ?? bars[0].time, rate, level, snow }, ...hours.slice(1)]
}

/** How hard it falls in one step, "0.24 in/hr"; "0.5 in/hr of snow" on a page about rain. */
export function stepText({ level, rate, snow: flakes }, snow, units) {
  if (level === 'dry') return 'Dry'
  const kind = flakes ?? snow
  const text = `${kind ? snowText(rate * MELTS, units) : formatPrecip(rate, units)}/hr`
  return kind === snow ? text : `${text} of ${kind ? 'snow' : 'rain'}`
}

/**
 * The bars as shares of the chart's height. Rain goes by its classes, each an equal band
 * however hard the rest of it falls, so a drizzle never looks like a downpour; the fourth
 * band is only there when it's reached. Snow goes by its own peak.
 */
export function stepScale(bars, snow) {
  const most = Math.max(...bars.map((b) => b.rate))
  const share = (of) => bars.map((b) => (b.level === 'dry' ? 0 : Math.min(1, of(b.rate))))
  if (snow) return { bands: [], heights: share((rate) => rate / Math.max(most, SNOW_FLOOR)) }
  const bands = RAIN_CLASSES.slice(0, most >= RAIN_CLASSES[2].max ? 4 : 3)
  return {
    bands: bands.map((c) => c.label),
    heights: share((rate) => (meterPosition(rate) * RAIN_CLASSES.length) / bands.length),
  }
}

/**
 * What the card's sentence can't say, as it only sees two hours: when rain that outlasts
 * them ends, or when the next starts. Null when the sentence has it covered. `found` is
 * usePrecipSpell's.
 */
export function spellNote(found, { bars, wet }, timezone) {
  if (!found) return null
  const { spell, clock } = found
  const past = clock + bars.length * STEP_MS
  if (!wet) return spell.start >= past ? `Starts about ${hourAt(spell.start, timezone)}.` : null
  if (bars.at(-1).level === 'dry') return null
  if (spell.openEnded) return 'No end in sight.'
  return spell.end >= past ? `Ends about ${hourAt(spell.end, timezone)}.` : null
}
