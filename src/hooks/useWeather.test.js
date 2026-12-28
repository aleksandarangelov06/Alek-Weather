import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  parseNWSIcon, pickMoreSevere, parseWindMph, nwsLocalKey,
  dedupeAlerts, collapseAlerts, distanceKm,
  obsToWmoCode, obsIsDry, preferForecastHour, confirmCurrentCode,
  nwsFieldHorizons, nwsPeriodIcon, stampStationReading, meltCurrent, stampSky, stampFog, applyRadar, alignDailyWithHourly, visibilityToMeters, markFog, dailyRangeFromHours,
} from './useWeather'
import { liveWeatherCode } from '../utils/weatherCodes'

const NOW = new Date('2026-07-16T18:00:00Z')
const minutesAgo = (m) => new Date(NOW.getTime() - m * 60000).toISOString()

describe('dailyRangeFromHours', () => {
  const day = (date, temps) => ({ time: temps.map((_, h) => `${date}T${String(h).padStart(2, '0')}:00`), temps })
  const make = (temps, now) => {
    const a = day('2026-12-22', temps), b = day('2026-12-23', [40, 41])
    return {
      current: { time: '2026-12-22T23:15', temperature_2m: now },
      hourly: { time: [...a.time, ...b.time], temperature_2m: [...a.temps, ...b.temps] },
      daily: { time: ['2026-12-22', '2026-12-23'], temperature_2m_max: [68, 50], temperature_2m_min: [66, 35] },
    }
  }
  const temps = Array.from({ length: 24 }, (_, h) => 50 + h)
  it("takes a date's high and low from its own hours", () => {
    const data = make(temps, 60)
    dailyRangeFromHours(data)
    expect(data.daily.temperature_2m_min).toEqual([50, 35])
    expect(data.daily.temperature_2m_max).toEqual([73, 50])
  })
  it('never leaves the temperature now outside today', () => {
    const cold = make(temps, 45), short = make([66, 67], 61)
    dailyRangeFromHours(cold)
    dailyRangeFromHours(short)
    expect(cold.daily.temperature_2m_min[0]).toBe(45)
    expect(short.daily.temperature_2m_min[0]).toBe(61)
  })
  it('leaves a load with no daily section alone', () => {
    expect(() => dailyRangeFromHours({ hourly: { time: [], temperature_2m: [] } })).not.toThrow()
  })
})

describe('parseNWSIcon', () => {
  it('reads the condition out of an icon URL', () => {
    expect(parseNWSIcon('https://api.weather.gov/icons/land/day/rain,40?size=small')).toBe('rain')
  })
  it('picks the more severe of two conditions', () => {
    expect(parseNWSIcon('https://api.weather.gov/icons/land/day/ovc/tsra,60')).toBe('tsra')
  })
  it('returns null for nothing or garbage', () => {
    expect(parseNWSIcon(null)).toBeNull()
    expect(parseNWSIcon('not a url')).toBeNull()
  })
})

describe('pickMoreSevere', () => {
  it('ranks widespread storms above isolated ones (coverage, not intensity)', () => {
    expect(pickMoreSevere('tsra_hi', 'tsra')).toBe('tsra')
    expect(pickMoreSevere('rain_showers_hi', 'rain')).toBe('rain')
  })
  it('keeps the known code when the other is unknown or missing', () => {
    expect(pickMoreSevere('rain', 'mystery')).toBe('rain')
    expect(pickMoreSevere('rain', null)).toBe('rain')
  })
})

describe('parseWindMph', () => {
  it('takes the upper bound of a range', () => {
    expect(parseWindMph('10 to 15 mph')).toBe(15)
    expect(parseWindMph('5 mph')).toBe(5)
    expect(parseWindMph('')).toBeNull()
  })
})

describe('nwsLocalKey', () => {
  it('converts an offset timestamp to the local hour key Open-Meteo uses', () => {
    expect(nwsLocalKey('2026-07-16T18:00:00-04:00', 'America/New_York')).toBe('2026-07-16T18:00')
    expect(nwsLocalKey('2026-07-16T22:00:00Z', 'America/New_York')).toBe('2026-07-16T18:00')
  })
})

