// What becomes of the snow once it lands: an hour-by-hour budget for the ground, the roofs
// and the trees. Snow melts on warm ground until it falls faster than the ground can melt it,
// lies on a roof before it lies on a lawn, clings to branches near freezing and blows off them
// in a wind. The rates are rules of thumb (degree-day melt, fresh-snow density), good for a
// picture and not for a depth to quote: nothing here is shown as a number.
import { rainAt } from './rainRate'

const amount = (v) => (Number.isFinite(v) && v > 0 ? v : 0)
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
const lerp = (a, b, t) => a + (b - a) * t
const known = (...all) => all.find(Number.isFinite)

const FREEZING = 32
const COLD = 30            // °F, taken where the forecast gives no temperature
const OLD_SNOW = 0.25      // inches of water to an inch of snow, once it has settled
const PACKED = 0.35
const CLEAR = { 0: 1, 1: 0.8, 2: 0.5 } // how much sun gets through, by weather code

// The share of what falls that lands as snow: near 40 °F it's half water on the way down.
const landing = (temp) => 1 - clamp((temp - 33) / 5)
// Fresh snow is feathers in the cold and paste near freezing.
const freshWeight = (temp) => lerp(0.07, 0.16, clamp((temp - 18) / 16))

// One surface's snow: `water` it holds and how `dense` it has packed, both in inches.
function settle(pack, { temp, base, snow, rain, sun, wind }) {
  let { water, dense } = pack
  const fresh = snow * landing(temp) * freshWeight(temp)
  if (fresh > 0) {
    const depth = water / dense + snow * landing(temp)
    water += fresh
    dense = water / depth
  }
  if (water <= 0) return { water: 0, dense: OLD_SNOW }
  const warm = Math.max(0, temp - FREEZING)
  // Snow already lying keeps the ground's warmth off what lands on it.
  const cover = clamp(water / dense / 2)
  water -= Math.max(0, base - FREEZING) * 0.0045 * (1 - 0.75 * cover)
    + warm * 0.0022 * (1 + wind / 30)
    + sun * 0.018 * clamp((temp - 22) / 12)
    + rain * warm * 0.007
  dense += (PACKED - dense) * (rain > 0.01 ? 0.06 : warm ? 0.03 : 0.012)
  return water > 0.0005 ? { water, dense } : { water: 0, dense: OLD_SNOW }
}

/**
 * The snow lying at hour `i`: { ground, roof, trees } in inches, `blown` 0 to 1 for how far the
 * wind has drifted it, and `slush` 0 to 1 for how wet it is. `hourly` is the forecast's, which
 * starts a day back; what lay then is its own snow_depth.
 */
export function lyingSnow(hourly, i) {
  const at = (key, k) => hourly[key]?.[k]
  const old = amount(at('snow_depth', 0)) * 12 // it's in feet
  let ground = { water: old * OLD_SNOW, dense: OLD_SNOW }
  let roof = { water: old * 0.5 * OLD_SNOW, dense: OLD_SNOW }
  let trees = 0
  let blown = 0
  let slush = 0
  for (let k = 0; k <= i; k++) {
    // Amounts are for the hour before their stamp, so the air is the middle of that hour's.
    const now = known(at('temperature_2m', k), COLD)
    const temp = (now + known(at('temperature_2m', k - 1), now)) / 2
    const snow = amount(at('snowfall', k))
    const rain = rainAt(hourly, k)
    const wind = amount(at('wind_speed_10m', k))
    const gust = amount(at('wind_gusts_10m', k))
    const hour = Number(hourly.time[k].slice(11, 13))
    const sun = snow || rain ? 0 : (CLEAR[at('weather_code', k)] ?? 0) * Math.max(0, Math.cos(((hour - 12.5) / 12) * Math.PI))
    const each = { temp, snow, rain, sun, wind }

    ground = settle(ground, { ...each, base: known(at('soil_temperature_0cm', k), temp) })
    // A roof has the air under it as well as over it.
    roof = settle(roof, { ...each, base: temp })

    // Near freezing it's sticky; in real cold it's powder. Wind shakes loose what isn't stuck.
    const sticks = temp > FREEZING + 3 ? 0 : temp >= 27 ? 1 : lerp(0.4, 1, clamp((temp - 12) / 15))
    trees = Math.min(2, trees + snow * sticks)
    trees *= 1 - clamp((gust - 14) / 50) * (temp < 29 ? 0.7 : 0.35) - 0.02
    trees = Math.max(0, trees - Math.max(0, temp - FREEZING) * 0.06 - sun * 0.10 * clamp((temp - 22) / 8))

    const depth = ground.water / ground.dense
    // Only dry snow blows about, and a calm fall afterwards smooths it over.
    const push = temp < FREEZING - 1 && depth > 0.5 ? clamp((gust - 15) / 25) : 0
    blown = push > blown ? lerp(blown, push, 0.3) : blown * (1 - clamp(snow * 0.25))
    if (depth < 0.2) blown = 0
    slush = depth > 0 ? clamp(Math.max((temp - FREEZING) / 4, rain > 0.01 && temp > 31 ? 0.8 : 0)) : 0
  }
  return { ground: ground.water / ground.dense, roof: roof.water / roof.dense, trees, blown, slush }
}
