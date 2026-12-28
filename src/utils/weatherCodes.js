const codes = {
  0:  { label: 'Clear Sky',               icon: 'sun',       nightIcon: 'moon'     },
  1:  { label: 'Mainly Clear',            icon: 'sunSmall',  nightIcon: 'moon'     },
  2:  { label: 'Partly Cloudy',           icon: 'sunCloud',  nightIcon: 'moonCloud'},
  3:  { label: 'Overcast',               icon: 'cloud'                             },
  // The WMO's own codes for these. Open-Meteo never sends them; they come from the NWS and stations.
  4:  { label: 'Smoke',                   icon: 'haze',      nightIcon: 'hazeNight' },
  5:  { label: 'Haze',                    icon: 'haze',      nightIcon: 'hazeNight' },
  6:  { label: 'Dust',                    icon: 'haze',      nightIcon: 'hazeNight' },
  45: { label: 'Foggy',                  icon: 'fog'                               },
  48: { label: 'Rime Fog',              icon: 'fog'                               },
  51: { label: 'Light Drizzle',          icon: 'drizzle' },
  53: { label: 'Moderate Drizzle',       icon: 'drizzle' },
  55: { label: 'Heavy Drizzle',          icon: 'drizzle' },
  56: { label: 'Light Freezing Drizzle', icon: 'freezing'                              },
  57: { label: 'Freezing Drizzle',       icon: 'freezing'                              },
  61: { label: 'Light Rain',             icon: 'rainLight'                         },
  63: { label: 'Moderate Rain',          icon: 'rain'                              },
  65: { label: 'Heavy Rain',             icon: 'rainHeavy'                         },
  66: { label: 'Light Freezing Rain',    icon: 'freezing'                              },
  67: { label: 'Freezing Rain',          icon: 'freezing'                              },
  68: { label: 'Rain and Snow',          icon: 'mix'                               },
  71: { label: 'Light Snow',             icon: 'snowLight'                         },
  73: { label: 'Moderate Snow',          icon: 'snow'                              },
  75: { label: 'Heavy Snow',             icon: 'snowHeavy'                         },
  76: { label: 'Blizzard',               icon: 'blizzard'                          },
  77: { label: 'Sleet',                  icon: 'sleet'                         },
  80: { label: 'Light Showers',          icon: 'sunRain',   nightIcon: 'moonRain' },
  81: { label: 'Moderate Showers',       icon: 'rain'                              },
  82: { label: 'Violent Showers',        icon: 'rainHeavy'                             },
  85: { label: 'Light Snow Showers',     icon: 'snowLight'                         },
  86: { label: 'Heavy Snow Showers',     icon: 'snowHeavy'                         },
  95: { label: 'Thunderstorm',           icon: 'storm'                             },
  96: { label: 'Heavy Thunderstorm',     icon: 'stormStrong'                       },
  97: { label: 'Hail',                   icon: 'hail'                              }, // the app's own: seen falling, never forecast
  99: { label: 'Severe Thunderstorm',    icon: 'stormStrong'                       },
}

/** Every sky name there is, by weather code. */
export const WEATHER_LABELS = Object.fromEntries(Object.entries(codes).map(([code, c]) => [code, c.label]))

export function getWeatherInfo(code, isNight = false, severe = false) {
  const entry = codes[code] ?? { label: 'Unknown', icon: 'therm' }
  let icon = isNight && entry.nightIcon ? entry.nightIcon : entry.icon
  let label = entry.label
  if (severe && code === 95) { icon = 'stormStrong'; label = 'Severe Thunderstorm' }
  return { label, icon }
}

export const RAIN_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 97, 99])
/** Mixed rain and snow counts as snow, as it did when it was called light snow. */
export const SNOW_CODES = new Set([68, 71, 73, 75, 76, 77, 85, 86])
/** What makes the air itself hazy, by the names the NWS and stations give it. */
export const AIR_CODES = { smoke: 4, haze: 5, dust: 6 }
export const isHazy = (code) => code >= 4 && code <= 6
export const THUNDER_CODES = new Set([95, 96, 97, 99])
export const FREEZING_CODES = new Set([56, 57, 66, 67])