describe('nwsFieldHorizons', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW) })
  afterEach(() => { vi.useRealTimers() })

  // Back-to-back spans of the given lengths, from NOW (18:00Z) unless told otherwise.
  const series = (spans, from = NOW) => {
    let at = from.getTime()
    return {
      values: spans.map((hours, i) => {
        const validTime = `${new Date(at).toISOString()}/PT${hours}H`
        at += hours * 3600000
        return { validTime, value: i }
      }),
    }
  }
  const hourly = (n) => Array(n).fill(1)
  const gustHorizon = (spans, from) =>
    nwsFieldHorizons({ windGust: series(spans, from) }, 'UTC').wind_gusts_10m

  it('reads past a calm run that hourly values follow', () => {
    expect(gustHorizon([...hourly(5), 7, ...hourly(12)])).toBeNull()
  })
  it('reads past a calm run that is already under way', () => {
    expect(gustHorizon([11, ...hourly(12)], new Date('2026-07-16T15:00:00Z'))).toBeNull()
  })
  it('stops where the 6-hour blocks begin, not at the calm run before them', () => {
    // 5 + 7 + 6 hours after 18:00
    expect(gustHorizon([...hourly(5), 7, ...hourly(6), 6, 6, 12, 6])).toBe('2026-07-17T12:00')
  })
  it('is not carried through the blocks by shorter pieces among them', () => {
    expect(gustHorizon([...hourly(6), 6, 3, 3, 6, 1, 1, 6, 4])).toBe('2026-07-17T00:00')
  })
  it('starts at the current hour when it is all blocks', () => {
    expect(gustHorizon([12, 6, 6], new Date('2026-07-16T12:00:00Z'))).toBe('2026-07-16T18:00')
  })
  it('goes by the finest element behind a field', () => {
    const grid = { weather: series([24, 6, 6]), skyCover: series([...hourly(24), 6, 6]) }
    expect(nwsFieldHorizons(grid, 'UTC').weather_code).toBe('2026-07-17T18:00')
  })
})

describe('distanceKm', () => {
  it('is close to the real distance at station ranges', () => {
    // Bel Air MD to Martin State Airport (KMTN) is ~23 km.
    const d = distanceKm(39.536, -76.348, 39.326, -76.414)
    expect(d).toBeGreaterThan(21)
    expect(d).toBeLessThan(25)
  })
})

describe('dedupeAlerts', () => {
  it('drops alerts superseded by an update', () => {
    const original = { id: 'a', properties: { id: 'a', event: 'Flood Warning', areaDesc: 'X', sent: '2026-07-16T10:00:00Z' } }
    const update = {
      id: 'b',
      properties: { id: 'b', event: 'Flood Warning', areaDesc: 'X', sent: '2026-07-16T12:00:00Z', references: [{ identifier: 'a' }] },
    }
    expect(dedupeAlerts([original, update]).map((f) => f.id)).toEqual(['b'])
  })
  it('keeps only the newest of the same event and area', () => {
    const older = { id: '1', properties: { event: 'Heat Advisory', areaDesc: 'Y', sent: '2026-07-16T08:00:00Z' } }
    const newer = { id: '2', properties: { event: 'Heat Advisory', areaDesc: 'Y', sent: '2026-07-16T09:00:00Z' } }
    expect(dedupeAlerts([older, newer]).map((f) => f.id)).toEqual(['2'])
  })
})

describe('collapseAlerts', () => {
  it('keeps the most urgent alert per hazard and keeps distinct hazards apart', () => {
    const watch = { id: 'w', properties: { event: 'Severe Thunderstorm Watch', severity: 'Severe' } }
    const warning = { id: 'W', properties: { event: 'Severe Thunderstorm Warning', severity: 'Severe' } }
    const flood = { id: 'f', properties: { event: 'Flood Warning', severity: 'Moderate' } }
    const ids = collapseAlerts([watch, warning, flood]).map((f) => f.id).sort()
    expect(ids).toEqual(['W', 'f'])
  })
})

