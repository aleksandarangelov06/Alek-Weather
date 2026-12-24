import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { artName, planSlots, restyleBootPlan, savedArt } from './bootWeather'
import { setIconSet } from './iconSet'

const updated = Date.UTC(2026, 11, 23, 20, 10)
const times = Array.from({ length: 48 }, (_, i) => new Date(Date.UTC(2026, 11, 23, i)).toISOString().slice(0, 16))
const weather = (codes) => ({
  timezone: 'UTC',
  current: { is_day: 1 },
  hourly: { time: times, weather_code: times.map((_, i) => codes[i] ?? 0), is_day: times.map((_, i) => (i < 22 ? 1 : 0)) },
})

describe('planSlots', () => {
  it('leads with the live reading, then follows the hourly forecast into the night', () => {
    const slots = planSlots({ weather: weather({}), liveCode: 61, updated })
    expect(slots[0].from).toBe(updated)
    expect(slots[0].sky).toBe('sky-rain-day')
    expect(slots.slice(1).map((s) => [s.from, s.sky])).toEqual([
      [Date.UTC(2026, 11, 23, 21), 'sky-clear-day'],
      [Date.UTC(2026, 11, 23, 22), 'sky-clear-night'],
    ])
  })

  it('joins hours that look the same', () => {
    expect(planSlots({ weather: weather({}), liveCode: 0, updated })).toHaveLength(2)
  })

  it('keeps just the reading when the hourly forecast is missing', () => {
    expect(planSlots({ weather: { timezone: 'UTC', current: { is_day: 1 } }, liveCode: 0, updated })).toHaveLength(1)
  })
})

describe('the icon style', () => {
  const store = new Map()
  beforeEach(() => {
    store.clear()
    vi.stubGlobal('localStorage', { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) })
    vi.stubGlobal('window', {})
  })
  afterEach(() => {
    setIconSet('color')
    vi.unstubAllGlobals()
  })
  const saved = () => JSON.parse(store.get('alek-weather-boot')).slots.map((s) => s.icon)

  it('puts a saved plan in the style in use, both ways', () => {
    store.set('alek-weather-boot', JSON.stringify({ at: [0, 0], until: 1, slots: [{ from: 0, icon: 'cloud' }, { from: 1, icon: 'rainLight' }] }))
    setIconSet('line')
    expect(restyleBootPlan()).toEqual(['cloud', 'rainLight'])
    expect(saved()).toEqual(['cloudLine', 'rainLightLine'])
    setIconSet('color')
    restyleBootPlan()
    expect(saved()).toEqual(['cloud', 'rainLight'])
  })

  it('names icons so the APK accepts them', () => {
    expect(artName('stormStrong', 'line')).toMatch(/^[A-Za-z]+$/)
  })

  it('counts nothing as saved when it was drawn another way', () => {
    store.set('alek-weather-boot-art', JSON.stringify({ key: 'old', icons: ['cloud'], skies: {} }))
    expect(savedArt('new').icons).toEqual([])
    expect(savedArt('old').icons).toEqual(['cloud'])
  })
})