// 0 none · 1 light · 2 moderate · 3 heavy · 4 severe
const PRECIP_TIER = {
  51: 1, 53: 2, 55: 2, 56: 1, 57: 2, 61: 1, 63: 2, 65: 3, 66: 1, 67: 2, 68: 1, 71: 1, 73: 2, 75: 3, 76: 3, 77: 1,
  80: 1, 81: 2, 82: 4, 85: 1, 86: 3, 95: 4, 96: 4, 97: 4, 99: 4,
}
export function precipTier(code) { return PRECIP_TIER[code] ?? 0 }

// Under this chance a wet code gives way to cloud: the NWS leaves rain out of a forecast
// below 15% too. Keep in step with DRY_POP in WidgetModel.kt and Forecast.kt.
export const DRY_POP = 15
// The next couple of hours go by the nowcast and radar, so only a plain contradiction counts.
const DRY_POP_NOW = 5
const DRY_CODE = 3

// Inches an hour from which rain is moderate, then heavy: the same classes as RAIN_CLASSES in
// rainRate.js, so the hours, the day and the rainfall card go by one scale.
const HOUR_RAIN = [[0.3, 65, 82], [0.1, 63, 81]] // [at least, as rain, as showers]
const PLAIN_RAIN = new Set([51, 53, 55, 61, 63, 65])
const SHOWERS = new Set([80, 81, 82])
// "Violent Showers" is for more than a heavy hour, so showers stop at moderate short of this.
const VIOLENT = 2

// Inches (10 mm) from which a whole day of plain rain gets the heavy cloud, though no one hour
// is heavy. Light rain keeps the light cloud. Keep in step with WET_DAY in SettledForecast.kt.
const WET_DAY = 0.39

// Inches of snow to an inch of water: MELTS in rainRate.js, which imports this file.
const SNOW_MELTS = 7

/** The rain in a total that counts its snow too, melted. In inches; null without a total. */
export const rainPart = (total, snow) => (total == null ? null : Math.max(0, total - (snow ?? 0) / SNOW_MELTS))

/** The inches of rain on day `i`. */
export const dayRain = (daily, i) => rainPart(daily?.precipitation_sum?.[i], daily?.snowfall_sum?.[i])

/** A day's name and icon. The name goes by its hardest hour; `inches`, how much rain falls in all, can
    only make the cloud heavier, and light rain never gets the heavy one. Leave it out for today, which goes by the hours still to come. */
export function getDayInfo(code, inches = null) {
  const info = getWeatherInfo(code)
  const plain = PLAIN_RAIN.has(code) || SHOWERS.has(code)
  if (!plain || precipTier(code) >= 3 || !(inches >= WET_DAY)) return info
  return { ...info, icon: precipTier(code) < 2 ? 'rainLight' : 'rainHeavy' }
}

// Wind strong enough to be what the day is about: "very windy" in the notifications too.
const WINDY_MPH = 30
const WINDY_GUST_MPH = 45

/** A dry sky's name and icon, or "Windy" where the wind (mph) is what you'd notice. */
export function withWind(info, code, wind, gust) {
  return code <= DRY_CODE && (wind >= WINDY_MPH || gust >= WINDY_GUST_MPH) ? { label: 'Windy', icon: 'wind' } : info
}

/** The weather now, `code`, by name and icon: withWind for `current`. */
export const currentInfo = (code, current) => withWind(
  getWeatherInfo(code, !current.is_day, current.severe_storm), code, current.wind_speed_10m, current.wind_gusts_10m)

/** A plain rain or shower code, raised to suit `rate` (in/h). Never lowered; ice, snow and thunder stay. */
function codeForRain(code, rate) {
  const showers = SHOWERS.has(code)
  if (!showers && !PLAIN_RAIN.has(code)) return code
  const [, asRain, asShowers] = HOUR_RAIN.find(([least]) => rate >= least) ?? []
  const to = showers ? (asShowers === 82 && rate < VIOLENT ? 81 : asShowers) : asRain
  return precipTier(to) > precipTier(code) ? to : code
}

// Inches of snow an hour from which it is moderate, then heavy. Keep in step with codeForSnow in SettledForecast.kt.
const HOUR_SNOW = [[1, 75, 86], [0.5, 73, 85]] // [at least, as snow, as showers]

