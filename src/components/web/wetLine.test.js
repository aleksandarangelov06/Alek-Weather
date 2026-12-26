import { expect, it } from 'vitest'
import { wetLine } from './wetLine'

const time = Array.from({ length: 13 }, (_, h) => `2026-12-27T${String(h).padStart(2, '0')}:00`)
const line = (codeAt, liveCode, pop = 80) => {
  const code = time.map((_, h) => codeAt(h))
  return wetLine({ time, weather_code: code, temperature_2m: time.map(() => 31), precipitation_probability: code.map((c) => (c > 48 ? pop : 0)) }, 0, 13, liveCode)
}

it('names freezing rain and sleet, falling or on the way', () => {
  expect(line((h) => (h < 4 ? 67 : 3), 67)).toBe('Freezing rain until around 4 AM.')
  expect(line((h) => (h < 4 ? 77 : 71), 77)).toBe('Sleet until around 4 AM, then snow.')
  expect(line((h) => (h < 4 ? 3 : 66), 3)).toBe('Freezing rain likely from around 4 AM.')
  expect(line((h) => (h < 4 ? 3 : 77), 3, 30)).toBe('A chance of sleet from around 4 AM.')
})

it('keeps rain and snow as they were', () => {
  expect(line((h) => (h < 4 ? 61 : 71), 61)).toBe('Rain until around 4 AM, then snow.')
  expect(line(() => 73, 73)).toBe('Snow on and off for the next 12 hours.')
  expect(line(() => 3, 3)).toBe('Dry for the next 12 hours.')
})
