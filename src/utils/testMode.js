// Testing mode (three taps on the Alek Studios mark in Settings): made-up weather and
// storms laid over the real forecast, so every sky and Storm Center scene can be looked at
// on any day. Nothing here is saved, and the real forecast is left untouched.
import { currentHourIndex } from '../components/web/webData'
import { STORM_BACKGROUNDS } from './stormBackground'
import { precipTier } from './weatherCodes'

const HOUR_MS = 3600000
const MILE = 1609.34

// How each kind of weather is laid over the hours. `span` is from and to, in hours from now;
// `temp` the range (°F) its hours are moved into; `rain` and `snow` inches an hour at the
// worst of it; `cape` in J/kg; `seen` the visibility in miles.
export const TEST_SKIES = [
  { id: 'clear',     label: 'Clear',         code: 0,  span: [-24, 30] },
  { id: 'partly',    label: 'Partly cloudy', code: 2,  span: [-24, 30] },
  { id: 'cloudy',    label: 'Cloudy',        code: 3,  span: [-24, 30] },
  { id: 'fog',       label: 'Fog',           code: 45, span: [-3, 6],  temp: [36, 68], seen: 0.2, damp: 97 },
  { id: 'drizzle',   label: 'Drizzle',       code: 51, span: [-2, 6],  temp: [38, 80], rain: 0.02, seen: 4 },
  { id: 'rainLight', label: 'Light rain',    code: 61, span: [-2, 6],  temp: [38, 80], rain: 0.05, seen: 5 },
  { id: 'rain',      label: 'Rain',          code: 63, span: [-3, 8],  temp: [38, 80], rain: 0.15, seen: 4, gust: 20 },
  { id: 'downpour',  label: 'Heavy rain',    code: 65, span: [-3, 8],  temp: [42, 84], rain: 0.5, seen: 1.5, gust: 28 },
  { id: 'thunder',   label: 'Thunderstorm',  code: 95, span: [-1, 5],  temp: [62, 92], rain: 0.4, seen: 2, gust: 42, cape: 2800 },
  { id: 'hail',      label: 'Hail',          code: 97, span: [-1, 4],  temp: [66, 94], rain: 0.8, seen: 1, gust: 60, cape: 4200 },
  { id: 'ice',       label: 'Freezing rain', code: 67, span: [-3, 7],  temp: [24, 31], rain: 0.08, seen: 3 },
  { id: 'sleet',     label: 'Sleet',         code: 77, span: [-3, 7],  temp: [27, 33], rain: 0.05, seen: 3 },
  { id: 'mix',       label: 'Rain and snow', code: 68, span: [-3, 7],  temp: [32, 36], rain: 0.05, seen: 3 },
  { id: 'snowLight', label: 'Light snow',    code: 71, span: [-3, 6],  temp: [18, 31], snow: 0.08, seen: 3 },
  { id: 'snow',      label: 'Snow',          code: 73, span: [-4, 8],  temp: [16, 31], snow: 0.35, seen: 1.2, gust: 20 },
  { id: 'snowHeavy', label: 'Heavy snow',    code: 75, span: [-5, 10], temp: [14, 30], snow: 1.1, seen: 0.4, gust: 28 },
  { id: 'blizzard',  label: 'Blizzard',      code: 76, span: [-5, 11], temp: [10, 26], snow: 1.6, seen: 0.15, gust: 54, wind: 36 },
  { id: 'smoke',     label: 'Smoke',         code: 4,  span: [-24, 30], seen: 2 },
  { id: 'windy',     label: 'Windy',         code: 1,  span: [-24, 30], gust: 52, wind: 34 },
]

const SKY = Object.fromEntries(TEST_SKIES.map((s) => [s.id, s]))

