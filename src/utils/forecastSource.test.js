import { afterEach, describe, expect, it, vi } from 'vitest'
import { compareSources, layModel, validSource } from './forecastSource'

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
    const daily = { time: ['2026-12-23'] }
    for (const [model, max] of [['best_match', 50], ['ecmwf_ifs', 47], ['gfs_seamless', null]]) {
      Object.assign(daily, {
        [`weather_code_${model}`]: [61], [`temperature_2m_max_${model}`]: [max],
        [`temperature_2m_min_${model}`]: [30], [`precipitation_probability_max_${model}`]: [70],
      })
    }
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ daily }) })))
    const days = await compareSources({ latitude: 1, longitude: 2 })
    expect(days.auto['2026-12-23'].max).toBe(50)
    expect(days.ecmwf['2026-12-23']).toEqual({ code: 61, max: 47, min: 30, pop: 70 })
    expect(days.noaa).toEqual({}) // nothing for this place
  })
})

it('falls back to Automatic for a source it does not know', () => {
  expect(validSource('ecmwf')).toBe('ecmwf')
  expect(validSource('gone')).toBe('auto')
  expect(validSource(null)).toBe('auto')
})
