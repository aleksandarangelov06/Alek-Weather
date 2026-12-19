import { describe, expect, it } from 'vitest'
import { getPollenInfo, pollenOutlook } from './conditions'

describe('getPollenInfo', () => {
  it('is null where no pollen is published', () => {
    expect(getPollenInfo({ us_aqi: 40 })).toBeNull()
    expect(getPollenInfo({ grass_pollen: null })).toBeNull()
  })

  it('takes the worst group', () => {
    const info = getPollenInfo({ grass_pollen: 30, birch_pollen: 20, ragweed_pollen: 0 })
    expect(info.worst.name).toBe('Grass')
    expect(info.worst.label).toBe('High')
    expect(info.groups.map((g) => g.name)).toEqual(['Tree', 'Grass', 'Weed'])
  })
})

describe('pollenOutlook', () => {
  const hourly = {
    time: ['2026-05-01T23:00', '2026-05-02T09:00', '2026-05-02T15:00', '2026-05-03T09:00'],
    grass_pollen: [500, 2, 30, 0],
    birch_pollen: [null, 10, 100, 0.5],
  }

  it('is empty without a pollen forecast', () => {
    expect(pollenOutlook({ time: hourly.time }, '2026-05-02')).toEqual([])
    expect(pollenOutlook(null, '2026-05-02')).toEqual([])
  })

  it("gives each day from today its peak, skipping earlier days", () => {
    const days = pollenOutlook(hourly, '2026-05-02')
    expect(days.map((d) => d.date)).toEqual(['2026-05-02', '2026-05-03'])
    expect(days[0].worst.label).toBe('High')
    expect(days[0].groups.find((g) => g.name === 'Tree').count).toBe(100)
    expect(days[1].worst.label).toBe('None')
  })
})
