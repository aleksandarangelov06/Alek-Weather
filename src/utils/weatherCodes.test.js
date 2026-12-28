import { describe, it, expect } from 'vitest'
import { wetBulbC, precipIsSnow, codeForDbz, getDayInfo, liveWeatherCode, nameLikelyHours, liveWeatherSource, reconcileDryCodes, startOfHourCodes, tempInk, tempOnInk, tempRamp, withWind, currentInfo } from './weatherCodes'

describe('wet-bulb rain or snow', () => {
  it('matches a saturated wet-bulb to the air temperature', () => {
    expect(wetBulbC({ temperature_2m: 50, relative_humidity_2m: 99 })).toBeCloseTo(10, 0)
  })

  it('calls snow above freezing when the air is dry enough', () => {
    // 35°F at 60%: wet-bulb about -0.5°C. Air temperature alone said rain.
    expect(precipIsSnow({ temperature_2m: 35, relative_humidity_2m: 60 })).toBe(true)
    // 35°F nearly saturated: wet-bulb about 1.5°C, rain.
    expect(precipIsSnow({ temperature_2m: 35, relative_humidity_2m: 98 })).toBe(false)
  })

  it('works from the dew point when humidity is missing', () => {
    expect(precipIsSnow({ temperature_2m: 35, dew_point_2m: 23 })).toBe(true)
  })

  it('falls back to the air temperature without either', () => {
    expect(precipIsSnow({ temperature_2m: 33 })).toBe(true)
    expect(precipIsSnow({ temperature_2m: 34 })).toBe(false)
  })
})

describe('getDayInfo', () => {
  it('gives a day with a lot of rain the heavy cloud, and keeps its name', () => {
    expect(getDayInfo(63, 0.4)).toEqual({ label: 'Moderate Rain', icon: 'rainHeavy' })
    // Light all day: however much adds up, the light cloud.
    expect(getDayInfo(61, 0.47)).toEqual({ label: 'Light Rain', icon: 'rainLight' })
    expect(getDayInfo(80, 0.4).icon).toBe('rainLight')
    expect(getDayInfo(63, 0.2).icon).toBe('rain')
    expect(getDayInfo(63).icon).toBe('rain')
  })
  it('leaves storms, snow, ice and dry skies alone', () => {
    for (const [code, icon] of [[95, 'storm'], [71, 'snowLight'], [73, 'snow'], [75, 'snowHeavy'], [67, 'freezing'], [82, 'rainHeavy'], [3, 'cloud']]) {
      expect(getDayInfo(code, 2).icon).toBe(icon)
    }
  })
})

describe('tempRamp', () => {
  it('passes through every color of the scale between the low and the high', () => {
    const ramp = tempRamp(30, 66)
    for (const t of [30, 32, 45, 60, 66]) expect(ramp).toContain(tempInk(t))
    expect(ramp).toContain(`${tempInk(30)} 0.0%`)
    expect(ramp).toContain(`${tempInk(66)} 100.0%`)
  })

  it('is one color for a day with no range', () => {
    expect(tempRamp(50, 50)).toBe(tempInk(50))
  })
})

describe('the temperature colors', () => {
  const hue = (rgb) => {
    const [r, g, b] = rgb.match(/\d+/g).map(Number)
    const max = Math.max(r, g, b), d = max - Math.min(r, g, b)
    const h = max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4
    return h * 60
  }
  it('run one way from blue to red, in light and dark', () => {
    for (let f = 11; f <= 95; f++) {
      const cooler = tempInk(f - 1).match(/rgb\([\d,]+\)/g), warmer = tempInk(f).match(/rgb\([\d,]+\)/g)
      // A degree of slack, for rounding.
      warmer.forEach((c, i) => expect(hue(c)).toBeLessThan(hue(cooler[i]) + 1))
    }
  })
})