/** A snow code, raised to suit `rate` (inches of snow an hour). Never lowered; sleet stays. */
function codeForSnow(code, rate) {
  if (!SNOW_CODES.has(code) || code === 77 || code === 68) return code
  const [, asSnow, asShowers] = HOUR_SNOW.find(([least]) => rate >= least) ?? []
  const to = code === 85 || code === 86 ? asShowers : asSnow
  return precipTier(to) > precipTier(code) ? to : code
}

/**
 * Names each hour's rain or snow by how much falls in it, then each day by its hardest hour still to
 * come, in place. The forecast's codes can say "Light Rain" over hours that bring far more,
 * and a day named any other way than its hours contradicts them. A day of rain with snow in its
 * hours is a snow day unless the rain is heavy, as in alignDailyWithHourly. Codes are at the start of
 * their hour, amounts at the end (startOfHourCodes).
 */
export function matchRainCodes(data) {
  const { hourly, daily, current } = data ?? {}
  const codes = hourly?.weather_code
  if (!codes || !hourly.time) return data
  const now = current?.time?.slice(0, 13) ?? ''
  const hardest = new Map()
  const snowiest = new Map()
  codes.forEach((code, i) => {
    // Snow counts in the amount too, melted.
    const snow = hourly.snowfall?.[i + 1] ?? 0
    const rate = (hourly.precipitation?.[i + 1] ?? 0) - snow / SNOW_MELTS
    codes[i] = codeForSnow(codeForRain(code, rate), snow)
    const time = hourly.time[i]
    const worst = SNOW_CODES.has(codes[i]) ? snowiest : SHOWERS.has(codes[i]) || PLAIN_RAIN.has(codes[i]) ? hardest : null
    if (time.slice(0, 13) < now || !worst) return
    const date = time.slice(0, 10)
    if (precipTier(codes[i]) > precipTier(worst.get(date))) worst.set(date, codes[i])
  })
  daily?.weather_code?.forEach((code, i) => {
    if (SNOW_CODES.has(code)) {
      const most = snowiest.get(daily.time?.[i])
      if (precipTier(most) > precipTier(code)) daily.weather_code[i] = most
      return
    }
    if (!SHOWERS.has(code) && !PLAIN_RAIN.has(code)) return
    const top = hardest.get(daily.time?.[i])
    const rain = precipTier(top) > precipTier(code) ? top : code
    const snow = snowiest.get(daily.time?.[i])
    daily.weather_code[i] = snow != null && (precipTier(rain) < 3 || precipTier(snow) >= 3) ? snow : rain
  })
  return data
}

export function reconcileDryCodes(data) {
  const now = data?.current?.time
  const soon = now ? nowcastEnd(now) : ''
  const fix = (codes, pops, times) => {
    if (!codes || !pops) return
    for (let i = 0; i < codes.length; i++) {
      const pop = pops[i]
      if (precipTier(codes[i]) > 0 && Number.isFinite(pop) && pop < (times?.[i] <= soon ? DRY_POP_NOW : DRY_POP)) codes[i] = DRY_CODE
    }
  }
  fix(data?.hourly?.weather_code, data?.hourly?.precipitation_probability, data?.hourly?.time)
  fix(data?.daily?.weather_code, data?.daily?.precipitation_probability_max)
  return data
}

// From this chance an hour is called wet whatever its sky, as the briefing has it (hourWet).
const LIKELY_POP = 50
const FREEZING_F = 32

/**
 * Names dry hours with a good chance of rain or snow for it, in place, and a dry day by them.
 * Open-Meteo's sky is one model run's and its chance is many runs', so they can disagree:
 * "Sunny, 82%". The next couple of hours are left to the nowcast, and fog stays fog.
 */