// `sky` is the weather a storm brings, with anything it does harder; `alert` what is out for
// it, over `hours` from now.
export const TEST_STORMS = [
  { id: 'snow',      label: 'Heavy snow',          sky: 'snowHeavy' },
  { id: 'blizzard',  label: 'Blizzard',            sky: 'blizzard', span: [-5, 11], snow: 1.6, seen: 0.15, gust: 54, wind: 36,
    alert: { event: 'Blizzard Warning', hours: [-5, 11], what: 'Blizzard conditions. Total snow accumulations between 14 and 20 inches. Winds gusting as high as 55 mph.' } },
  { id: 'ice',       label: 'Ice storm',           sky: 'ice', rain: 0.12, gust: 34,
    alert: { event: 'Ice Storm Warning', hours: [-3, 8], what: 'Significant icing. Total ice accumulations of one quarter to one half of an inch.' } },
  { id: 'rain',      label: 'Heavy rain',          sky: 'downpour', rain: 0.7 },
  { id: 'thunder',   label: 'Thunderstorms',       sky: 'thunder' },
  { id: 'wind',      label: 'High winds',          sky: 'cloudy', span: [-3, 9], gust: 66, wind: 42,
    alert: { event: 'High Wind Warning', hours: [-3, 9], what: 'West winds 35 to 45 mph with gusts up to 65 mph.' } },
  { id: 'tornado',   label: 'Tornado warning',     sky: 'hail', gust: 72,
    alert: { event: 'Tornado Warning', hours: [-0.2, 0.75], severity: 'Extreme', parameters: { tornadoDetection: ['OBSERVED'] }, what: 'A tornado.' } },
  { id: 'severe',    label: 'Severe thunderstorm', sky: 'hail', gust: 64,
    alert: { event: 'Severe Thunderstorm Warning', hours: [-0.2, 1], parameters: { maxHailSize: ['1.00'] }, what: '60 mph wind gusts and quarter size hail.' } },
  { id: 'flood',     label: 'Flash flood',         sky: 'downpour', rain: 1.3,
    alert: { event: 'Flash Flood Warning', hours: [-0.5, 4], what: 'Flash flooding caused by heavy rain.' } },
  { id: 'hurricane', label: 'Hurricane',           sky: 'downpour', span: [-6, 16], temp: [74, 86], rain: 1.4, seen: 0.5, gust: 98, wind: 74,
    alert: { event: 'Hurricane Warning', hours: [-6, 18], severity: 'Extreme', what: 'Hurricane-force winds and flooding rain.' } },
  { id: 'squall',    label: 'Snow squall',         sky: 'snowHeavy', span: [-1, 2], snow: 1.8, seen: 0.1, gust: 46,
    alert: { event: 'Snow Squall Warning', hours: [-0.2, 0.75], what: 'A burst of heavy snow and gusty winds.' } },
  { id: 'dust',      label: 'Dust storm',          sky: 'cloudy', span: [-1, 3], temp: [70, 100], seen: 0.2, gust: 62, wind: 40,
    alert: { event: 'Dust Storm Warning', hours: [-0.2, 1.5], what: 'A wall of blowing dust. Less than a quarter mile visibility.' } },
  { id: 'snowAhead', label: 'Snow on the way',     sky: 'snowHeavy', span: [9, 22],
    alert: { event: 'Winter Storm Watch', hours: [8, 23], what: 'Heavy snow possible. Total snow accumulations of 8 to 14 inches possible.' } },
  { id: 'stormsAhead', label: 'Storms on the way', sky: 'thunder', span: [6, 12], cape: 3200, gust: 50 },
]

// The country the Storm Center's scene is set in, in place of the location's own.
export const TEST_SCENERY = STORM_BACKGROUNDS

// 1 by day, 0 by night, for the Storm Center's light.
const DAYLIGHT = { day: 1, dusk: 0.5, night: 0 }

// Where testing starts: the real weather, with nothing changed yet.
// sky:   null (whatever the storm brings, else the real weather), 'live', or a TEST_SKIES id
// storm: 'auto' (whatever the weather calls for), 'off', or a TEST_STORMS id
export const NEW_TEST = {
  sky: null, time: 'auto', storm: 'auto', scenery: 'here', darkMode: null, effects: true,
}

const stormOf = (test) => TEST_STORMS.find((s) => s.id === test.storm) ?? null

/** The weather chip that is lit: a storm lights the weather it brings. */
export const shownSky = (test) => test.sky ?? (stormOf(test)?.span?.[0] > 0 ? 'cloudy' : stormOf(test)?.sky) ?? 'live'

const fill = (arr, n, value) => (arr ? arr.map(value) : Array.from({ length: n }, (_, i) => value(null, i)))
const shift = (arr, by) => arr?.map((v) => (Number.isFinite(v) ? v + by : v))

// How far to move every temperature so the hours of `spec` land in its range.
function tempShift(temps, spec, from, to) {
  const span = temps?.slice(from, to + 1).filter(Number.isFinite) ?? []
  if (!spec.temp || !span.length) return 0
  const [lo, hi] = spec.temp
  const max = Math.max(...span)
  if (max > hi) return hi - max
  const min = Math.min(...span)
  return min < lo ? Math.min(lo - min, hi - max) : 0
}

// A lighter version of the same weather, for the edges of a storm.
const EASIER = { 65: 61, 63: 61, 75: 71, 73: 71, 76: 73, 97: 95, 99: 95 }
// Hail is only ever seen, not forecast: its hours are severe storms.
const FORECAST_AS = { 97: 99 }
const QUIET_SKY = [2, 1, 3, 2, 0, 1]

