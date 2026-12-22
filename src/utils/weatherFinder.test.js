import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./explore', () => ({ LIVE_TTL_MS: 20 * 60 * 1000, fetchCurrent: vi.fn() }))

const DEC = Date.UTC(2026, 11, 21)
const JUN = Date.UTC(2026, 5, 21)
const reading = (weather_code, is_day = 1, more = {}) => ({ place: { name: `p${weather_code}` }, current: { weather_code, is_day, temperature_2m: 50, ...more } })

let finder, fetchCurrent
beforeEach(async () => {
  vi.resetModules()
  ;({ fetchCurrent } = await import('./explore'))
  fetchCurrent.mockReset()
  finder = await import('./weatherFinder')
})
const type = (id) => finder.WEATHER_TYPES.find((t) => t.id === id)

describe('searchOrder', () => {
  it('looks for snow in whichever hemisphere has winter', () => {
    const top = (at) => finder.searchOrder(type('heavy-snow'), finder.MORE_PLACES, at).slice(0, 10)
    expect(top(DEC).every((p) => p.latitude > 40)).toBe(true)
    expect(top(JUN).every((p) => p.latitude < -30)).toBe(true)
  })

  it('keeps every place when there is no latitude to favor', () => {
    expect(new Set(finder.searchOrder(type('fog'), finder.MORE_PLACES)).size).toBe(finder.MORE_PLACES.length)
  })
})

describe('matchWeather', () => {
  it('offers the closest weather only when there is no exact match', () => {
    const light = reading(71)
    const heavy = reading(75)
    expect(finder.matchWeather(type('heavy-snow'), [light, heavy])).toMatchObject({ found: [heavy], near: false })
    expect(finder.matchWeather(type('heavy-snow'), [light])).toMatchObject({ found: [light], near: true, exact: 0 })
  })

  it('keeps to day or night', () => {
    const day = reading(0, 1)
    const night = reading(0, 0)
    expect(finder.matchWeather(type('clear'), [day, night], 'night').found).toEqual([night])
    expect(finder.matchWeather(type('clear'), [day, night], 'day').found).toEqual([day])
  })
})

describe('findWeather', () => {
  it('asks for nothing when the world check has enough', async () => {
    const res = await finder.findWeather(type('rain'), 'any', [63, 63, 63, 63].map((c) => reading(c)))
    expect(res.found).toHaveLength(4)
    expect(fetchCurrent).not.toHaveBeenCalled()
  })

  it('stops reading once there are enough, and reuses what it read', async () => {
    fetchCurrent.mockImplementation(async (places) => places.map(() => ({ weather_code: 75, is_day: 1 })))
    await finder.findWeather(type('heavy-snow'), 'any', [])
    await finder.findWeather(type('heavy-snow'), 'any', [])
    expect(fetchCurrent).toHaveBeenCalledTimes(1)
    await finder.findWeather(type('heavy-snow'), 'any', [], { more: true })
    expect(fetchCurrent).toHaveBeenCalledTimes(2)
  })

  it('reads each place once at most when nothing matches', async () => {
    fetchCurrent.mockImplementation(async (places) => places.map(() => ({ weather_code: 3, is_day: 1 })))
    const res = await finder.findWeather(type('thunder'), 'any', [])
    expect(res).toMatchObject({ found: [], left: 0, checked: finder.MORE_PLACES.length })
    const asked = fetchCurrent.mock.calls.flatMap(([places]) => places)
    expect(asked).toHaveLength(finder.MORE_PLACES.length)
  })

  it('still works after a failed search', async () => {
    fetchCurrent.mockRejectedValueOnce(new Error('offline'))
    await expect(finder.findWeather(type('fog'), 'any', [])).rejects.toThrow('offline')
    fetchCurrent.mockImplementation(async (places) => places.map(() => ({ weather_code: 45, is_day: 1 })))
    expect((await finder.findWeather(type('fog'), 'any', [])).found.length).toBeGreaterThan(0)
  })
})