describe('station observations', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW) })
  afterEach(() => { vi.useRealTimers() })

  it('reads measured rain by intensity', () => {
    const obs = { timestamp: minutesAgo(10), presentWeather: [{ weather: 'rain', intensity: 'heavy' }] }
    expect(obsToWmoCode(obs)).toBe(65)
  })
  it('retires a thunder claim after 25 minutes but keeps the rain under it', () => {
    const obs = {
      timestamp: minutesAgo(30),
      presentWeather: [{ weather: 'thunderstorms' }, { weather: 'rain', intensity: 'light' }],
    }
    expect(obsToWmoCode(obs)).toBe(61)
  })
  it('names hail for 15 minutes, then the storm that brought it', () => {
    const presentWeather = [{ weather: 'thunderstorms' }, { weather: 'hail' }]
    expect(obsToWmoCode({ timestamp: minutesAgo(10), presentWeather })).toBe(97)
    expect(obsToWmoCode({ timestamp: minutesAgo(20), presentWeather })).toBe(95)
  })
  it("keeps hail seen now over a warning's storm, and takes it from the radar", () => {
    const warned = { current: { weather_code: 97, weather_code_confirmed: true, weather_code_source: 'station', forecast_hour_code: 95 } }
    confirmCurrentCode(warned, [{ properties: { event: 'Severe Thunderstorm Warning', severity: 'Severe' } }])
    expect(warned.current.weather_code).toBe(97)
    const overhead = { source: 'mrms', sampledAt: NOW.getTime(), sweeps: [{ time: NOW.getTime(), points: [56, 55, 54, 53, 52] }] }
    const shown = (hail) => {
      const { current, radarClear } = applyRadar({ current: { weather_code: 95, temperature_2m: 78, relative_humidity_2m: 80 } }, { ...overhead, hail })
      return liveWeatherCode(current, null, radarClear)
    }
    expect([shown(true), shown(false)]).toEqual([97, 95])
  })
  it('drops precipitation reports older than 45 minutes', () => {
    expect(obsToWmoCode({ timestamp: minutesAgo(50), textDescription: 'Light Rain' })).toBeNull()
  })
  it('lets snow stand longer than rain', () => {
    expect(obsToWmoCode({ timestamp: minutesAgo(60), textDescription: 'Light Snow' })).toBe(71)
  })
  it('lets fog stand for 75 minutes', () => {
    expect(obsToWmoCode({ timestamp: minutesAgo(60), textDescription: 'Fog/Mist' })).toBe(45)
  })
  it('ignores sky-cover-only reports', () => {
    expect(obsToWmoCode({ timestamp: minutesAgo(5), textDescription: 'Partly Cloudy' })).toBeNull()
  })
  it('treats a recent sky-only report as dry, and an empty one as no evidence', () => {
    expect(obsIsDry({ timestamp: minutesAgo(50), textDescription: 'Partly Cloudy' })).toBe(true)
    expect(obsIsDry({ timestamp: minutesAgo(5), textDescription: '' })).toBe(false)
    expect(obsIsDry({ timestamp: minutesAgo(5), textDescription: 'Rain' })).toBe(false)
  })
})

describe('preferForecastHour', () => {
  const base = () => ({ current: { nws_hourly: true, weather_code: 2, forecast_hour_code: 95, forecast_hour_pop: 70 } })

  it('promotes a confident convective forecast over the model', () => {
    const data = base()
    preferForecastHour(data)
    expect(data.current).toMatchObject({ weather_code: 95, model_weather_code: 2, weather_code_source: 'forecast' })
  })
  it('leaves a low-confidence hour alone', () => {
    const data = base()
    data.current.forecast_hour_pop = 30
    preferForecastHour(data)
    expect(data.current.weather_code).toBe(2)
  })
  it('leaves fog up until the radar sees the rain, but not for snow', () => {
    const fog = (forecast_hour_code) => ({ current: { nws_hourly: true, weather_code: 45, sky_code: 45, forecast_hour_code, forecast_hour_pop: 60, temperature_2m: 63 } })
    const rain = fog(61)
    preferForecastHour(rain)
    expect(rain.current.weather_code).toBe(45)
    const snow = fog(71)
    preferForecastHour(snow)
    expect(snow.current.weather_code).toBe(71)
  })
  it('never overrides a station measurement or a non-US reading', () => {
    const measured = base()
    measured.current.weather_code_confirmed = true
    preferForecastHour(measured)
    expect(measured.current.weather_code).toBe(2)

    const abroad = base()
    abroad.current.nws_hourly = false
    preferForecastHour(abroad)
    expect(abroad.current.weather_code).toBe(2)
  })
})

