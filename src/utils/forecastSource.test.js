import { afterEach, describe, expect, it, vi } from 'vitest'
import { compareSources, layModel, sourceNow, validSource } from './forecastSource'

afterEach(() => vi.unstubAllGlobals())

describe('layModel', () => {
  it('takes the model where it reaches and keeps the rest', () => {
    const data = {
      current: { time: 'a', temperature_2m: 50, uv_index: 3 },
      hourly: { time: ['h1', 'h2'], temperature_2m: [50, 51], precipitation_probability: [10, 80], uv_index: [3, 4] },
      daily: { time: ['d1', 'd2'], temperature_2m_max: [55, 56] },
    }
    layModel(data, {
      current: { time: 'b', temperature_2m: 45, uv_index: null },
      // A chance for an hour it has no weather for is left out.
      hourly: { time: ['h1', 'h2'], temperature_2m: [45, null], precipitation_probability: [60, 5], uv_index: [null, null] },
      daily: { time: ['d1'], temperature_2m_max: [49] },
    })
    expect(data.current).toEqual({ time: 'a', temperature_2m: 45, uv_index: 3 })
    expect(data.hourly).toEqual({ time: ['h1', 'h2'], temperature_2m: [45, 51], precipitation_probability: [60, 80], uv_index: [3, 4] })
    expect(data.daily.temperature_2m_max).toEqual([49, 56])
  })
})

describe('compareSources', () => {
  it('reads each model out of the one reply', async () => {
    const hourly = { time: ['2026-12-27T16:00', '2026-12-27T17:00'] }
    for (const [model, temp] of [['best_match', 50], ['ecmwf_ifs', 47], ['gfs_seamless', null]]) {
      Object.assign(hourly, {
        [`weather_code_${model}`]: [3, 61], [`temperature_2m_${model}`]: [temp, temp],
        [`precipitation_probability_${model}`]: [10, 70], [`precipitation_${model}`]: [0, 0.02],
      })
    }
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ hourly, timezone: 'America/New_York' }) })))
    const all = await compareSources({ latitude: 1, longitude: 2 })
    const now = (id) => sourceNow(all[id].hourly, all[id].timezone, new Date('2026-12-27T21:40:00Z'))
    expect(now('auto').temp).toBe(50)
    expect(now('ecmwf')).toEqual({ temp: 47, code: 61 }) // the rain that falls from 4 to 5
    expect(now('noaa')).toBeNull() // nothing for this place
  })
})

describe('sourceNow', () => {
  const at = new Date('2026-12-27T21:40:00Z') // 4:40 PM in Maryland
  const hourly = { time: ['2026-12-27T15:00', '2026-12-27T16:00'], temperature_2m: [40, 44], weather_code: [3, 71] }
  it("reads the hour it is now in the place's own time, with snow as rain when it's too warm", () => {
    expect(sourceNow(hourly, 'America/New_York', at)).toEqual({ temp: 44, code: 61 })
  })
  it('is nothing without that hour', () => {
    expect(sourceNow(hourly, 'America/Los_Angeles', at)).toBeNull()
    expect(sourceNow(undefined, 'America/New_York', at)).toBeNull()
  })
})

it('falls back to Automatic for a source it does not know', () => {
  expect(validSource('ecmwf')).toBe('ecmwf')
  expect(validSource('gone')).toBe('auto')
  expect(validSource(null)).toBe('auto')
})
