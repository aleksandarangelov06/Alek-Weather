// The same airport reports as the NWS's, from Iowa State's feed. The NWS's can run an hour
// behind, long enough for rain to end and fog to settle in unseen.
import { fetchWithin } from './fetchTimeout'
import { archiveId } from './sight'

const CURRENTS_URL = 'https://mesonet.agron.iastate.edu/api/1/currents.json'
const TIMEOUT_MS = 3000
const METERS_PER_MILE = 1609.344
const METERS_PER_FOOT = 0.3048

const value = (v, convert = (x) => x) => ({ value: Number.isFinite(v) ? convert(v) : null })
const toC = (f) => (f - 32) * 5 / 9

const WEATHER = [
  [/TS/, 'thunderstorms'], [/GR/, 'hail'], [/FZRA/, 'freezing_rain'], [/FZDZ/, 'freezing_drizzle'],
  [/SN|SG/, 'snow'], [/RA/, 'rain'], [/DZ/, 'drizzle'], [/FG|BR/, 'fog'],
  [/FU/, 'smoke'], [/HZ/, 'haze'], [/DU|SA|DS/, 'dust'],
]
// Ice pellets, small hail and precipitation of an unknown kind: left to the NWS's wording.
const UNSURE = /PL|GS|UP|IC/

/** One of the feed's reports in the shape of the NWS's, or null when it can't stand in for one. */
export function asNwsReport(r, id) {
  const codes = (r.wxcodes ?? '').split(/\s+/).filter((c) => c && !/^[+-]?VC/.test(c))
  if (!r.utc_valid || codes.some((c) => UNSURE.test(c))) return null
  const layers = [1, 2, 3, 4].filter((n) => r[`skyc${n}`])
    .map((n) => ({ amount: r[`skyc${n}`].trim(), base: value(r[`skyl${n}`], (ft) => ft * METERS_PER_FOOT) }))
  return {
    stationId: id,
    stationName: r.name ?? null,
    timestamp: r.utc_valid,
    // Any words mean it looked, so with no weather it's dry (obsIsDry).
    textDescription: layers.length || r.vsby != null ? 'Observed' : '',
    presentWeather: codes.flatMap((c) => WEATHER.filter(([code]) => code.test(c)).map(([, weather]) => ({
      weather, intensity: c[0] === '-' ? 'light' : c[0] === '+' ? 'heavy' : null,
    }))),
    temperature: value(r.tmpf, toC),
    dewpoint: value(r.dwpf, toC),
    relativeHumidity: value(r.relh),
    heatIndex: value(r.feel, toC),
    visibility: value(r.vsby, (mi) => mi * METERS_PER_MILE),
    cloudLayers: layers,
  }
}

/** The latest reports of these stations as { [id]: report }; empty when the feed doesn't answer. */
export async function freshReports(ids) {
  if (!ids.length) return {}
  try {
    const q = new URLSearchParams(ids.map((id) => ['station', archiveId(id)]))
    const res = await fetchWithin(`${CURRENTS_URL}?${q}`, TIMEOUT_MS)
    if (!res.ok) return {}
    const out = {}
    for (const r of (await res.json()).data ?? []) {
      const id = ids.find((i) => archiveId(i) === r.station)
      const report = id && /ASOS$/.test(r.network ?? '') ? asNwsReport(r, id) : null
      if (report) out[id] = report
    }
    return out
  } catch { return {} }
}

/** Whichever report is newer; the NWS's when they're the same one. */
export function newerReport(nws, fresh) {
  if (!nws || !fresh) return nws ?? fresh ?? null
  if (!(Date.parse(fresh.timestamp) > Date.parse(nws.timestamp))) return nws
  return { ...fresh, stationName: nws.stationName ?? fresh.stationName, elevation: nws.elevation }
}
