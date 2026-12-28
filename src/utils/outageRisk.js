// How likely the storm is to take the power out: a guess from the weather alone. It knows nothing
// of the lines or trees here. What does it, from past storms: ice from a quarter inch, gusts from
// about 45 mph and badly from 58, and snow wet enough to stick. Leaves and soaked ground make wind worse.
import { isWindKind } from './stormBrief'
import { formatPrecip, formatWind } from './units'

export const OUTAGE_WORDS = ['Low', 'Moderate', 'High', 'Very high']
const LEVELS = [0.25, 0.5, 0.75]
const LEAST = 0.08

const WIND = [[30, 0], [35, 0.1], [45, 0.3], [58, 0.6], [75, 0.9], [95, 1]]
const ICE = [[0.02, 0], [0.1, 0.15], [0.25, 0.45], [0.5, 0.8], [1, 1]]
const WET_SNOW = [[1.5, 0], [3, 0.1], [6, 0.3], [10, 0.55], [18, 0.9]]
const LEAF_MPH = 5
const SOAKED_MPH = 4
const SOAKED_IN = 2
export const ICE_STICKS = 0.7 // of freezing rain, the share that stays on

function along(scale, v) {
  if (!(v > scale[0][0])) return 0
  for (let k = 1; k < scale.length; k++) {
    const [x1, y1] = scale[k]
    const [x0, y0] = scale[k - 1]
    if (v <= x1) return y0 + ((v - x0) / (x1 - x0)) * (y1 - y0)
  }
  return 1
}

const middle = (o) => (o ? ((o.lo ?? o.hi) + (o.hi ?? o.lo)) / 2 : null)
// How much an inch of snow weighs on a branch: most just around freezing.
const wetness = (f) => (!Number.isFinite(f) ? 0.5 : f >= 28 ? 1 : f >= 22 ? 0.5 : 0.2)

/**
 * { score: 0 to 1, level: 0 to 3, causes: [...], peak } for a brief (stormBrief.js), or null when there's next to no
 * risk. `causes` are the one or two behind it, the worst first; `peak` is the hour of the strongest
 * gust when wind leads.
 */
export function outageRisk({ brief: b, hourly, latitude, nowIso }) {
  const ahead = b.hours.filter((h) => h.time >= nowIso)
  const windiest = ahead.reduce((best, h) => ((h.gust ?? 0) > (best?.gust ?? 0) ? h : best), null)
  const official = isWindKind(b.kind) && Number.isFinite(b.official?.value) ? b.official.value : 0
  const warned = /tornado warning/i.test(b.event) ? 75 : /severe thunderstorm warning/i.test(b.event) ? 58 : 0
  const gust = Math.max(windiest?.gust ?? 0, official, warned)

  const month = +nowIso.slice(5, 7)
  const leaves = latitude >= 0 ? month >= 5 && month <= 10 : month >= 11 || month <= 4
  const soaked = b.hours.reduce((s, h) => s + h.rain, 0) >= SOAKED_IN
  const push = gust + (leaves ? LEAF_MPH : 0) + (soaked ? SOAKED_MPH : 0)

  const ice = (b.kind === 'ice' ? middle(b.official?.value) : null)
    ?? b.hours.reduce((s, h) => s + (h.freezing ? h.rain : 0), 0) * ICE_STICKS
  const wet = b.hours.reduce((s, h) => s + h.snow * wetness(hourly.temperature_2m?.[h.i]), 0)

  const causes = [
    { id: 'wind', share: gust >= 30 ? along(WIND, push) : 0, value: gust },
    { id: 'ice', share: along(ICE, ice), value: ice },
    { id: 'snow', share: along(WET_SNOW, wet) },
    { id: 'lightning', share: b.hours.some((h) => h.thunder) ? 0.12 : 0 },
  ].filter((c) => c.share >= LEAST).sort((x, y) => y.share - x.share)
  if (!causes.length) return null
  // Together they're worse than either: wind on iced branches.
  const score = 1 - causes.reduce((left, c) => left * (1 - c.share), 1)
  return {
    score,
    level: LEVELS.filter((from) => score >= from).length,
    causes: causes.slice(0, 2),
    peak: causes[0].id === 'wind' && windiest?.gust >= gust - 5 ? windiest.time : null,
  }
}

const CAUSE = {
  wind: (c, units) => `gusts to ${formatWind(c.value, units)}`,
  ice: (c, units) => `about ${formatPrecip(c.value, units)} of ice`,
  snow: () => 'wet, heavy snow',
  lightning: () => 'lightning',
}

/** "Gusts to 52 mph and wet, heavy snow" */
export function outageWhy(risk, units) {
  return risk.causes.map((c) => CAUSE[c.id](c, units)).join(' and ').replace(/^[a-z]/, (c) => c.toUpperCase())
}