describe('codeForDbz', () => {
  it('grades rain by strength within its own family', () => {
    expect(codeForDbz(65, 24)).toBe(61)
    expect(codeForDbz(61, 34)).toBe(63)
    expect(codeForDbz(61, 44)).toBe(65)
    expect(codeForDbz(82, 25)).toBe(80)
  })

  it('turns drizzle with a rain-strength echo into rain', () => {
    expect(codeForDbz(51, 22)).toBe(51)
    expect(codeForDbz(55, 34)).toBe(63)
  })

  it('grades snow on its own, lower lines', () => {
    expect(codeForDbz(75, 16)).toBe(71)
    expect(codeForDbz(71, 24)).toBe(73)
    expect(codeForDbz(71, 30)).toBe(75)
  })

  it('leaves thunder and codes without a strength alone', () => {
    expect(codeForDbz(95, 50)).toBe(95)
    expect(codeForDbz(63, null)).toBe(63)
  })
})

describe('liveWeatherCode with radar strength', () => {
  const base = { time: '2026-07-16T18:00', cloud_cover: 90, temperature_2m: 70, relative_humidity_2m: 80 }

  it("grades a model's heavy rain down to what the radar sees", () => {
    const current = { ...base, weather_code: 65, radar_dbz: 24 }
    expect(liveWeatherCode(current, null, false)).toBe(61)
    expect(liveWeatherSource(current, null, false)).toBe('radar')
  })

  it("keeps a station's own report of how hard it is falling", () => {
    const current = { ...base, weather_code: 65, radar_dbz: 24, weather_code_confirmed: true, weather_code_source: 'station' }
    expect(liveWeatherCode(current, null, false)).toBe(65)
  })

  it("takes the forecast's type and the radar's strength under a dry code", () => {
    const current = { ...base, weather_code: 2, forecast_hour_code: 65, radar_dbz: 33 }
    expect(liveWeatherCode(current, null, false)).toBe(63)
  })

  it('calls snow by wet-bulb when nothing says the type', () => {
    const current = { ...base, weather_code: 3, temperature_2m: 35, relative_humidity_2m: 60, radar_dbz: 18 }
    expect(liveWeatherCode(current, null, false)).toBe(71)
  })

  it('ignores the strength when the setting is off', () => {
    const current = { ...base, weather_code: 65, radar_dbz: 24 }
    expect(liveWeatherCode(current, null, null)).toBe(65)
  })
})

describe('radar intensity over a confirmed code', () => {
  const heavy = (source) => ({ weather_code: 65, weather_code_confirmed: true, weather_code_source: source, radar_dbz: 14 })

  it("grades a forecast's rain by the radar", () => {
    expect(liveWeatherCode(heavy('forecast'), null, false)).toBe(61)
  })

  it("keeps a station's or a warning's own intensity", () => {
    expect(liveWeatherCode(heavy('station'), null, false)).toBe(65)
    expect(liveWeatherCode(heavy('warning'), null, false)).toBe(65)
  })
})

describe('an empty radar', () => {
  const station = (weather_code) => ({ weather_code, weather_code_confirmed: true, weather_code_source: 'station', cloud_cover: 100, temperature_2m: 25 })

  it("doesn't overrule snow a station sees, though it does rain", () => {
    expect(liveWeatherCode(station(71), null, true)).toBe(71)
    expect(liveWeatherSource(station(71), null, true)).toBe('station')
    expect(liveWeatherCode(station(61), null, true)).toBe(3)
  })
  it('shows the reported sky where it clears rain, and credits a dry sky', () => {
    const current = { weather_code: 61, sky_code: 45, sky_source: 'station', cloud_cover: 20 }
    expect(liveWeatherCode(current, null, true)).toBe(45)
    expect(liveWeatherSource({ ...current, weather_code: 2, sky_code: 2 }, null, true)).toBe('station')
  })
})

