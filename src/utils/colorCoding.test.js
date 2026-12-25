import { describe, expect, it } from 'vitest'
import {
  activeColorCoding, calmPressure, colorsTemperatures, DEFAULT_COLOR_SETTINGS, detailColor, readColorSettings,
} from './colorCoding'

describe('readColorSettings', () => {
  it('starts from the defaults', () => {
    expect(readColorSettings(null)).toEqual(DEFAULT_COLOR_SETTINGS)
  })
  it('keeps choices from an older save, with Details on becoming alerts', () => {
    const old = { hourly: false, daily: true, overview: true, details: true, glance: false, glow: false, frost: true }
    expect(readColorSettings(old)).toEqual({
      on: true, hourly: false, daily: true, sky: true, glance: false, details: 'alerts', glow: true,
    })
    expect(readColorSettings({ ...old, frost: false }).glow).toBe(false)
    expect(readColorSettings({ ...old, details: false }).details).toBe('off')
  })
  it('reads an older save with every part off as the main switch being off', () => {
    const old = { hourly: false, daily: false, details: false, glance: false, glow: false, frost: false }
    expect(readColorSettings(old)).toEqual({ ...DEFAULT_COLOR_SETTINGS, on: false })
  })
  it('leaves the main switch on when every part was turned off by hand', () => {
    const saved = { ...DEFAULT_COLOR_SETTINGS, hourly: false, daily: false, glance: false, details: 'off' }
    expect(readColorSettings(saved)).toEqual(saved)
  })
})

describe('activeColorCoding', () => {
  it('turns everything off with the main switch, and gives the choices back', () => {
    const chosen = { ...DEFAULT_COLOR_SETTINGS, daily: false, details: 'all' }
    expect(Object.values(activeColorCoding({ ...chosen, on: false })).some(Boolean)).toBe(false)
    expect(activeColorCoding(chosen)).toMatchObject({ hourly: true, daily: false, details: 'all' })
  })
  it('glows at both ends with the one switch', () => {
    expect(activeColorCoding({ ...DEFAULT_COLOR_SETTINGS, glow: false })).toMatchObject({ glow: false, frost: false })
    expect(activeColorCoding(DEFAULT_COLOR_SETTINGS)).toMatchObject({ glow: true, frost: true })
  })
  it('has a switch of its own for the hourly blocks', () => {
    expect(activeColorCoding(readColorSettings({ ...DEFAULT_COLOR_SETTINGS, sky: false }))).toMatchObject({ sky: false, hourly: true })
  })
  it('gives false for Details when it is off', () => {
    expect(activeColorCoding({ ...DEFAULT_COLOR_SETTINGS, details: 'off' }).details).toBe(false)
  })
})

it('needs a colored temperature for the glow', () => {
  expect(colorsTemperatures({ hourly: false, daily: true })).toBe(true)
  expect(colorsTemperatures({ hourly: false, daily: false })).toBe(false)
})

describe('detailColor', () => {
  const green = 'var(--cond-green)', orange = 'var(--cond-orange)', blue = 'var(--cond-blue)'
  it('colors only what needs a look in alerts, everything in all, nothing when off', () => {
    expect(detailColor('alerts', green)).toBeUndefined()
    expect(detailColor('alerts', orange)).toBe(orange)
    expect(detailColor('all', green)).toBe(green)
    expect(detailColor(false, orange)).toBeUndefined()
  })
  it('keeps high pressure plain in alerts', () => {
    expect(detailColor('alerts', blue, calmPressure(1025))).toBeUndefined()
    expect(detailColor('all', blue, calmPressure(1025))).toBe(blue)
    expect(detailColor('alerts', orange, calmPressure(990))).toBe(orange)
  })
})
