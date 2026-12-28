// The National Weather Service's own rain and snow amounts, over the model's. They come in
// blocks of hours, six as a rule, so each block's total is shared out among its hours: evenly
// among the ones forecast to be wet, leaning toward the ones the model has most of it in.
import { FREEZING_CODES, precipTier, SNOW_CODES } from './weatherCodes'
import { gridBlocks } from './nwsGrid'

const HOUR_MS = 3600000
const SNOW_BELOW_F = 36 // warmer than this, snow isn't what's falling
const EVEN = 0.5 // how much of a block goes evenly; the rest follows the model

const amount = (v) => (Number.isFinite(v) && v > 0 ? v : 0)

/**
 * Lays the grid's amounts over `hourly` in place, in inches. `keyOf` turns a time in ms into
 * the way `hourly.time` writes it. Amounts are stamped at the end of their hour, as the
 * model's are, and codes at the start (startOfHourCodes). Returns the indexes of the hours
 * covered, by when they start: { rain, snow }, each a Set.
 */
export function layNwsAmounts(hourly, grid, keyOf) {
  const at = new Map(hourly.time.map((t, i) => [t, i]))
  const codes = hourly.weather_code
  const lay = (field, series, fits, fallback = null) => {
    const covered = new Set()
    const row = hourly[field]
    if (!row) return covered
    const model = row.slice()
    for (const { from, hours, value } of gridBlocks(series)) {
      const all = Array.from({ length: hours }, (_, h) => at.get(keyOf(from + h * HOUR_MS)))
        .filter((i) => i != null && i + 1 < row.length)
      if (!all.length) continue
      const fit = codes ? all.filter((i) => fits(codes[i])) : []
      // No hour named for it: the ones that could have it, if any.
      const could = fit.length || !fallback ? fit : all.filter(fallback)
      const share = could.length ? could : all
      const sum = share.reduce((s, i) => s + amount(model[i + 1]), 0)
      const total = value * (all.length / hours)
      for (const i of all) { row[i + 1] = 0; covered.add(i) }
      for (const i of share) {
        const lean = sum > 0 ? amount(model[i + 1]) / sum : 1 / share.length
        row[i + 1] = total * (EVEN / share.length + (1 - EVEN) * lean)
      }
    }
    return covered
  }
  return {
    rain: lay('precipitation', grid.quantitativePrecipitation, (c) => precipTier(c) > 0),
    snow: lay('snowfall', grid.snowfallAmount, (c) => SNOW_CODES.has(c),
      (i) => hourly.temperature_2m?.[i] <= SNOW_BELOW_F),
  }
}

/**
 * The NWS's forecast of ice building up, in inches, as `hourly.ice_accumulation`: like rain, each
 * hour's is at its end. Hours the NWS has no word on are null. A block's ice goes to its icy hours.
 */
export function layNwsIce(hourly, grid, keyOf) {
  const blocks = gridBlocks(grid.iceAccumulation)
  if (!blocks.length) return
  const at = new Map(hourly.time.map((t, i) => [t, i]))
  const row = hourly.time.map(() => null)
  for (const { from, hours, value } of blocks) {
    const all = Array.from({ length: hours }, (_, h) => at.get(keyOf(from + h * HOUR_MS))).filter((i) => i != null && i + 1 < row.length)
    const icy = all.filter((i) => FREEZING_CODES.has(hourly.weather_code?.[i]))
    const share = icy.length ? icy : all
    for (const i of all) row[i + 1] = 0
    for (const i of share) row[i + 1] = (value * (all.length / hours)) / share.length
  }
  hourly.ice_accumulation = row
}