describe('reconcileDryCodes', () => {
  it('drops rain nobody would plan around, but leaves the next hours to the nowcast', () => {
    const data = reconcileDryCodes({
      current: { time: '2026-07-16T18:15' },
      hourly: {
        time: ['2026-07-16T18:00', '2026-07-16T19:00', '2026-07-16T23:00', '2026-07-17T00:00'],
        weather_code: [61, 61, 61, 61],
        precipitation_probability: [8, 3, 8, 15],
      },
      daily: { weather_code: [63, 63], precipitation_probability_max: [8, 20] },
    })
    expect(data.hourly.weather_code).toEqual([61, 3, 3, 61])
    expect(data.daily.weather_code).toEqual([3, 63])
  })
})

describe('nameLikelyHours', () => {
  const at = (h) => `2026-12-27T${String(h).padStart(2, '0')}:00`
  const run = (codes, pops, temp, dayCode = 2, now = '2026-12-26T20:00') => nameLikelyHours({
    current: { time: now },
    hourly: { time: codes.map((_, i) => at(i)), weather_code: codes, precipitation_probability: pops, temperature_2m: codes.map(() => temp) },
    daily: { time: ['2026-12-27'], weather_code: [dayCode] },
  })
  it('calls a sunny hour with a good chance snow or rain, and the day with it', () => {
    const cold = run([0, 0, 1, 0], [26, 51, 82, 39], 8)
    expect(cold.hourly.weather_code).toEqual([0, 71, 71, 0])
    expect(cold.daily.weather_code).toEqual([71])
    expect(run([0, 3], [60, 20], 50).hourly.weather_code).toEqual([61, 3])
  })
  it('leaves wet hours, fog, a wet day and the next two hours alone', () => {
    const { hourly, daily } = run([0, 45, 80, 0, 0], [90, 90, 90, 90, 10], 50, 95, at(0))
    expect(hourly.weather_code).toEqual([0, 45, 80, 61, 0])
    expect(daily.weather_code).toEqual([95])
  })
})

describe('startOfHourCodes', () => {
  it('puts rain, and its chance, at the hour it starts in, and leaves the sky alone', () => {
    const { hourly } = startOfHourCodes({ hourly: { weather_code: [0, 2, 61, 63, 3, 1], precipitation_probability: [0, 5, 60, 80, 10, 0] } })
    expect(hourly.weather_code).toEqual([0, 61, 63, 3, 3, 1])
    expect(hourly.precipitation_probability).toEqual([5, 60, 80, 10, 0, 0])
  })
})

describe('numbers on a temperature color', () => {
  const rgbs = (css) => css.match(/rgb\([\d,]+\)/g)
  const lum = (rgb) => {
    const [r, g, b] = rgb.match(/\d+/g).map(v => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  it('stay readable in light and dark at every temperature', () => {
    for (let f = -20; f <= 120; f++) {
      const ground = rgbs(tempInk(f)), ink = rgbs(tempOnInk(f))
      ground.forEach((g, i) => {
        const [hi, lo] = [lum(g), lum(ink[i])].sort((a, b) => b - a)
        expect((hi + 0.05) / (lo + 0.05)).toBeGreaterThan(4)
      })
    }
  })
})

describe('withWind', () => {
  const sunny = { label: 'Clear Sky', icon: 'sun' }
  it('calls a very windy dry sky windy', () => {
    expect(withWind(sunny, 0, 31).label).toBe('Windy')
    expect(withWind(sunny, 3, 18, 46)).toEqual({ label: 'Windy', icon: 'wind' })
    expect(currentInfo(2, { wind_speed_10m: 32, wind_gusts_10m: 40 }).icon).toBe('wind')
  })
  it('leaves calmer skies, and anything falling, alone', () => {
    expect(withWind(sunny, 0, 25, 38)).toBe(sunny)
    expect(withWind(sunny, 61, 40, 60)).toBe(sunny)
    expect(withWind(sunny, 0)).toBe(sunny)
  })
})