export function nameLikelyHours(data) {
  const { hourly, daily, current } = data ?? {}
  const codes = hourly?.weather_code
  if (!codes || !hourly.time || !hourly.precipitation_probability) return data
  const soon = current?.time ? nowcastEnd(current.time) : ''
  const named = new Map()
  codes.forEach((code, i) => {
    if (code == null || code > DRY_CODE || !(hourly.precipitation_probability[i] >= LIKELY_POP) || hourly.time[i] <= soon) return
    codes[i] = (hourly.temperature_2m?.[i] ?? 40) <= FREEZING_F ? 71 : 61
    const date = hourly.time[i].slice(0, 10)
    named.set(date, Math.max(named.get(date) ?? 0, codes[i])) // snow over rain, as for any day
  })
  daily?.weather_code?.forEach((code, i) => {
    const wet = named.get(daily.time?.[i])
    if (wet && precipTier(code) === 0) daily.weather_code[i] = wet
  })
  return data
}

/** Open-Meteo's 77 is snow grains, a very light snow. The app keeps that code for the NWS's sleet. */
export const modelCode = (code) => (code === 77 ? 71 : code)

/**
 * Open-Meteo stamps an hour's rain, and the code and chance that go with it, at the hour's
 * end; the NWS stamps its hours at their start. This moves the model's codes and chances to
 * the start, so 5 PM is what falls from 5 to 6 wherever it came from. The sky itself is the
 * model's at that moment, so it stays. Amounts are left at the end of their hour: read hour
 * i's from i + 1.
 */
export function startOfHourCodes(data) {
  const h = data?.hourly
  for (const part of [h, data?.daily]) {
    if (part?.weather_code) part.weather_code = part.weather_code.map(modelCode)
  }
  if (data?.current?.weather_code != null) data.current.weather_code = modelCode(data.current.weather_code)
  const codes = h?.weather_code
  if (codes) {
    h.weather_code = codes.map((code, i) => {
      const next = codes[i + 1]
      return next != null && (precipTier(code) > 0 || precipTier(next) > 0) ? next : code
    })
  }
  if (h?.precipitation_probability) h.precipitation_probability = h.precipitation_probability.map((pop, i, all) => all[i + 1] ?? pop)
  return data
}


// Inches per 15 min. Matches PrecipNowcast's chart thresholds.
const PRECIP_RATE = { TRACE: 0.004, LIGHT: 0.02, HEAVY: 0.08 }
// Snow is heavy at far less water: an inch of it an hour.
const SNOW_HEAVY_RATE = 0.036

// Same-family intensity ladders, indexed by tier [light, moderate, heavy/violent].
const FAMILY = {
  drizzle: [51, 53, 55],
  rain:    [61, 63, 65],
  showers: [80, 81, 82],
  snow:    [71, 73, 75],
}
const CODE_FAMILY = {
  51: 'drizzle', 53: 'drizzle', 55: 'drizzle',
  61: 'rain',    63: 'rain',    65: 'rain',
  80: 'showers', 81: 'showers', 82: 'showers',
  71: 'snow',    73: 'snow',    75: 'snow',
}
const NO_RATE_OVERRIDE = new Set([45, 48])

function rateTier(rate, snow = false) {
  if (rate >= (snow ? SNOW_HEAVY_RATE : PRECIP_RATE.HEAVY)) return 2
  if (rate >= PRECIP_RATE.LIGHT) return 1
  return 0
}

// Sky condition when nothing is falling, from cloud cover (%).
export function skyCode(cloudCover) {
  if (cloudCover == null) return 3
  if (cloudCover >= 85) return 3 // overcast
  if (cloudCover >= 40) return 2 // partly cloudy
  if (cloudCover >= 15) return 1 // mainly clear
  return 0                       // clear
}

// The sky when nothing falls: a station's or the NWS's word for it (sky_code, set in
// useWeather), else by cloud cover.
const drySky = (current) => current?.sky_code ?? skyCode(current?.cloud_cover)

// Snow and ice a station sees reaching the ground can be too shallow for the radar beam,
// so an empty radar doesn't overrule them.
const radarCanMiss = (current) =>
  current.weather_code_source === 'station'
  && (SNOW_CODES.has(current.weather_code) || FREEZING_CODES.has(current.weather_code))

const SNOW_WET_BULB_C = 0.5
const SNOW_AIR_F = 33