describe('confirmCurrentCode', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW) })
  afterEach(() => { vi.useRealTimers() })

  const warning = (event, extra = {}) => ({ properties: { event, severity: 'Severe', ...extra } })

  it('trusts the forecast storm code while a severe warning is active', () => {
    const data = { current: { weather_code: 1, forecast_hour_code: 95 } }
    confirmCurrentCode(data, [warning('Severe Thunderstorm Warning')])
    expect(data.current).toMatchObject({ weather_code: 95, weather_code_source: 'warning', severe_storm: true })
  })
  it('ignores watches and expired warnings', () => {
    const data = { current: { weather_code: 1, forecast_hour_code: 95 } }
    confirmCurrentCode(data, [
      warning('Severe Thunderstorm Watch'),
      warning('Severe Thunderstorm Warning', { expires: minutesAgo(5) }),
    ])
    expect(data.current.weather_code).toBe(1)
  })
})

describe('mixed winter icons', () => {
  const icon = (path) => parseNWSIcon(`https://api.weather.gov/icons/land/day/${path}?size=small`)
  it('puts ice before plain rain and snow', () => {
    expect(icon('rain,80/fzra,60')).toBe('fzra')
    expect(icon('rain,80/rain_fzra,60')).toBe('rain_fzra')
    expect(icon('snow,80/rain_sleet,60')).toBe('rain_sleet')
    expect(pickMoreSevere('rain', 'snow_fzra')).toBe('snow_fzra')
    expect(pickMoreSevere('rain_snow', 'bkn')).toBe('rain_snow')
  })
})

describe('nwsPeriodIcon', () => {
  const period = (icons, shortForecast) => ({ icon: `https://api.weather.gov/icons/land/day/${icons}?size=medium`, shortForecast })

  it('shows the sky when snow is only blowing around', () => {
    expect(nwsPeriodIcon(period('bkn/blizzard', 'Partly Sunny then Patchy Blowing Snow'))).toBe('bkn')
    expect(nwsPeriodIcon(period('blizzard', 'Areas Of Blowing Snow'))).toBe('bkn')
  })
  it('keeps what is falling along with the blowing snow', () => {
    expect(nwsPeriodIcon(period('blizzard', 'Light Snow and Patchy Blowing Snow'))).toBe('snow')
    expect(nwsPeriodIcon(period('fzra,60/blizzard', 'Freezing Rain then Blowing Snow'))).toBe('fzra')
  })
  it('keeps a real blizzard, and any other icon', () => {
    expect(nwsPeriodIcon(period('blizzard', 'Blizzard'))).toBe('blizzard')
    expect(nwsPeriodIcon(period('blizzard', 'Heavy Snow and Blowing Snow'))).toBe('heavy_snow')
    expect(nwsPeriodIcon(period('rain,40', 'Rain'))).toBe('rain')
    expect(nwsPeriodIcon(undefined)).toBeNull()
  })
})

describe('visibility', () => {
  it('turns feet into meters, once', () => {
    const data = {
      current_units: { visibility: 'ft' }, current: { visibility: 1640.42 },
      hourly_units: { visibility: 'ft' }, hourly: { visibility: [3280.84, null] },
    }
    visibilityToMeters(visibilityToMeters(data))
    expect(data.current.visibility).toBeCloseTo(500, 1)
    expect(data.hourly.visibility[0]).toBeCloseTo(1000, 1)
    expect(data.hourly.visibility[1]).toBeNull()
  })
  it('calls fog from it under a dry code, but not smoke or rain', () => {
    const data = markFog({
      current: { weather_code: 3, visibility: 500, relative_humidity_2m: 99 },
      hourly: { weather_code: [3, 3, 61, 2], visibility: [400, 400, 400, 9000], relative_humidity_2m: [98, 30, 98, 98] },
    })
    expect(data.current.weather_code).toBe(45)
    expect(data.hourly.weather_code).toEqual([45, 3, 61, 2])
  })
})

