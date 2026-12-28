import { codeForDbz, getWeatherInfo, liveWeatherCode, radarForSnow, precipTier, THUNDER_CODES } from './weatherCodes'

// The radar's reading in words, by why it decided (radarVerdict's reason).
const DRY_TEXT = {
  nearby: 'Dry here, rain nearby',
  ending: 'Rain just ended',
  faint: 'Dry (only a very light echo)',
}
const UNSURE_TEXT = {
  nearby: 'Rain nearby, not overhead',
  faint: 'Very light echo',
  starting: 'Rain just starting',
  ending: 'Rain just ended',
  edge: 'Edge of the rain',
  unknown: "Can't read it",
}

// Undoes any clear-sky swap the radar made.
const beforeRadar = (cur) => (cur.radar_base ? { ...cur, ...cur.radar_base } : cur)

/** The code for the weather now without the radar's word on it. */
export const codeBeforeRadar = (weather) => liveWeatherCode(beforeRadar(weather.current), weather.minutely_15, null)

// What Enhanced accuracy is doing right now at the viewed place, for Settings:
// the forecast's condition, the radar's reading, and the one the app shows.
// Null until there is a forecast.
export function radarReading(weather, enhanced, sensitivity = 'balanced') {
  const cur = weather?.current
  if (cur?.weather_code == null) return null
  const minutely = weather.minutely_15
  const label = (code) => getWeatherInfo(code, false, !!cur.severe_storm).label

  const base = beforeRadar(cur)
  const forecastCode = codeBeforeRadar(weather)

  const clear = weather.radarClear ?? null
  const reason = cur.radar_reason ?? null
  let radar
  if (!weather.radar) radar = 'No reading'
  else if (clear === true) radar = DRY_TEXT[reason] ?? 'Dry'
  else if (clear === false) {
    const snowy = radarForSnow(base)
    radar = cur.radar_dbz != null
      ? label(codeForDbz(snowy ? 71 : 61, cur.radar_dbz))
      : snowy ? 'Snow' : 'Precipitation'
    if (reason === 'faint') radar += ' (very light echo)'
  } else radar = UNSURE_TEXT[reason] ?? "Can't tell"

  const shownCode = liveWeatherCode(cur, minutely, enhanced ? clear : null)
  const changed = shownCode !== forecastCode
  const lower = (code) => label(code).toLowerCase()

  // One sentence saying what the radar is doing to the forecast, if anything.
  let note = null
  if (enhanced) {
    if (changed) note = `Radar is overriding ${lower(forecastCode)} to show ${lower(shownCode)}.`
    else if (clear === false && THUNDER_CODES.has(forecastCode)) {
      note = "Thunderstorms stay as forecast, since radar can't see lightning."
    } else if (clear === null && reason === 'faint') {
      // Seen clearly, just under the strength that counts as rain or snow.
      const keep = precipTier(forecastCode) > 0 ? `, so the forecast's ${lower(forecastCode)} stays` : ''
      note = `The echo over you is too light to count as rain${keep}.`
      if (sensitivity !== 'strong') note += ' Strong counts lighter echoes.'
    } else if (weather.radar && clear === null && precipTier(forecastCode) > 0) {
      note = `Radar can't tell yet, so the forecast's ${lower(forecastCode)} stays.`
    }
  }

  return {
    forecast: label(forecastCode),
    radar,
    shown: label(shownCode),
    changed,
    note,
  }
}
