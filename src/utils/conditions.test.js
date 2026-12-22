import { describe, it, expect } from 'vitest'
import { dewPointF, getHumidityInfo, getHumidityNote, getPressureInfo, getPressureTrend, pressureHours, pressureNow } from './conditions'

describe('humidity', () => {
  it('works out the dew point from temperature and humidity', () => {
    expect(dewPointF(86, 100)).toBeCloseTo(86, 1)
    expect(dewPointF(77, 50)).toBeCloseTo(57, 0)
    expect(dewPointF(null, 50)).toBe(null)
    expect(dewPointF(77, 0)).toBe(null)
  })

  it('is not alarmed by a humid snowstorm', () => {
    // -7 °C at 92%.
    expect(getHumidityInfo(92, dewPointF(19.4, 92))).toEqual({ color: 'var(--cond-green)', label: 'Damp' })
  })

  it('goes by how muggy it feels', () => {
    expect(getHumidityInfo(60, dewPointF(88, 60)).label).toBe('Oppressive') // dew point 72
    expect(getHumidityInfo(45, dewPointF(72, 45)).label).toBe('Good')
    expect(getHumidityInfo(12, dewPointF(95, 12)).label).toBe('Dry')
  })

  it('has a note for each level, and copes without a dew point', () => {
    expect(getHumidityNote(92, 17)).toMatch(/too cool/)
    expect(getHumidityNote(60, 72)).toMatch(/Oppressive/)
    expect(getHumidityInfo(50, null).label).toBe('Good')
  })
})

describe('pressure', () => {
  it('reads sea level pressure, and an older saved forecast still works', () => {
    // Denver on a calm day: 840 hPa at the ground.
    expect(getPressureInfo(pressureNow({ pressure_msl: 1016, surface_pressure: 840 })).label).toBe('Normal')
    expect(pressureNow({ surface_pressure: 1002 })).toBe(1002)
    expect(pressureHours({ surface_pressure: [1, 2] })).toEqual([1, 2])
    expect(pressureHours(undefined)).toBe(undefined)
  })

  it('takes its trend from the same series', () => {
    expect(getPressureTrend({ pressure_msl: [1010, 1009, 1008, 1006] }, 3).label).toBe('Falling')
  })
})
