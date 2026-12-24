import { describe, expect, it } from 'vitest'
import { glassWords, hasGlass } from './stormGlass'

const units = { precip: 'in' }

describe('hasGlass', () => {
  it('is for rain and snow worth measuring', () => {
    expect(hasGlass({ kind: 'snow', total: 5 })).toBe(true)
    expect(hasGlass({ kind: 'thunder', total: 0.4 })).toBe(true)
    expect(hasGlass({ kind: 'rain', total: 0.01 })).toBe(false)
  })
  it('is not for wind or ice', () => {
    expect(hasGlass({ kind: 'wind', total: null })).toBe(false)
    expect(hasGlass({ kind: 'ice', total: 0.5 })).toBe(false)
  })
})

describe('glassWords', () => {
  it('gives what is down out of the total', () => {
    expect(glassWords({ kind: 'snow', total: 5 }, 3.2, units)).toBe('3.2 of 5.0 in forecast')
    expect(glassWords({ kind: 'snow', total: 5 }, 3.2, { precip: 'mm' })).toBe('8.1 of 12.7 cm forecast')
    expect(glassWords({ kind: 'rain', total: 1.2, open: true }, 0.45, units)).toBe('0.45 of at least 1.20 in forecast')
  })
  it('gives only the total before any of it is down', () => {
    expect(glassWords({ kind: 'rain', total: 1.2 }, 0, units)).toBe('1.20 in forecast')
    expect(glassWords({ kind: 'snow', total: 5, open: true }, 0.01, units)).toBe('At least 5.0 in forecast')
  })
})
