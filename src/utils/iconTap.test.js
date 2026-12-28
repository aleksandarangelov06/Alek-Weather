import { describe, expect, it } from 'vitest'
import { tapMoves } from './iconTap'

describe('tapMoves', () => {
  it('mixes the sun with the weather in front of it', () => {
    expect(tapMoves('sun')).toEqual(['spin'])
    expect(tapMoves('sunCloud')).toEqual(['spin', 'push'])
    expect(tapMoves('sunRain')).toContain('pour')
  })
  it('strikes for both storms', () => {
    expect(tapMoves('storm')).toContain('strike')
    expect(tapMoves('stormStrong')).toContain('strike')
  })
  it('has a reaction for every icon', () => {
    const ids = ['sun', 'moon', 'sunSmall', 'sunCloud', 'cloud', 'sunRain', 'rain', 'rainLight', 'rainHeavy', 'moonCloud', 'moonRain', 'drizzle', 'mix', 'sleet', 'blizzard', 'haze', 'hazeNight', 'wind', 'freezing', 'snow', 'snowflake', 'storm', 'stormStrong', 'therm', 'fog']
    expect(ids.filter(id => !tapMoves(id).length)).toEqual([])
    expect(tapMoves(undefined)).toEqual([])
  })
})
