// Turns an hour of the forecast into the Storm Center's sky and field, every part 0 to 1
// unless it says otherwise. The picture is the forecast, so nothing here is decoration only.
import { lyingSnow } from './lyingSnow'
import { rainAt } from './rainRate'
import { isoMinutes } from './sunTimes'
import { THUNDER_CODES } from './weatherCodes'

const TWILIGHT_MIN = 45     // how long the light takes to go, either side of the horizon
const LOOM_HOURS = 30       // how far off a storm first shows on the horizon
const DEEP_IN = 14          // inches on the ground, from where it looks no deeper
const CLOUD = { 0: 0.12, 1: 0.3, 2: 0.55, 3: 0.88, 4: 0.6, 5: 0.6, 6: 0.6, 45: 0.8, 48: 0.8 }

const amount = (v) => (Number.isFinite(v) && v > 0 ? v : 0)
const clamp = (v) => Math.min(1, Math.max(0, v))

// ── How hard ──
// Where light, medium and heavy each stop, and the top of the graph. Rain follows the AMS
// classes (rainRate.js); wind, the 40 and 58 mph a wind advisory and a severe gust begin at.
// Snow goes by the forecast's own codes, moderate from 0.2 cm an hour and heavy from 0.8, so the
// graph agrees with the "Heavy snow" said above it and in the rest of the app.
const SCALES = {
  snow: { names: ['Light', 'Med', 'Heavy'], stops: [0.078, 0.314, 2] },
  wind: { names: ['Breezy', 'Strong', 'Damaging'], stops: [40, 58, 90] },
  rain: { names: ['Light', 'Med', 'Heavy'], stops: [0.1, 0.3, 1.5] },
}
const scaleOf = (kind) => SCALES[kind] ?? SCALES.rain

export const bandNames = (kind) => scaleOf(kind).names

/** An hour's amount as a height on the graph: a third for each of its three bands. */
export function intensity(kind, value) {
  const { stops } = scaleOf(kind)
  const v = amount(value)
  let from = 0
  for (let k = 0; k < stops.length; k++) {
    // The top band is open-ended, so a record hour doesn't flatten the rest.
    if (v <= stops[k]) {
      const share = (v - from) / (stops[k] - from)
      return (k + (k === 2 ? share ** 0.6 : share)) / 3
    }
    from = stops[k]
  }
  return 1
}

const RATE_WORDS = {
  snow: ['Light snow', 'Steady snow', 'Heavy snow'],
  ice: ['Light freezing rain', 'Freezing rain', 'Heavy freezing rain'],
  wind: ['Breezy', 'Strong wind', 'Damaging wind'],
  thunder: ['Light rain', 'Steady rain', 'Heavy rain'],
  rain: ['Light rain', 'Steady rain', 'Heavy rain'],
}
const TRACE = { snow: 0.05, wind: 20 }
const QUIET = { snow: 'No snow', wind: 'Little wind', ice: 'No ice' }

const rateWord = (kind, value) =>
  (RATE_WORDS[kind] ?? RATE_WORDS.rain)[Math.min(2, Math.floor(intensity(kind, value) * 3 - 1e-9))]

/** The hour in two or three words. */
export function rateWords(kind, value) {
  if (amount(value) < (TRACE[kind] ?? 0.005)) return QUIET[kind] ?? 'No rain'
  return rateWord(kind, value)
}

// The least of each worth a word, and worth drawing.
export const SEEN = { rain: 0.005, snow: 0.02 }

/**
 * What an hour of a storm brings, with the other kind too when rain and snow meet:
 * "Steady rain and snow". `hour` is one of the brief's (utils/stormBrief.js).
 */
export function hourWords(kind, { value, rain, snow }) {
  if (kind === 'wind' || kind === 'ice') return rateWords(kind, value)
  const [main, other, name] = kind === 'snow' ? [snow, rain, 'rain'] : [rain, snow, 'snow']
  if (amount(other) < SEEN[name]) return rateWords(kind, value)
  if (amount(main) < SEEN[kind === 'snow' ? 'snow' : 'rain']) return rateWord(name, other)
  return `${rateWord(kind, main)} and ${name}`
}

// ── The scene ──

// 1 by day, 0 by night, and in between around sunrise and sunset.
function daylight(iso, daily, isDay) {
  const d = daily?.time?.indexOf(iso.slice(0, 10)) ?? -1
  const rise = daily?.sunrise?.[d]
  const set = daily?.sunset?.[d]
  if (!rise || !set) return isDay === 0 ? 0 : 1
  const at = isoMinutes(iso)
  return clamp(0.5 + Math.min(at - isoMinutes(rise), isoMinutes(set) - at) / (2 * TWILIGHT_MIN))
}

/**
 * The hour at `i`, with what falls in the one stamped `falls`. `onset` is when the storm starts (naive local time, or null) and `kind`
 * what it is, for the bank of cloud on the horizon beforehand. `live` is the weather outside
 * right now (stormNow.js), in place of the hour's own forecast.
 */
export function stormScene({ hourly, daily, i, falls = i, onset = null, kind = null, live = null }) {
  const at = (key) => hourly[key]?.[i]
  const time = live?.time ?? hourly.time[i]
  const code = (live ? live.code : at('weather_code')) ?? 0
  const snowRate = amount(live ? live.snow : hourly.snowfall?.[falls])
  const rainRate = live ? amount(live.rain) : rainAt(hourly, falls)
  const gust = amount(live ? live.gust : at('wind_gusts_10m'))
  const snow = snowRate >= SEEN.snow ? 0.2 + 0.8 * intensity('snow', snowRate) : 0
  const rain = rainRate >= SEEN.rain ? 0.2 + 0.8 * intensity('rain', rainRate) : 0
  const thunder = THUNDER_CODES.has(code) ? 1 : 0

  const lying = lyingSnow(hourly, i)
  const away = onset ? (Date.parse(`${onset}:00Z`) - Date.parse(`${time}:00Z`)) / 3600000 : Infinity
  const loom = away > 0 && away < LOOM_HOURS ? 0.25 + 0.75 * (1 - away / LOOM_HOURS) : 0
  const seen = live ? live.visibility : at('visibility')
  const wet = Math.max(rain, snow)

  return {
    day: daylight(time, daily, live ? live.isDay : at('is_day')),
    cloud: Math.max(CLOUD[code] ?? 0.95, wet ? 0.95 : 0),
    dark: clamp(Math.max(thunder, rain * 0.85, snow * 0.6, gust >= 40 ? 0.5 : 0, code === 3 ? 0.25 : 0)),
    rain: thunder ? Math.max(rain, 0.35) : rain,
    snow,
    thunder,
    loom,
    farThunder: loom && kind === 'thunder' ? loom : 0,
    fog: clamp(Math.max(Number.isFinite(seen) ? 1 - seen / 6500 : 0, wet * 0.3)) * 0.9,
    // Lying snow: how white the ground, roofs and trees are, how high it's piled, how drifted, how wet.
    ground: clamp(lying.ground / 1.5) ** 0.6,
    roof: clamp(lying.roof / 1.2) ** 0.6,
    trees: clamp(lying.trees),
    pile: clamp(lying.ground / DEEP_IN) ** 0.75, // the first few inches show most
    blown: lying.blown,
    slush: lying.slush,
    funnel: 0, // a tornado, and whether it's on the ground: only a warning says so (warningScene.js)
    touch: 0,
    gust,                                 // mph
    wind: amount(live ? live.wind : at('wind_speed_10m')),   // mph
  }
}
