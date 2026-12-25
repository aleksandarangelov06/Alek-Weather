import { describe, expect, it } from 'vitest'
import { settleStormChoice, stormViewOpen } from './useStormCenter'

const storm = (mode, index) => ({ mode, level: { index } })
const show = (choice, at) => stormViewOpen(settleStormChoice(choice, at), at)
const here = (state) => ({ state, placeKey: 'here', ready: true })

describe('the web Storm Center opening by itself', () => {
  it('opens for a storm happening now, and not for one on the way', () => {
    expect(show(null, here(storm('live', 2)))).toBe(true)
    expect(show(null, here(storm('soon', 2)))).toBe(false)
  })

  it('stays shut after a click on Home from the search screen', () => {
    const asked = { waiting: true, open: false }
    const loading = { state: null, placeKey: null, ready: false }
    expect(settleStormChoice(asked, loading)).toBe(asked)
    const choice = settleStormChoice(asked, here(storm('soon', 1)))
    // The alert that makes it live comes in after the forecast.
    expect(show(choice, here(storm('live', 4)))).toBe(false)
    // Another place is its own matter.
    expect(show(choice, { ...here(storm('live', 2)), placeKey: 'there' })).toBe(true)
  })

  it('once closed, opens again only for something worse', () => {
    const closed = { key: 'here', rank: 2, level: 2, open: false }
    expect(show(closed, here(storm('live', 2)))).toBe(false)
    expect(show(closed, here(storm('live', 3)))).toBe(true)
  })

  it('stays open with no storm when it is always there', () => {
    const open = { key: 'here', rank: 0, level: 0, open: true }
    expect(settleStormChoice(open, { ...here(null), always: true })).toBe(open)
    expect(show(open, { ...here(null), always: true })).toBe(true)
  })

  it('forgets being open once the storm is gone', () => {
    expect(settleStormChoice({ key: 'here', rank: 1, level: 1, open: true }, here(null))).toBe(null)
  })
})