describe('station reading over the forecast hour', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW) })
  afterEach(() => { vi.useRealTimers() })

  const q = (value, qualityControl = 'V') => ({ value, qualityControl })
  const report = (over = {}) => ({
    stationId: 'KDEN', stationName: 'Denver', timestamp: minutesAgo(40), elevation: { value: 1656 },
    temperature: q(-3), dewpoint: q(-12), relativeHumidity: q(50), windChill: q(-7.5), heatIndex: q(null),
    visibility: q(16093.44, 'C'), cloudLayers: [{ amount: 'FEW' }, { amount: 'OVC' }], ...over,
  })
  const place = () => ({
    timezone: 'UTC', elevation: 1615,
    current: { nws_hourly: true, weather_code: 0, forecast_hour_code: 2, cloud_cover: 47, temperature_2m: 31, apparent_temperature: 22, visibility: 40000 },
    hourly: { time: ['2026-07-16T18:00', '2026-07-16T19:00'], temperature_2m: [31, 30] },
  })

  it('puts the measured temperature and feels-like on now, and only now', () => {
    const data = place()
    stampStationReading(data, [report()])
    expect(data.current.temperature_2m).toBeCloseTo(26.6)
    expect(data.current.apparent_temperature).toBeCloseTo(18.5)
    expect(data.current.visibility).toBe(40000) // 10 miles only means "at least"
    expect(data.hourly.temperature_2m[0]).toBeCloseTo(26.6)
    expect(data.hourly.temperature_2m[1]).toBe(30)
  })
  it('passes over a station that is stale, far above, or rejected', () => {
    const data = place()
    stampStationReading(data, [
      report({ timestamp: minutesAgo(90) }), report({ elevation: { value: 2400 } }), report({ temperature: q(-40, 'X') }),
    ])
    expect(data.current.temperature_2m).toBe(31)
  })
  it('takes the short visibility a station measures', () => {
    const data = place()
    stampStationReading(data, [report({ visibility: q(800, 'C') })])
    expect(data.current.visibility).toBe(800)
  })
  it('rounds the humidity a station works out to a whole percent', () => {
    const data = place()
    stampStationReading(data, [report({ relativeHumidity: q(83.767625846462) })])
    expect(data.current.relative_humidity_2m).toBe(84)
  })
  it('names smoke or haze over the clouds, unless the station sees far', () => {
    const sky = (extra, hour = 3) => {
      const data = place()
      Object.assign(data.current, { nws_hourly: true, forecast_hour_code: hour })
      stampSky(data, [report(extra)])
      return data.current
    }
    expect(sky({ presentWeather: [{ weather: 'smoke' }] })).toMatchObject({ weather_code: 4, sky_code: 4, sky_source: 'station' })
    expect(sky({ visibility: q(6000) }, 5)).toMatchObject({ weather_code: 5, sky_source: 'forecast' })
    expect(sky({ visibility: q(16093) }, 5).weather_code).toBe(3)
  })
  it("shows the station's sky over the model's", () => {
    const data = place()
    stampSky(data, [report()])
    expect(data.current).toMatchObject({ weather_code: 3, sky_source: 'station', station_id: 'KDEN', cloud_cover: 95 })
  })
  it('keeps a covered sky when the station only sees a gap in it', () => {
    const read = (amount, cloud_cover, forecast_hour_code = 3) => {
      const data = place()
      Object.assign(data.current, { cloud_cover, weather_code: 3, forecast_hour_code })
      stampSky(data, [report({ cloudLayers: [{ amount }] })])
      return data.current
    }
    expect(read('SCT', 92)).toMatchObject({ weather_code: 3, sky_code: 3, sky_source: 'forecast', cloud_cover: 92 })
    expect(read('SCT', 81)).toMatchObject({ weather_code: 3 }) // the NWS's "Mostly Cloudy"
    expect(read('SCT', 60, 2)).toMatchObject({ weather_code: 2, sky_source: 'station' })
    expect(read('CLR', 92)).toMatchObject({ weather_code: 0, sky_source: 'station' })
  })
  it('calls saturated air under very low cloud fog, whatever its sensor sees', () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false }))) // the sensor's past
    const lowCloud = (base, humidity = 100) => report({
      relativeHumidity: q(humidity), visibility: q(11265, 'C'), cloudLayers: [{ amount: 'OVC', base: { value: base } }],
    })
    const read = (obs, over = {}) => {
      const data = place()
      Object.assign(data.current, over)
      stampStationReading(data, [obs])
      stampSky(data, [obs])
      stampFog(data, [obs])
      return data.current
    }
    expect(read(lowCloud(60.96))).toMatchObject({ weather_code: 45, sky_code: 45, visibility: 1609 })
    expect(read(lowCloud(91.44))).toMatchObject({ weather_code: 45, visibility: 3218.688 })
    expect(read(lowCloud(300))).toMatchObject({ weather_code: 3, visibility: 11265 })
    expect(read(lowCloud(60.96, 85))).toMatchObject({ weather_code: 3, visibility: 11265 })
    // Rain stays rain, with fog under it.
    expect(read(lowCloud(60.96), { weather_code: 61 })).toMatchObject({ weather_code: 61, sky_code: 45, visibility: 1609 })
    vi.unstubAllGlobals()
  })
  it('weighs the stations around in damp air, and says it is an estimate', () => {
    const data = place()
    const near = report({ relativeHumidity: q(100), visibility: q(11265, 'C'), cloudLayers: [{ amount: 'OVC', base: { value: 122 } }] })
    const foggy = report({ stationId: 'KFOG', relativeHumidity: q(100), visibility: q(400, 'C'), cloudLayers: [] })
    stampStationReading(data, [near])
    stampSky(data, [near])
    stampFog(data, [near], [{ obs: near, km: 13 }, { obs: foggy, km: 13 }, { obs: report({ timestamp: minutesAgo(90) }), km: 14 }])
    expect(data.current).toMatchObject({ weather_code: 45, visibility_estimated: true })
    expect(data.current.visibility / 1609.344).toBeCloseTo(1.5)
  })
  it("falls back to the NWS hour's sky, and leaves falling rain alone", () => {
    const data = place()
    stampSky(data, [])
    expect(data.current).toMatchObject({ weather_code: 2, sky_source: 'forecast' })
    const wet = place()
    wet.current.weather_code = 61
    stampSky(wet, [report()])
    expect(wet.current).toMatchObject({ weather_code: 61, sky_code: 3 })
  })
})