// Relative humidity (%) of `current`: given, or worked out from the dew point.
function humidity(current) {
  const rh = current?.relative_humidity_2m
  if (rh != null && Number.isFinite(rh)) return rh
  const t = current?.temperature_2m, td = current?.dew_point_2m
  if (t == null || td == null) return null
  const tc = (t - 32) / 1.8, tdc = (td - 32) / 1.8
  const e = (x) => Math.exp((17.625 * x) / (243.04 + x))
  return Math.min(100, 100 * (e(tdc) / e(tc)))
}

// Wet-bulb temperature in °C, or null without temperature and humidity.
export function wetBulbC(current) {
  const t = current?.temperature_2m
  const rh = humidity(current)
  if (t == null || rh == null) return null
  const T = (t - 32) / 1.8
  const RH = Math.max(5, Math.min(99, rh))
  return T * Math.atan(0.151977 * Math.sqrt(RH + 8.313659))
    + Math.atan(T + RH) - Math.atan(RH - 1.676331)
    + 0.00391838 * RH ** 1.5 * Math.atan(0.023101 * RH)
    - 4.686035
}

// Whether precipitation falling at `current` would be snow.
export function precipIsSnow(current) {
  const tw = wetBulbC(current)
  if (tw != null) return tw <= SNOW_WET_BULB_C
  return current?.temperature_2m != null && current.temperature_2m <= SNOW_AIR_F
}

// Above this wet-bulb temperature (or air temperature without a humidity) snow, sleet and ice
// have melted before they land.
const THAW_WET_BULB_C = 2.5
const THAW_AIR_F = 40
const MELTED = { 56: 51, 57: 53, 66: 61, 67: 63, 68: 61, 71: 61, 73: 63, 75: 65, 76: 65, 77: 61, 85: 80, 86: 81 }

/** A forecast's code for `current`, with snow, sleet and ice as rain where the air is too warm for them. */
export function meltedCode(code, current) {
  if (MELTED[code] == null) return code
  const tw = wetBulbC(current)
  const warm = tw != null ? tw > THAW_WET_BULB_C : current?.temperature_2m > THAW_AIR_F
  return warm ? MELTED[code] : code
}

/** What the radar should look for here: snow where the weather already says so, though it's a
    degree or two too warm by the thermometer. Snow's echo is far fainter than rain's. */
export const radarForSnow = (current) => SNOW_CODES.has(current?.weather_code) || precipIsSnow(current)

const RAIN_DBZ_STEPS = [30, 40]
const SNOW_DBZ_STEPS = [20, 28]
function step(dbz, [moderate, heavy]) {
  return dbz >= heavy ? 2 : dbz >= moderate ? 1 : 0
}
export function codeForDbz(code, dbz) {
  if (dbz == null || !Number.isFinite(dbz)) return code
  const rain = step(dbz, RAIN_DBZ_STEPS)
  const snow = step(dbz, SNOW_DBZ_STEPS)
  switch (code) {
    case 51: case 53: case 55:
      return dbz >= RAIN_DBZ_STEPS[0] ? FAMILY.rain[rain] : (dbz >= 25 ? 53 : 51)
    case 56: case 57:
      return dbz >= RAIN_DBZ_STEPS[0] ? (dbz >= 35 ? 67 : 66) : (dbz >= 25 ? 57 : 56)
    case 66: case 67:
      return dbz >= 35 ? 67 : 66
    case 61: case 63: case 65:
      return FAMILY.rain[rain]
    case 80: case 81: case 82:
      return FAMILY.showers[rain]
    case 71: case 73: case 75:
      return FAMILY.snow[snow]
    case 85: case 86:
      return snow >= 1 ? 86 : 85
    default:
      return code
  }
}

// Measured precip rate (inches/15min) at the current time from minutely_15.
export function livePrecipRate(current, minutely) {
  const times = minutely?.time, precip = minutely?.precipitation
  if (!times?.length || !precip?.length || !current?.time) return null
  let i = times.findIndex(t => t >= current.time)
  if (i < 0) i = times.length - 1
  return precip[i] ?? null
}

const NOWCAST_HORIZON_HOURS = 2

function shiftHours(localTimeStr, hours) {
  const d = new Date(`${localTimeStr.slice(0, 16)}:00Z`)
  d.setUTCHours(d.getUTCHours() + hours)
  return d.toISOString().slice(0, 16)
}

