import { describe, expect, it } from 'vitest'
import { underState } from './coverForecast'

const phone = { mobile: true, sky: true }

describe('underState', () => {
  it('hides the forecast under an open page, and brings it back as the page closes', () => {
    expect(underState(phone)).toBe(null)
    expect(underState({ ...phone, details: [{ open: true }] })).toBe('hidden')
    expect(underState({ ...phone, details: [{}] })).toBe('back')
    expect(underState({ ...phone, details: [{ shrinks: true }] })).toBe('still')
  })

  it('keeps it hidden while another page is still open', () => {
    expect(underState({ ...phone, details: [{ open: true }, { shrinks: true }] })).toBe('hidden')
  })

  it('shows it behind a swiped page only when the page is solid', () => {
    const details = [{ open: true, swiped: true }]
    expect(underState({ ...phone, details })).toBe('hidden')
    expect(underState({ ...phone, sky: false, details })).toBe('still')
  })

  it('does the same for search on a sky, but not on the start screen or the web', () => {
    expect(underState({ ...phone, search: { over: true } })).toBe('hidden')
    expect(underState({ ...phone, search: { closing: true, shrinks: true } })).toBe('still')
    expect(underState({ ...phone, search: { closing: true } })).toBe('back')
    expect(underState({ ...phone, onSplash: true, search: { closing: true } })).toBe(null)
    expect(underState({ ...phone, sky: false, search: { over: true } })).toBe(null)
    expect(underState({ ...phone, mobile: false, search: { over: true } })).toBe(null)
  })

  it('hides the start screen under saved places', () => {
    expect(underState({ ...phone, splashSky: true, saved: true })).toBe('hidden')
    expect(underState({ ...phone, saved: true })).toBe(null)
  })
})