describe('fog against the radar', () => {
  // Over Bel Air at 3:08 PM on December 24, 2026: fog, and rain only 8 miles south.
  const echo = (points) => ({ source: 'mrms', sweeps: [{ time: 1, points }] })
  const shown = (current, points) => {
    const data = applyRadar({ current: { sky_code: 45, temperature_2m: 63, relative_humidity_2m: 100, ...current } }, echo(points))
    return liveWeatherCode(data.current, null, data.radarClear)
  }
  const FAINT = [11, 13, 17, 18, 7]
  const station = { weather_code: 61, weather_code_confirmed: true, weather_code_source: 'station' }

  it('keeps the fog under a faint echo, whoever said light rain', () => {
    expect(shown({ weather_code: 45, forecast_hour_code: 61 }, FAINT)).toBe(45)
    expect(shown({ weather_code: 61 }, FAINT)).toBe(45)
    expect(shown(station, FAINT)).toBe(45)
    expect(shown({ weather_code: 45, forecast_hour_code: 61 }, [13, 14, 15, 16, 17])).toBe(45)
  })
  it('shows rain the radar really sees', () => {
    expect(shown({ weather_code: 45, forecast_hour_code: 61 }, [24, 25, 23, 26, 24])).toBe(61)
    expect(shown(station, [24, 25, 23, 26, 24])).toBe(61)
  })
  it('keeps fog a station reports unless the rain overhead is more than light', () => {
    const fog = { ...station, weather_code: 45 }
    expect(shown(fog, [24, 25, 23, 26, 24])).toBe(45)
    expect(shown(fog, [36, 37, 35, 36, 38])).toBe(63)
  })
  it('changes nothing without fog', () => {
    expect(shown({ weather_code: 61, sky_code: 3 }, FAINT)).toBe(61)
    expect(shown({ ...station, sky_code: 3 }, FAINT)).toBe(61)
  })
})

