// What's out of the ordinary about a day, for the Briefing's "Heads up" lines: a high
// or low far from normal for the date (or near the record), a big jump from the day
// before, a wide swing within the day, and the week's wettest, snowiest, windiest,
// coldest or warmest day. The hazards list already says what the day brings (rain,
// wind, cold); these say when that's unusual, so it's worth planning round.
//
// Temperatures are °F, wind mph, rain and snow inches, as the forecast comes.

import { dayRain } from './weatherCodes'

const MAX_ITEMS = 3

const finite = (v) => typeof v === 'number' && Number.isFinite(v)

// The days of the forecast to judge "this week" by: the next seven from today.
function weekOf(arr) {
  return (arr ?? []).slice(0, 7).filter(finite)
}

function median(xs) {
  const s = [...xs].sort((a, b) => a - b)
  return s.length ? s[Math.floor(s.length / 2)] : null
}

/**
 * @param daily     the forecast's daily arrays, from today
 * @param dayIdx    which day (0 today, 1 tomorrow)
 * @param yesterday { max, min } for the day before today, or null
 * @param normals   the climate normals for that date (useClimate's days[MM-DD]), or null
 * @param fmt       { temp(f), wind(mph), rain(in), snow(in) } in the user's units
 * @returns up to three { id, tone, title, detail }, the most important first;
 *          tone is hot, cold, wet, snow or wind
 */
export function dayHeadsUp({ daily, dayIdx = 0, yesterday = null, normals = null, fmt }) {
  const hiArr = daily?.temperature_2m_max ?? []
  const loArr = daily?.temperature_2m_min ?? []
  const hi = hiArr[dayIdx], lo = loArr[dayIdx]
  if (!finite(hi)) return []
  const out = []
  // Degrees between two temperatures as shown, in the reader's unit.
  const apart = (a, b) => Math.abs(parseInt(fmt.temp(a), 10) - parseInt(fmt.temp(b), 10))
  const than = dayIdx === 0 ? 'yesterday' : 'today'

  // Against the normals for the date: near the record first, then well outside the
  // usual spread of highs (10th to 90th percentile) and well off the average.
  let farFromNormal = null
  if (normals) {
    const rh = normals.recordHigh, rl = normals.recordLow
    if (rh && finite(rh.value) && hi >= rh.value - 1) {
      out.push({
        id: 'record-high', tone: 'hot',
        title: hi > rh.value ? `Could break the ${fmt.temp(rh.value)} record` : `Close to the ${fmt.temp(rh.value)} record`,
        detail: `High ${fmt.temp(hi)}, record ${fmt.temp(rh.value)} in ${rh.year}`,
      })
      farFromNormal = 'warm'
    } else if (rl && finite(rl.value) && finite(lo) && lo <= rl.value + 1) {
      out.push({
        id: 'record-low', tone: 'cold',
        title: lo < rl.value ? `Could break the ${fmt.temp(rl.value)} record low` : `Close to the ${fmt.temp(rl.value)} record low`,
        detail: `Low ${fmt.temp(lo)}, record ${fmt.temp(rl.value)} in ${rl.year}`,
      })
      farFromNormal = 'cold'
    } else if (finite(normals.avgHigh)) {
      const off = hi - normals.avgHigh
      if (finite(normals.highHigh) && hi > normals.highHigh && off >= 8) {
        out.push({
          id: 'warm-normal', tone: 'hot', title: `${apart(hi, normals.avgHigh)}° above normal`,
          detail: `High ${fmt.temp(hi)}, normally around ${fmt.temp(normals.avgHigh)}`,
        })
        farFromNormal = 'warm'
      } else if (finite(normals.highLow) && hi < normals.highLow && off <= -8) {
        out.push({
          id: 'cold-normal', tone: 'cold', title: `${apart(hi, normals.avgHigh)}° below normal`,
          detail: `High ${fmt.temp(hi)}, normally around ${fmt.temp(normals.avgHigh)}`,
        })
        farFromNormal = 'cold'
      }
    }
  }

  // A big jump from the day before.
  const prevHi = dayIdx === 0 ? yesterday?.max : hiArr[dayIdx - 1]
  if (finite(prevHi)) {
    const d = hi - prevHi
    if (Math.abs(d) >= 12) {
      out.push({
        id: 'swing-day', tone: d > 0 ? 'hot' : 'cold',
        title: `${apart(hi, prevHi)}° ${d > 0 ? 'warmer' : 'colder'} than ${than}`,
        detail: `High ${fmt.temp(hi)}, ${than} ${fmt.temp(prevHi)}`,
      })
    }
  }

  // Precipitation, snow before rain: the week's wettest day, and a real amount.
  const snowArr = daily?.snowfall_sum ?? []
  const rainArr = (daily?.precipitation_sum ?? []).map((_, i) => dayRain(daily, i))
  const snow = snowArr[dayIdx], rain = rainArr[dayIdx]
  if (finite(snow) && snow >= 1 && snow >= Math.max(...weekOf(snowArr))) {
    out.push({
      id: 'snow-week', tone: 'snow', title: 'Snowiest day this week',
      detail: `About ${fmt.snow(snow)} of snow`,
    })
  } else if (finite(rain) && rain >= 0.25 && rain >= Math.max(...weekOf(rainArr))) {
    out.push({
      id: 'wet-week', tone: 'wet', title: 'Wettest day this week',
      detail: `About ${fmt.rain(rain)} of rain`,
    })
  }

  // The week's windiest day, when it stands out from the rest.
  const windArr = daily?.wind_speed_10m_max ?? []
  const wind = windArr[dayIdx]
  const winds = weekOf(windArr)
  if (finite(wind) && winds.length >= 5 && wind >= 15 && wind >= Math.max(...winds) && wind - median(winds) >= 6) {
    out.push({
      id: 'wind-week', tone: 'wind', title: 'Windiest day this week',
      detail: `Winds up to ${fmt.wind(wind)}`,
    })
  }

  // The week's coldest or warmest day, unless the normals already said as much.
  const highs = weekOf(hiArr)
  if (highs.length >= 5) {
    const mean = highs.reduce((a, b) => a + b, 0) / highs.length
    if (farFromNormal !== 'cold' && hi <= Math.min(...highs) && mean - hi >= 6) {
      out.push({ id: 'cold-week', tone: 'cold', title: 'Coldest day this week', detail: `High only ${fmt.temp(hi)}` })
    } else if (farFromNormal !== 'warm' && hi >= Math.max(...highs) && hi - mean >= 6) {
      out.push({ id: 'warm-week', tone: 'hot', title: 'Warmest day this week', detail: `High of ${fmt.temp(hi)}` })
    }
  }

  // A wide swing between the low and the high.
  if (finite(lo) && hi - lo >= 25) {
    out.push({
      id: 'swing-range', tone: hi >= 60 ? 'hot' : 'cold', title: `Swings from ${fmt.temp(lo)} to ${fmt.temp(hi)}`,
      detail: 'Dress in layers',
    })
  }

  return out.slice(0, MAX_ITEMS)
}
