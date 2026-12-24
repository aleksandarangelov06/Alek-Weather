import { describe, expect, it } from 'vitest'
import { alertLine } from './alertLine'

// Texts as the Weather Service wrote them, December 24, 2026.
const US = { wind: 'mph', precip: 'in' }
const METRIC = { wind: 'kmh', precip: 'mm' }
const line = (event, what, { metric = false, more = '', parameters, key = 'WHAT' } = {}) =>
  alertLine({ event, description: `* ${key}...${what}\n\n${more}`, parameters }, metric ? 'C' : 'F', metric ? METRIC : US)

describe('alertLine', () => {
  it('gives the wind its gusts, in the units chosen', () => {
    const text = 'South winds 15 - 25 mph with gusts up to\n50 mph shifting southwest.'
    expect(line('Wind Advisory', text)).toBe('Gusts up to 50 mph')
    expect(line('Wind Advisory', text, { metric: true })).toBe('Gusts up to 80 km/h')
    expect(line('Wind Advisory', 'Southeast winds 15 to 25 mph with gusts 40 to 50 mph.')).toBe('Gusts up to 50 mph')
    expect(line('Gale Warning', 'Southwest winds 25 to 35 kt with gusts up to 45 kt and seas 11 to 16 ft.')).toBe('Gusts up to 52 mph')
    expect(line('Severe Thunderstorm Warning', '60 mph wind gusts.', { key: 'HAZARD', parameters: { maxWindGust: ['60 MPH'], maxHailSize: ['1.00'] } }))
      .toBe('Gusts up to 60 mph, hail up to 1 in')
  })

  it('names the river, or why it floods', () => {
    expect(line('Flood Warning', 'Minor flooding is forecast.', { more: '* WHERE...Connecticut River at Hartford.' }))
      .toBe('Minor flooding on the Connecticut River')
    expect(line('Flood Warning', 'Minor flooding is occurring and major flooding is forecast.', { more: '* WHERE...St Johns River near Astor.' }))
      .toBe('Major flooding on the St Johns River')
    expect(line('Flood Advisory', 'Flooding caused by excessive rainfall is expected.', { more: '* WHERE...Colleton County in South Carolina...' }))
      .toBe('Flooding from heavy rain')
    expect(line('Flood Watch', 'Flooding caused by excessive rainfall is possible.')).toBe('Possible flooding from heavy rain')
    expect(line('Flash Flood Warning', 'Life threatening flash flooding. Thunderstorms producing flash flooding.', { key: 'HAZARD' }))
      .toBe('Life-threatening flash flooding')
  })

  it('reads snow, cold and the coast', () => {
    expect(line('Winter Storm Warning', 'Heavy snow. Total snow accumulations of 10 to 20 inches expected. Winds gusting as high as 45 mph.')).toBe('10 to 20 in of snow')
    expect(line('Winter Weather Advisory', 'Snow expected. Total snow accumulations between 3 and 5 inches.', { metric: true })).toBe('8 to 13 cm of snow')
    expect(line('Winter Weather Advisory', 'Light snow. Additional snow accumulations under 1 inch.')).toBe('Up to 1 in more snow')
    expect(line('Extreme Cold Warning', 'Dangerously cold wind chills as low as 35 below.')).toBe('Feels as cold as -35°')
    expect(line('Coastal Flood Advisory', 'One to two feet of inundation above ground level expected.')).toBe('Water up to 2 ft deep')
    expect(line('Coastal Flood Advisory', 'Up to one half foot of inundation above ground level.')).toBe('Water up to 0.5 ft deep')
    expect(line('High Surf Advisory', 'Large breaking waves of 4 to 6 feet expected in the surf zone.')).toBe('Waves 4 to 6 ft')
  })

  it("takes only its own part of a text that covers several alerts", () => {
    const text = 'For the Freeze Warning, sub-freezing temperatures as low as 27 expected. For the Freeze Watch, sub-freezing temperatures as low as 24 possible.'
    expect(line('Freeze Warning', text)).toBe('As cold as 27°')
    expect(line('Freeze Watch', text)).toBe('As cold as 24°')
    expect(line('Frost Advisory', text)).toBeNull()
  })

  it('says nothing when the alert is unclear', () => {
    expect(line('Wind Advisory', 'Strong winds expected.')).toBeNull()
    expect(line('Air Quality Alert', 'A wood-burning ban.')).toBeNull()
    expect(alertLine({ event: 'Coastal Flood Watch', description: 'The Coastal Flood Watch has been cancelled.' }, 'F', US)).toBeNull()
    expect(alertLine({ event: 'Flood Watch' }, 'F', US)).toBeNull()
  })
})
