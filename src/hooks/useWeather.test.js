import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  parseNWSIcon, pickMoreSevere, parseWindMph, nwsLocalKey,
  dedupeAlerts, collapseAlerts, distanceKm,
  obsToWmoCode, obsIsDry, preferForecastHour, confirmCurrentCode,
  nwsFieldHorizons, nwsPeriodIcon, stampStationReading, stampSky, visibilityToMeters, markFog, dailyRangeFromHours,
} from './useWeather'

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
    expect(nwsPeriodIcon(period('blizzard', 'Heavy Snow and Blowing Snow'))).toBe('blizzard')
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
  it("shows the station's sky over the model's", () => {
    const data = place()
    stampSky(data, [report()])
    expect(data.current).toMatchObject({ weather_code: 3, sky_source: 'station', station_id: 'KDEN', cloud_cover: 95 })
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
