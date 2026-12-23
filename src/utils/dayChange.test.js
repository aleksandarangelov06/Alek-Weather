import { describe, expect, it } from 'vitest'
import { dayChange } from './dayChange'

const DAY = '2026-12-24', NEXT = '2026-12-25'
// `code(h)` is the weather at hour h of the day, 24 and up being the next morning.
function hours(code) {
  const h = Array.from({ length: 48 }, (_, i) => i)
  return {
    time: h.map((i) => `${i < 24 ? DAY : NEXT}T${String(i % 24).padStart(2, '0')}:00`),
    weather_code: h.map(code),
    precipitation_probability: h.map((i) => (code(i) > 3 ? 80 : 0)),
    temperature_2m: h.map(() => 35),
  }
}

describe('dayChange', () => {
  it('names snow that follows rain or storms', () => {
    expect(dayChange(hours((h) => (h > 9 && h < 18 ? 95 : h >= 20 && h < 24 ? 73 : 3)), DAY)).toBe('Storms, then snow')
    expect(dayChange(hours((h) => (h > 9 && h < 18 ? 63 : h >= 25 && h < 30 ? 71 : 3)), DAY)).toBe('Rain, snow overnight')
  })
  it('names rain that follows snow', () => {
    expect(dayChange(hours((h) => (h < 10 ? 73 : h < 20 ? 63 : 3)), DAY)).toBe('Snow, then rain')
  })
  it('leaves a day of one kind alone, and an odd hour of snow', () => {
    expect(dayChange(hours(() => 63), DAY)).toBeNull()
    expect(dayChange(hours(() => 73), DAY)).toBeNull()
    expect(dayChange(hours((h) => (h === 15 ? 73 : h < 15 ? 63 : 3)), DAY)).toBeNull()
  })
  it('leaves out the hours gone by', () => {
    expect(dayChange(hours((h) => (h < 10 ? 63 : h < 20 ? 73 : 3)), DAY, `${DAY}T12:00`)).toBeNull()
  })
})
