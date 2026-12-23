import { describe, it, expect } from 'vitest'
import { detailSeverity, dewPointF, getHumidityInfo, getHumidityNote, getPressureInfo, getPressureTrend, pressureHours, pressureNow } from './conditions'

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

describe('detailSeverity', () => {
  it('puts every reading on the same four steps', () => {
    expect([1, 2, 3, 4].map(stormIndex => detailSeverity('storm', { stormIndex }))).toEqual([0, 1, 2, 3])
    expect([2, 3, 6.6, 8].map(uv => detailSeverity('uv', { uv }))).toEqual([0, 1, 2, 3])
    expect([50, 80, 120, 180].map(aqi => detailSeverity('aqi', { aqi }))).toEqual([0, 1, 2, 3])
    expect([9, 4, 1, 0.2].map(miles => detailSeverity('visibility', { miles }))).toEqual([0, 1, 2, 3])
    expect([13, 20, 30, 40].map(windMph => detailSeverity('wind', { windMph }))).toEqual([0, 1, 2, 3])
  })
  it('goes by the gusts when they are the worse part of the wind', () => {
    expect(detailSeverity('wind', { windMph: 13, gustMph: 46 })).toBe(2)
  })
  it('never calls sticky air or low pressure severe', () => {
    expect([55, 62, 78].map(dewF => detailSeverity('humidity', { dewF }))).toEqual([0, 1, 2])
    expect([1019, 990, 950].map(hpa => detailSeverity('pressure', { hpa }))).toEqual([0, 1, 2])
  })
  it('leaves rain, the sun and missing readings alone', () => {
    expect(detailSeverity('precip', {})).toBe(0)
    expect(detailSeverity('sun')).toBe(0)
    expect(detailSeverity('aqi', { aqi: null })).toBe(0)
  })
})
