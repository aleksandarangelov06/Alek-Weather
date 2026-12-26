import { expect, it } from 'vitest'
import { buildBriefing } from './briefing'

const time = Array.from({ length: 48 }, (_, i) => new Date(Date.UTC(2026, 11, 26, i)).toISOString().slice(0, 16))
// Tomorrow's headline, with `codeAt` giving its weather hour by hour.
const headline = (codeAt, temp = 50) => {
  const code = time.map((_, i) => (i < 24 ? 3 : codeAt(i - 24)))
  return buildBriefing({
    hourly: {
      time, weather_code: code, precipitation_probability: code.map((c) => (c > 48 ? 80 : 0)),
      temperature_2m: time.map(() => temp), apparent_temperature: time.map(() => temp),
      is_day: time.map((_, i) => +(i % 24 > 6 && i % 24 < 18)),
    },
    daily: { time: ['2026-12-26', '2026-12-27'], temperature_2m_max: [temp, temp], temperature_2m_min: [temp, temp] },
    todayStr: '2026-12-26', nowHour: 12, day: 'tomorrow',
  }).headline.replace(/\u00a0/g, ' ')
}
const rainy = (h) => h >= 8 && h < 18

it('gives a short storm or ice its own time in a day of rain', () => {
  expect(headline((h) => (h === 15 ? 95 : rainy(h) ? 61 : 3))).toMatch(/^Rain from 8 AM to 6 PM, storms around 3 PM\./)
  expect(headline((h) => (h === 8 || h === 9 ? 67 : rainy(h) ? 61 : 3), 34)).toMatch(/^Rain from 8 AM to 6 PM, freezing rain from 8 to 10 AM\./)
  expect(headline((h) => (rainy(h) ? (h < 14 ? 95 : 61) : 3))).toMatch(/^Storms from 8 AM to 6 PM\./)
})

it('says sleet and fog by name', () => {
  expect(headline((h) => (rainy(h) ? 77 : 3), 31)).toMatch(/^Sleet from 8 AM to 6 PM\./)
  expect(headline(() => 45)).toMatch(/^Foggy, high of/)
})
