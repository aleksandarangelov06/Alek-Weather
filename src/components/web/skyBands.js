// The weather over a run of hours as named stretches, for the bars SkyBand draws. The same
// bands as the phone's timeline (skyRuns), plus one for rain that's only possible.
import { skyRuns } from '../../utils/hourTimeline'
import { getWeatherInfo, precipTier, SNOW_CODES, THUNDER_CODES } from '../../utils/weatherCodes'

const SURE = 40 // % chance, as in the briefing (hourWet), so the bar and the headline agree

/** @param hours [{ code, night, pop, live? }]; `live` marks an hour that's observed, not forecast */
export function skyBands(hours) {
  const infos = hours.map(({ code, night, pop, live }) => {
    const info = getWeatherInfo(code, night)
    const unsure = !live && pop != null && pop < SURE && precipTier(code) > 0
    const what = THUNDER_CODES.has(code) ? 'storms' : SNOW_CODES.has(code) ? 'snow' : 'rain'
    return { ...info, code, maybe: unsure ? `Maybe ${what}` : null }
  })
  return skyRuns(infos, hours.map((h) => (h.night ? 0 : 1)))
}
