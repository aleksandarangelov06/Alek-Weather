// The week in a sentence or two, over the Web Home's list of days: when it's wet, then where
// the highs are heading. Pure, so it can be tested (weekInWords.test.js).
import { precipTier, SNOW_CODES, THUNDER_CODES } from './weatherCodes'

const LIKELY = 40 // % from which a day counts as wet, as an hour does in the briefing
const SWING = 8   // °F between highs worth a word

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const dayName = (date) => new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' })

function nounFor(codes) {
  const snow = codes.some((c) => SNOW_CODES.has(c))
  const wet = codes.some((c) => !SNOW_CODES.has(c))
  const liquid = codes.some((c) => THUNDER_CODES.has(c)) ? 'storms' : 'rain'
  return snow && wet ? `${liquid} and snow` : snow ? 'snow' : liquid
}

function wetWords(daily, n) {
  const wetDay = (i) => precipTier(daily.weather_code[i]) > 0 && (daily.precipitation_probability_max?.[i] ?? 100) >= LIKELY
  const name = (i) => dayName(daily.time[i])
  const wet = []
  for (let i = 1; i < n; i++) if (wetDay(i)) wet.push(i)
  if (!wet.length) return wetDay(0) ? `Dry from ${name(1)} on.` : 'Dry all week.'

  const noun = nounFor(wet.map((i) => daily.weather_code[i]))
  const first = wet[0], last = wet.at(-1)
  if (wet.length === 1) {
    return wetDay(0) ? `${cap(noun)} again on ${name(first)}.` : `Dry except for ${noun} on ${name(first)}.`
  }
  if (wet.length >= n - 2) return `${cap(noun)} most days.`
  if (last - first + 1 > wet.length) {
    return wet.length === 2 ? `${cap(noun)} on ${name(first)} and ${name(last)}.` : `${cap(noun)} on and off from ${name(first)} to ${name(last)}.`
  }
  if (last === n - 1 && !wetDay(0)) return `Dry until ${name(first)}, then ${noun}.`
  return `${cap(noun)} from ${name(first)} to ${name(last)}.`
}

function warmthWords(daily, n, fmt) {
  const highs = daily.temperature_2m_max.slice(1, n)
  if (!highs.length || !highs.every(Number.isFinite)) return ''
  const lo = Math.min(...highs), hi = Math.max(...highs)
  if (hi - lo < SWING) return fmt(lo) === fmt(hi) ? `Highs near ${fmt(hi)}.` : `Highs from ${fmt(lo)} to ${fmt(hi)}.`
  // The furthest the highs get from tomorrow's.
  let to = 0
  highs.forEach((t, i) => { if (Math.abs(t - highs[0]) > Math.abs(highs[to] - highs[0])) to = i })
  return `${highs[to] > highs[0] ? 'Warming' : 'Cooling'} to ${fmt(highs[to])} by ${dayName(daily.time[to + 1])}.`
}

/** "Dry until Sunday, then rain. Warming to 63° by Monday." for the first `count` days. */
export function weekInWords(daily, count, fmt) {
  const n = Math.min(count, daily?.time?.length ?? 0)
  if (n < 3) return ''
  return [wetWords(daily, n), warmthWords(daily, n, fmt)].filter(Boolean).join(' ')
}