/** Through this hour the radar and nowcast have the say. Both times are the place's own clock. */
export const nowcastEnd = (now) => shiftHours(now, NOWCAST_HORIZON_HOURS)

export function nowcastHourlyCode(code, minutely, slotTimeStr, current) {
  if (precipTier(code) === 0) return code
  if (!minutely?.time?.length || !minutely?.precipitation?.length) return code
  if (!current?.time) return code
  if (current.nws_hourly) return code
  if (slotTimeStr > nowcastEnd(current.time)) return code
  if (current.weather_code_confirmed && precipTier(current.weather_code) > 0) return code
  // slotTimeStr format: "YYYY-MM-DDTHH:MM" — match all minutely entries in the same hour.
  const prefix = slotTimeStr.slice(0, 14) // "YYYY-MM-DDTHH:"
  let peak = 0, found = false
  for (let j = 0; j < minutely.time.length; j++) {
    if (minutely.time[j].startsWith(prefix)) {
      peak = Math.max(peak, minutely.precipitation[j] ?? 0)
      found = true
    }
  }
  return found && peak < PRECIP_RATE.TRACE ? drySky(current) : code
}

export function liveWeatherCode(current, minutely, radarClear = null) {
  const code = current?.weather_code
  if (code == null) return code
  // Fog gives way only to rain the radar sees overhead, and fog a station reports only to
  // more than light rain: the station would have said so.
  if (NO_RATE_OVERRIDE.has(code)
    && (radarClear !== false || (current.weather_code_confirmed && !(current.radar_dbz >= RAIN_DBZ_STEPS[0])))) return code
  if (radarClear === true && current.weather_code_source !== 'warning' && !radarCanMiss(current)) {
    return precipTier(code) > 0 ? drySky(current) : code
  }
  if (radarClear === false) {
    if (current.radar_hail) return 97
    const dbz = current.radar_dbz
    if (precipTier(code) > 0) {
      // A station or a warning keeps its own intensity; a forecast takes the radar's.
      const measured = current.weather_code_confirmed && current.weather_code_source !== 'forecast'
      if (measured || THUNDER_CODES.has(code)) return code
      return codeForDbz(code, dbz)
    }
    const forecast = current.forecast_hour_code
    if (forecast != null && precipTier(forecast) > 0 && !THUNDER_CODES.has(forecast)) return codeForDbz(forecast, dbz)
    return codeForDbz(precipIsSnow(current) ? 71 : 61, dbz)
  }
  if (current.weather_code_confirmed) return code
  const rate = livePrecipRate(current, minutely)
  if (rate == null) return code
  if (THUNDER_CODES.has(code)) {
    return rate < PRECIP_RATE.TRACE ? drySky(current) : code
  }
  const fam = CODE_FAMILY[code]
  if (fam) {
    // Code claims precipitation: if essentially nothing is falling, show the sky.
    if (rate < PRECIP_RATE.TRACE) return drySky(current)
    return FAMILY[fam][rateTier(rate, fam === 'snow')]
  }
  // Code says clear/cloudy but the nowcast shows real precip → upgrade to rain/snow.
  if (rate >= PRECIP_RATE.LIGHT) {
    const snow = precipIsSnow(current)
    return FAMILY[snow ? 'snow' : 'rain'][rateTier(rate, snow)]
  }
  return code
}

export function liveWeatherSource(current, minutely, radarClear = null) {
  const code = current?.weather_code
  if (code == null) return null
  const sky = code === current.sky_code ? current.sky_source : null
  const decided = (current.weather_code_confirmed ? current.weather_code_source : sky) ?? 'model'
  if (radarClear != null && !NO_RATE_OVERRIDE.has(code) && current.weather_code_source !== 'warning') {
    const precip = precipTier(code) > 0
    if ((radarClear === true && precip && !radarCanMiss(current)) || (radarClear === false && !precip)) return 'radar'
  }
  const live = liveWeatherCode(current, minutely, radarClear)
  if (live === code) return decided
  // Radar graded the intensity of a code it confirmed (see codeForDbz).
  if (radarClear === false && current.radar_dbz != null) return 'radar'
  return 'nowcast'
}