describe('alignDailyWithHourly', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-24T15:30:00Z')) })
  afterEach(() => { vi.useRealTimers() })

  it('leaves snow before dawn to the day it falls on', () => {
    const hour = (d, h) => `2026-12-${d}T${String(h).padStart(2, '0')}:00`
    const time = [24, 25].flatMap((d) => Array.from({ length: 24 }, (_, h) => hour(d, h)))
    const snowy = (t) => t >= hour(25, 2) && t < hour(25, 6)
    const hourly = {
      time,
      weather_code: time.map((t) => (snowy(t) ? 71 : t < hour(25, 2) ? 61 : 1)),
      precipitation_probability: time.map((t) => (snowy(t) ? 90 : t < hour(25, 2) ? 60 : 0)),
    }
    // As the NWS's day and night periods leave them.
    const daily = { time: ['2026-12-24', '2026-12-25'], weather_code: [71, 2], precipitation_probability_max: [100, 4] }
    alignDailyWithHourly(daily, hourly, null, { time: hour(24, 15), nws_hourly: true }, 'UTC', null)
    expect(daily.weather_code).toEqual([61, 71])
    expect(daily.precipitation_probability_max).toEqual([60, 90])
  })
})

describe('rain the forecast calls sleet or snow', () => {
  // Over Bel Air at 3:52 PM on December 27, 2026: 42 degrees, light rain, and an NWS hour of
  // "Slight Chance Sleet" with the rain-and-snow icon.
  const shown = (current) => {
    const data = { current: { weather_code: 3, forecast_hour_code: 71, cloud_cover: 100, ...current } }
    meltCurrent(data)
    applyRadar(data, { source: 'mrms', sweeps: [{ time: 1, points: [29, 28, 29, 28, 29] }] })
    return liveWeatherCode(data.current, null, data.radarClear)
  }

  it('is rain where the air is too warm for snow', () => {
    expect(shown({ temperature_2m: 42, relative_humidity_2m: 78 })).toBe(61)
  })
  it('stays snow near freezing, and where a station sees it', () => {
    expect(shown({ temperature_2m: 34, relative_humidity_2m: 90 })).toBe(75)
    const seen = { weather_code: 71, weather_code_confirmed: true, weather_code_source: 'station' }
    expect(shown({ ...seen, temperature_2m: 42, relative_humidity_2m: 78 })).toBe(71)
  })
})

describe('light snow against the radar', () => {
  // Over Bel Air at 3:35 AM on December 25, 2026: 36 degrees, light snow, and an echo of 7 dBZ.
  const shown = (code, points) => {
    const data = applyRadar({ current: {
      sky_code: 3, temperature_2m: 36, relative_humidity_2m: 90, weather_code: code, model_weather_code: 3,
      weather_code_confirmed: true, weather_code_source: 'forecast',
    } }, { source: 'mrms', sweeps: [{ time: 1, points }] })
    return liveWeatherCode(data.current, null, data.radarClear)
  }
  const FAINT = [7, 7, 6.7, 7, 5.8]

  it('keeps forecast snow under a faint echo, a little above freezing', () => {
    expect(shown(71, FAINT)).toBe(71)
  })
  it('still clears rain that faint, and snow with nothing overhead', () => {
    expect(shown(61, FAINT)).toBe(3)
    expect(shown(71, Array(5).fill(-Infinity))).toBe(3)
  })
})
