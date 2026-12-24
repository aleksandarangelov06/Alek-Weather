import { describe, it, expect } from 'vitest'
import { hourBars, spellNote, stepScale, stepText } from './rainPage'

const time = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 11, 23, i)).toISOString().slice(0, 16))
const hourly = {
  time,
  temperature_2m: time.map(() => 30),
  precipitation: time.map((_, i) => (i === 3 ? 0.3 : i <= 6 ? 0.1 : 0)),
  snowfall: time.map((_, i) => (i === 6 ? 0.7 : 0)),
}
const bar = (rate, level = 'light') => ({ rate, level })
const IN = { precip: 'in' }

describe('hourBars', () => {
  const card = { bars: [bar(0.17)], snow: false }
  it('takes 24 hours, each with the amount from the end of its hour', () => {
    const bars = hourBars(hourly, 1, card)
    expect(bars).toHaveLength(24)
    expect(bars[1]).toMatchObject({ time: time[2], rate: 0.3, level: 'heavy' })
    expect(bars[6]).toMatchObject({ rate: 0, level: 'dry' })
  })
  it('starts with the card\'s own reading for now', () => {
    expect(hourBars(hourly, 1, card)[0]).toMatchObject({ time: time[1], rate: 0.17, level: 'light' })
  })
  it('marks the hours that are snow', () => {
    expect(hourBars(hourly, 1, card).map((b) => b.snow).indexOf(true)).toBe(4)
  })
  it('stops where the forecast does', () => {
    expect(hourBars(hourly, 20, card)).toHaveLength(9)
  })
})

describe('the chart', () => {
  it('gives a step its rate, and names it when it is the other kind', () => {
    expect(stepText(bar(0.24), false, IN)).toBe('0.24 in/hr')
    expect(stepText(bar(0.1), true, IN)).toBe('0.7 in/hr')
    expect(stepText({ ...bar(0.1), snow: true }, false, IN)).toBe('0.7 in/hr of snow')
    expect(stepText(bar(0, 'dry'), false, IN)).toBe('Dry')
  })
  it('gives each class an equal band, and a fourth only when reached', () => {
    const { bands, heights } = stepScale([bar(0.1), bar(0.3), bar(0, 'dry')], false)
    expect(bands).toEqual(['Light', 'Moderate', 'Heavy'])
    expect(heights[0]).toBeCloseTo(1 / 3)
    expect(heights[1]).toBeCloseTo(2 / 3)
    expect(heights[2]).toBe(0)
    expect(stepScale([bar(2.5)], false).bands).toHaveLength(4)
  })
  it('measures snow by its own peak', () => {
    expect(stepScale([bar(0.1), bar(0.05)], true)).toEqual({ bands: [], heights: [1, 0.5] })
  })
})

describe('spellNote', () => {
  const HOUR = 3600000
  const now = Date.UTC(2099, 0, 5, 15)
  const wetBars = { wet: true, bars: Array(8).fill(bar(0.1)) }
  const found = (from, to, openEnded = false) => ({ clock: now, spell: { start: now + from * HOUR, end: now + to * HOUR, openEnded } })
  const note = (f, info) => spellNote(f, info, 'UTC')

  it('says when rain that outlasts the two hours ends', () => {
    expect(note(found(-1, 5), wetBars)).toBe('Ends about Mon 8 PM.')
    expect(note(found(-1, 48, true), wetBars)).toBe('No end in sight.')
  })
  it('leaves an end within them to the sentence', () => {
    expect(note(found(-1, 5), { wet: true, bars: [...wetBars.bars.slice(1), bar(0, 'dry')] })).toBeNull()
    expect(note(found(-1, 1), wetBars)).toBeNull()
  })
  it('says when rain starts after a dry two hours', () => {
    expect(note(found(4, 6), { wet: false, bars: Array(8).fill(bar(0, 'dry')) })).toBe('Starts about Mon 7 PM.')
  })
  it('has nothing without a spell', () => {
    expect(note(null, wetBars)).toBeNull()
  })
})