export function getWindDirection(degrees) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  return dirs[Math.round(degrees / 45) % 8]
}

// Goes by the whole number, as it is shown.
export function getUVLabel(value) {
  const uv = Math.round(value)
  if (uv <= 2)  return { label: 'Low',       color: 'var(--cond-green)' }
  if (uv <= 5)  return { label: 'Moderate',  color: 'var(--cond-yellow)' }
  if (uv <= 7)  return { label: 'High',      color: 'var(--cond-orange)' }
  if (uv <= 10) return { label: 'Very High', color: 'var(--cond-red)' }
  return              { label: 'Extreme',   color: 'var(--cond-purple)' }
}

const timeFmtCache = new Map()
function cachedTimeFormatter(timezone, withMinutes) {
  const key = `${timezone}|${withMinutes}`
  let fmt = timeFmtCache.get(key)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      ...(withMinutes ? { minute: '2-digit' } : {}),
      timeZone: timezone,
      hour12: true,
    })
    timeFmtCache.set(key, fmt)
  }
  return fmt
}

// The forecast's times ("2026-12-23T08:04") carry no offset: they are the place's own clock
// already, so they are shown as written. A Date would read them on the device's clock, wrong
// for a place in another zone. A time with an offset is a real instant, put in `timezone`.
const HAS_OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/i
function clockText(isoString, timezone, withMinutes) {
  return HAS_OFFSET.test(isoString)
    ? cachedTimeFormatter(timezone, withMinutes).format(new Date(isoString))
    : cachedTimeFormatter('UTC', withMinutes).format(new Date(`${isoString}Z`))
}

export function formatTime(isoString, timezone) {
  return clockText(isoString, timezone, true)
}

// Hour-only label for strip/timeline items, e.g. "3 PM".
export function formatHour(isoString, timezone) {
  return clockText(isoString, timezone, false)
}

export function toTemp(fahrenheit, unit) {
  if (unit === 'C') return Math.round((fahrenheit - 32) * 5 / 9)
  return Math.round(fahrenheit)
}

// Color stops: [°F, [r, g, b]]. The hues run one way, blue to red, so a color never
// comes back at a warmer temperature. Bright, for dark and tinted surfaces.
const TEMP_STOPS = [
  [10,  [ 90, 180, 255]],  // deep ice blue
  [32,  [ 76, 198, 255]],  // freezing, the app's sky blue
  [45,  [ 54, 211, 180]],  // cool teal
  [60,  [ 70, 213, 131]],  // mild green
  [75,  [247, 189,  80]],  // warm honey
  [85,  [255, 133,  96]],  // hot coral
  [95,  [249,  96, 140]],  // very hot raspberry
  [110, [204,  93, 232]],  // extreme purple
]

const TEMP_STOPS_LIGHT = [
  [10,  [ 37,  99, 235]],  // blue
  [32,  [  0, 131, 184]],  // sky
  [45,  [ 11, 143, 134]],  // teal
  [60,  [ 13, 144,  72]],  // green
  [75,  [181, 118,  20]],  // honey
  [85,  [201,  79,  50]],  // coral
  [95,  [192,  38,  90]],  // raspberry
  [110, [147,  51, 234]],  // purple
]

function interpolate(stops, fahrenheit) {
  const last = stops[stops.length - 1]
  if (fahrenheit <= stops[0][0]) return `rgb(${stops[0][1].join(',')})`
  if (fahrenheit >= last[0]) return `rgb(${last[1].join(',')})`
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i]
    const [t1, c1] = stops[i + 1]
    if (fahrenheit <= t1) {
      const t = (fahrenheit - t0) / (t1 - t0)
      const [r, g, b] = c0.map((v, k) => Math.round(v + t * (c1[k] - v)))
      return `rgb(${r},${g},${b})`
    }
  }
}

export function tempColor(fahrenheit) {
  return interpolate(TEMP_STOPS, fahrenheit)
}

export function tempInk(fahrenheit) {
  return `color-mix(in oklab, ${interpolate(TEMP_STOPS_LIGHT, fahrenheit)} calc(var(--temp-light, 0) * 100%), ${tempColor(fahrenheit)})`
}

