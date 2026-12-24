import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkLightRain, clearRainCheck, outvoted } from './rainCheck'

const LOC = { latitude: 41.98, longitude: -87.9 }
const MODELS = ['ecmwf_ifs', 'gfs_seamless', 'icon_seamless', 'gem_seamless', 'ukmo_seamless']
const time = Array.from({ length: 8 }, (_, i) => `2026-12-01T${String(10 + i).padStart(2, '0')}:00`)
const reading = (codes, pops) => ({
  timezone: 'UTC', current: { time: '2026-12-01T10:15' },
  hourly: { time, weather_code: codes ?? time.map(() => 61), precipitation_probability: pops ?? time.map(() => 30), precipitation: time.map(() => 0.02) },
})
// `wet`: how many of the models have rain, by the hour it ends at.
const answer = (wet, models = MODELS) => {
  const hourly = { time, ...Object.fromEntries(models.map((m, k) => [`precipitation_${m}`, time.map((_, i) => (k < wet(i) ? 0.02 : 0))])) }
  const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ hourly }) }))
  vi.stubGlobal('fetch', fetch)
  return fetch
}
const check = async (data, alerts = [], covers = () => true) => {
  await checkLightRain(data, LOC, alerts, covers)
  return data.hourly.weather_code
}

beforeEach(clearRainCheck)
afterEach(() => vi.unstubAllGlobals())

describe('checkLightRain', () => {
  it('clouds over light rain fewer than two models have, going by the hour it falls in', async () => {
    answer((i) => (i === 5 ? 2 : 1)) // two agree on the hour from 14 to 15
    const data = reading()
    // The first three are too soon, and the last has no end to go by.
    expect(await check(data)).toEqual([61, 61, 61, 3, 61, 3, 3, 61])
    expect(data.hourly.precipitation_probability).toEqual(time.map(() => 30))
    expect(data.hourly.precipitation).toEqual(time.map(() => 0.02))
  })

  it('leaves likely rain, and anything heavier, frozen or thundery', async () => {
    const fetch = answer(() => 0)
    expect(await check(reading([0, 0, 0, 63, 95, 67, 71, 0]))).toEqual([0, 0, 0, 63, 95, 67, 71, 0])
    expect(await check(reading(null, time.map(() => 50)))).toEqual(time.map(() => 61))
    expect(fetch).not.toHaveBeenCalled() // nothing in doubt, nothing asked
  })

  it('leaves hours under an alert, and ones that are not from the NWS', async () => {
    answer(() => 0)
    const alert = { properties: { onset: '2026-12-01T13:30:00Z', ends: '2026-12-01T14:30:00Z' } }
    expect((await check(reading(), [alert])).slice(3, 7)).toEqual([61, 61, 3, 3])
    expect((await check(reading(), [], (t) => t < time[5])).slice(3, 7)).toEqual([3, 3, 61, 61])
  })

  it('changes nothing when the models do not answer', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    expect(await check(reading())).toEqual(time.map(() => 61))
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 429 })))
    expect(await check(reading())).toEqual(time.map(() => 61))
  })

  it('asks once for a place', async () => {
    const fetch = answer(() => 0)
    await check(reading())
    await check(reading())
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})

it('counts a missing model as one that might have rain', () => {
  expect(outvoted([0, 0, 0, 0, 0.02])).toBe(true)
  expect(outvoted([0, 0, 0, null, 0])).toBe(true)
  expect(outvoted([0, 0, 0, null, 0.02])).toBe(false)
})
