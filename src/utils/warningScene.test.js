import { describe, expect, it } from 'vitest'
import { warningScene } from './warningScene'

// The forecast's own hour over McDonald, MO, under a real tornado warning: clear and breezy.
const CLEAR = { day: 0, cloud: 0.12, dark: 0, rain: 0, snow: 0, thunder: 0, fog: 0, gust: 33, wind: 14, funnel: 0, touch: 0 }
const under = (event, parameters, scene = CLEAR) => warningScene(scene, { properties: { event, parameters } })

describe('warningScene', () => {
  it('shows a tornado warning as one, whatever the forecast has', () => {
    const s = under('Tornado Warning', { tornadoDetection: ['RADAR INDICATED'] })
    expect(s).toMatchObject({ dark: 1, cloud: 1, thunder: 1, funnel: 1, touch: 0 })
    expect(s.gust).toBeGreaterThanOrEqual(80)
    expect(s.wind).toBeGreaterThan(45)
  })
  it('puts it on the ground only once it has been seen or is doing harm', () => {
    expect(under('Tornado Warning').touch).toBe(0)
    expect(under('Tornado Warning', { tornadoDetection: ['OBSERVED'] }).touch).toBe(1)
    expect(under('Tornado Warning', { tornadoDamageThreat: ['CONSIDERABLE'] }).touch).toBe(1)
  })
  it("takes the warning's own wind, and draws no funnel without a tornado", () => {
    const s = under('Severe Thunderstorm Warning', { maxWindGust: ['80 MPH'] })
    expect(s).toMatchObject({ gust: 80, funnel: 0 })
    expect(under('Severe Thunderstorm Warning').gust).toBe(60)
  })
  it('draws nothing for a watch', () => {
    expect(under('Tornado Watch')).toEqual(CLEAR)
  })
  it('never calms a forecast that is already worse', () => {
    expect(under('Flash Flood Warning', {}, { ...CLEAR, gust: 70, wind: 50 })).toMatchObject({ gust: 70, wind: 50, rain: 1 })
  })
})