function dailyFrom(live, hourly, by) {
  const day = { ...live.daily }
  day.temperature_2m_max = shift(day.temperature_2m_max, by)
  day.temperature_2m_min = shift(day.temperature_2m_min, by)
  const over = (date, key, pick) => pick(hourly.time.flatMap((t, i) => (t.startsWith(date) ? [hourly[key][i] ?? 0] : [])))
  const most = (v) => Math.max(0, ...v)
  const sum = (v) => v.reduce((s, x) => s + x, 0)
  const each = (key, pick) => day.time.map((date) => over(date, key, pick))
  // The day goes by its wettest hour, else the middle of it.
  day.weather_code = each('weather_code', (v) => (v.length
    ? v.reduce((worst, c) => (precipTier(c) > precipTier(worst) ? c : worst), v[Math.floor(v.length / 2)])
    : 2))
  day.precipitation_sum = each('precipitation', sum)
  day.snowfall_sum = each('snowfall', sum)
  day.precipitation_probability_max = each('precipitation_probability', most)
  day.wind_speed_10m_max = each('wind_speed_10m', most)
  return day
}

// The real forecast with `spec` in it and every other storm taken out.
function paint(live, spec, start) {
  const times = live.hourly.time
  const n = times.length
  const [from, to] = [Math.max(0, start + spec.span[0]), Math.min(n - 1, start + spec.span[1])]
  const by = tempShift(live.hourly.temperature_2m, spec, from, to)
  const wet = !!(spec.rain || spec.snow)
  // How hard it is at hour i: 0 outside, and rising to 1 over the middle. The present hour of
  // a storm under way is always full strength, so what's picked is what's on the screen.
  const force = (i) => {
    if (i < from || i > to) return 0
    if (i === start || i === start + 1) return 1
    return 0.3 + 0.7 * Math.sin(((i - from + 0.5) / (to - from + 1)) * Math.PI)
  }
  const row = (key, value) => fill(live.hourly[key], n, (v, i) => value(force(i), v, i))
  // Codes and chances are for the hour they start, which amounts are stamped at the end of.
  const ahead = (key, value) => fill(live.hourly[key], n, (v, i) => value(force(wet ? i + 1 : i), v, i))
  const calmWind = (v) => (Number.isFinite(v) ? Math.min(v, 9) : 6)
  const calmGust = (v) => (Number.isFinite(v) ? Math.min(v, 16) : 12)

  const snowfall = row('snowfall', (f) => f * (spec.snow ?? 0))
  let depth = 0
  const hourly = {
    ...live.hourly,
    temperature_2m: shift(live.hourly.temperature_2m, by),
    apparent_temperature: shift(live.hourly.apparent_temperature, by),
    soil_temperature_0cm: shift(live.hourly.soil_temperature_0cm, by),
    weather_code: ahead('weather_code', (f, _, i) => (f <= 0 && i >= start && i < from ? 3 // clouding over ahead of it
      : f <= 0 ? QUIET_SKY[Math.floor(i / 9) % QUIET_SKY.length]
      : f < 0.6 ? EASIER[spec.code] ?? spec.code : FORECAST_AS[spec.code] ?? spec.code)),
    precipitation_probability: ahead('precipitation_probability', (f) => (f > 0 && wet ? Math.round(70 + 25 * f) : 0)),
    precipitation: row('precipitation', (f) => f * (spec.rain ?? (spec.snow ?? 0) / 10)),
    snowfall,
    // In feet, a little less than what fell.
    snow_depth: snowfall.map((v) => { depth += (v * 0.85) / 12; return depth }),
    wind_speed_10m: row('wind_speed_10m', (f, v) => Math.max(calmWind(v), f * (spec.wind ?? (spec.gust ?? 0) * 0.55))),
    wind_gusts_10m: row('wind_gusts_10m', (f, v) => Math.max(calmGust(v), f * (spec.gust ?? 0))),
    visibility: row('visibility', (f) => (f > 0 && spec.seen ? (spec.seen * MILE) / Math.max(f, 0.3) : 10 * MILE)),
    relative_humidity_2m: row('relative_humidity_2m', (f, v) => (f > 0 && (wet || spec.damp) ? spec.damp ?? 92 : Math.min(v ?? 55, 70))),
    cape: row('cape', (f) => f * (spec.cape ?? 0)),
  }
  delete hourly.ice_accumulation // the real place's, not this storm's
  if (live.hourly.pressure_msl) hourly.pressure_msl = row('pressure_msl', (f, v) => (f > 0 && spec.gust ? 1008 - f * spec.gust * 0.4 : v))

  const slot = new Map(times.map((t, i) => [t.slice(0, 13), i]))
  const minutely = live.minutely_15?.time && {
    ...live.minutely_15,
    // An hour's amount is for the hour before it, so these quarters are the next one's. At
    // least what the two-hour card counts as wet, so it runs as long as the hours do.
    precipitation: live.minutely_15.time.map((t) => {
      const amount = hourly.precipitation[(slot.get(t.slice(0, 13)) ?? -2) + 1] ?? 0
      return amount > 0 ? Math.max(amount / 4, 0.012) : 0
    }),
  }

  const yesterday = live.yesterday && {
    ...live.yesterday,
    max: Number.isFinite(live.yesterday.max) ? live.yesterday.max + by : live.yesterday.max,
    min: Number.isFinite(live.yesterday.min) ? live.yesterday.min + by : live.yesterday.min,
  }
  const at = (key) => hourly[key]?.[start]
  const plus = (v) => (Number.isFinite(v) ? v + by : v)
  const current = {
    ...live.current,
    temperature_2m: plus(live.current.temperature_2m),
    apparent_temperature: plus(live.current.apparent_temperature),
    dew_point_2m: plus(live.current.dew_point_2m),
    weather_code: at('weather_code') === FORECAST_AS[spec.code] ? spec.code : at('weather_code'),
    // Taken as seen, so the radar and the minute by minute don't talk it out of it.
    weather_code_confirmed: true,
    weather_code_source: null,
    forecast_hour_code: at('weather_code'),
    forecast_hour_pop: at('precipitation_probability'),
    precipitation: at('precipitation'),
    cloud_cover: { 0: 5, 1: 20, 2: 50 }[at('weather_code')] ?? 100,
    relative_humidity_2m: at('relative_humidity_2m'),
    wind_speed_10m: at('wind_speed_10m'),
    wind_gusts_10m: at('wind_gusts_10m'),
    visibility: at('visibility'),
    snow_depth: at('snow_depth'),
    pressure_msl: at('pressure_msl') ?? live.current.pressure_msl,
    severe_storm: spec.code >= 97,
    radar_dbz: null, radar_trend: null, radar_reason: null,
    test: true,
  }
  delete current.radar_base
  return {
    ...live, current, hourly, yesterday, minutely_15: minutely || live.minutely_15,
    daily: live.daily && dailyFrom(live, hourly, by),
    radar: null, radarClear: null,
  }
}