/** A fill running from a low to a high, cut from the one scale, so a color is always the same temperature. */
export function tempRamp(lowF, highF, angle = '0deg') {
  const span = highF - lowF
  if (!(span > 0)) return tempInk(highF)
  const at = [lowF, ...TEMP_STOPS.map(([t]) => t).filter(t => t > lowF && t < highF), highF]
  return `linear-gradient(${angle}, ${at.map(t => `${tempInk(t)} ${((t - lowF) / span * 100).toFixed(1)}%`).join(', ')})`
}

// Dark or white, whichever reads better on a color ("rgb(r,g,b)").
const ON_DARK = 'rgb(15,23,42)', ON_WHITE = 'rgb(255,255,255)'
function luminance(rgb) {
  const [r, g, b] = rgb.match(/\d+/g).map(v => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function readableOn(rgb) {
  const l = luminance(rgb)
  return (l + 0.05) / (luminance(ON_DARK) + 0.05) >= 1.05 / (l + 0.05) ? ON_DARK : ON_WHITE
}

/** The ink for a number on a ground filled with `tempInk` of the same temperature. */
export function tempOnInk(fahrenheit) {
  const light = readableOn(interpolate(TEMP_STOPS_LIGHT, fahrenheit))
  return `color-mix(in oklab, ${light} calc(var(--temp-light, 0) * 100%), ${readableOn(tempColor(fahrenheit))})`
}

/** The heat glow starts here, and the frozen one from here down (°F): only for the extremes. */
export const GLOW_FROM = 90
export const FROST_FROM = 15

export function tempStyle(fahrenheit, colorCoding, scale = 1, glow = true, frost = true) {
  if (!colorCoding) return undefined
  const style = { color: tempInk(fahrenheit) }
  if (glow && fahrenheit >= GLOW_FROM) {
    const t = Math.min((fahrenheit - GLOW_FROM) / 20, 1)
    style.textShadow = `0 0 ${(8 + t * 24) * scale}px currentColor`
  } else if (frost && fahrenheit <= FROST_FROM) {
    const t = Math.min((FROST_FROM - fahrenheit) / 25, 1)
    const blur = (6 + t * 16) * scale
    style.textShadow =
      `0 0 ${blur * 0.5}px rgba(255,255,255,${0.35 + t * 0.4}), ` +
      `0 0 ${blur}px rgba(130,200,255,${0.5 + t * 0.5})`
  }
  return style
}

export const SUN_YELLOW = '#eab308'
export const SUN_ORANGE = '#f97316'
// The moon's colour in the Sun views, from sunset to sunrise: a soft moonlit indigo.
export const MOON_TINT = '#818cf8'

export function sunColor(progress) {
  const p = Math.max(0, Math.min(1, progress))
  const alt = Math.sin(p * Math.PI) // 0 at the horizon, 1 at solar noon
  const orange = [249, 115, 22]
  const yellow = [234, 179, 8]
  const c = orange.map((ch, i) => Math.round(ch + alt * (yellow[i] - ch)))
  return `rgb(${c[0]},${c[1]},${c[2]})`
}

// Days of the forecast shown at full strength. Past this the models drift apart and
// (in the US) the NWS forecast no longer checks them, so the lists draw them lighter.
export const FIRM_DAYS = 7

/**
 * The hours with the one under way, at index `i`, as it is now. The forecast can have a storm
 * this hour while it's dry outside, and the words about today have to agree with the reading.
 */
export function hourlyAsNow(hourly, i, liveCode) {
  if (liveCode == null || !(i >= 0) || !hourly?.weather_code) return hourly
  const put = (list, value) => list.map((v, k) => (k === i ? value : v))
  const pop = hourly.precipitation_probability
  return {
    ...hourly,
    weather_code: put(hourly.weather_code, liveCode),
    ...(Number.isFinite(pop?.[i]) && { precipitation_probability: put(pop, precipTier(liveCode) > 0 ? Math.max(pop[i], 90) : 0) }),
  }
}

/** Whether rain (or snow, by `id`) is coming down now, by the live weather code. */
export function fallsNow(id, liveCode) {
  const snow = SNOW_CODES.has(liveCode)
  return id === 'snow' ? snow : precipTier(liveCode) > 0 && !snow
}