function atTime(weather, time, start) {
  if (time === 'auto') return weather
  const day = time === 'night' ? 0 : 1
  const hourly = { ...weather.hourly, is_day: weather.hourly.is_day?.map((v, i) => (i === start ? day : v)) }
  return { ...weather, hourly, current: { ...weather.current, is_day: day, test: true } }
}

function testAlert({ event, hours, severity = 'Severe', what, parameters = {} }, now) {
  const iso = (h) => new Date(now + h * HOUR_MS).toISOString()
  return {
    id: `test-${event}`,
    properties: {
      event, severity, parameters,
      sent: iso(Math.min(0, hours[0])), effective: iso(Math.min(0, hours[0])), onset: iso(hours[0]),
      ends: iso(hours[1]), expires: iso(hours[1]),
      senderName: 'Testing',
      headline: 'This is a test. Nothing is happening.',
      description: `* WHAT...${what}\n\n* WHERE...Nowhere. This alert is made up by the app's testing menu.`,
      instruction: '', areaDesc: 'Testing', affectedZones: [],
    },
  }
}

/**
 * What the app shows while testing: the forecast for the app itself, the one for the Storm
 * Center (they part ways when a weather is picked over a storm), and the alerts for both.
 */
export function testForecast({ live, alerts, test }) {
  const start = currentHourIndex(live.hourly, live.timezone)
  const storm = stormOf(test)
  const made = (spec) => atTime(spec ? paint(live, spec, start) : live, test.time, start)
  const stormSpec = storm && { ...SKY[storm.sky], ...storm }
  const sky = SKY[test.sky]
  const stormWeather = stormSpec ? made(stormSpec) : null
  const weather = sky ? made(sky) : stormWeather && test.sky !== 'live' ? stormWeather : made(null)
  return {
    weather,
    stormWeather: stormWeather ?? weather,
    alerts: storm ? (storm.alert ? [testAlert(storm.alert, test.at)] : [])
      : sky || test.storm === 'off' ? [] : alerts,
  }
}

/** The Storm Center's scene as picked, or null for the place's own. */
export function testScene(test) {
  const place = TEST_SCENERY.find((s) => s.id === test.scenery)?.place ?? null
  return { place, day: DAYLIGHT[test.time] ?? null, sample: !!stormOf(test) || !!SKY[test.sky] }
}

/** The start screen's sky, which has no forecast to paint over. */
export function testSplash(cond, test) {
  const sky = SKY[shownSky(test)]
  const isDay = test.time === 'auto' ? cond.isDay : test.time !== 'night'
  return sky ? { ...cond, code: sky.code, isDay, severe: sky.code >= 97, headline: null } : { ...cond, isDay }
}
