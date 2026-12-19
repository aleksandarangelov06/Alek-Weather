import { precipTier, SNOW_CODES } from './weatherCodes'

// The next two hours of precipitation, in 15-minute steps, for the phone's rain tile:
// one bar per step and a sentence that says when it starts, peaks and eases.
// Amounts are inches per 15 minutes (the forecast asks for precipitation_unit=inch).

export const RAIN_SOON_STEPS = 8
// Below this a step counts as dry: about 1 mm an hour.
const WET = 0.01
// The bars scale to the peak, but never as if a drizzle were a downpour.
const SCALE_FLOOR = 0.05
// The rate a reported precipitation tier stands for, when the radar or a station says
// it is falling now and the model has less.
const TIER_RATE = { 1: 0.02, 2: 0.08, 3: 0.12, 4: 0.12 }

// "2026-12-19T09:00" → "9", "09:15" → "9:15": the short form the sentence uses.
function spoken(iso) {
  const [h, m] = iso.slice(11, 16).split(':').map(Number)
  const h12 = h % 12 || 12
  return m ? `${h12}:${String(m).padStart(2, '0')}` : String(h12)
}
// Axis labels always carry minutes: "9:00", "9:15".
function clock(iso) {
  const [h, m] = iso.slice(11, 16).split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')}`
}

/**
 * `minutely` is the forecast's minutely_15, `current` its current block, `liveCode` the
 * code the app shows now. Returns null without data; otherwise the bars, the sentence, and
 * `wet` (rain now or within the two hours), which decides whether Auto shows the tile.
 */
export function rainSoon({ minutely, current, liveCode, radarClear = null, radarTrend = null }) {
  const times = minutely?.time
  const precip = minutely?.precipitation
  const now = current?.time
  if (!times?.length || !precip?.length || !now) return null
  let si = times.findIndex(t => t >= now)
  if (si < 0) return null
  const n = Math.min(RAIN_SOON_STEPS, times.length - si)
  if (n < 4) return null

  const steps = Array.from({ length: n }, (_, i) => ({ time: times[si + i], p: precip[si + i] ?? 0 }))

  // Falling now by the radar or a station, though the model has little: lift the first step.
  const fallingNow = precipTier(liveCode) > 0
  if (fallingNow) {
    const observed = current.weather_code_confirmed || radarClear === false
    const measured = (current.precipitation ?? 0) / 4
    const fromCode = observed ? (TIER_RATE[precipTier(liveCode)] ?? 0) : 0
    steps[0] = { ...steps[0], p: Math.max(steps[0].p, measured, fromCode, WET) }
  }

  const snow = SNOW_CODES.has(liveCode) || (current.temperature_2m != null && current.temperature_2m <= 32)
  const noun = snow ? 'Snow' : 'Rain'
  const wetAt = steps.map(s => s.p >= WET)
  const wet = fallingNow || wetAt.some(Boolean)
  const span = `${Math.round(n * 15 / 60)} hours`

  let peak = 0
  steps.forEach((s, i) => { if (s.p > steps[peak].p) peak = i })
  const scale = Math.max(steps[peak].p, SCALE_FLOOR)
  const bars = steps.map((s, i) => {
    const v = Math.min(1, s.p / scale)
    return {
      time: s.time,
      v,
      level: !wetAt[i] ? 'dry' : s.p >= 0.06 || (v > 0.6 && s.p >= 0.03) ? 'heavy' : 'light',
      label: i === 0 ? 'Now' : i % 2 === 0 ? clock(s.time) : '',
    }
  })

  let sentence
  if (!wet) {
    sentence = `No ${noun.toLowerCase()} for the next ${span}.`
  } else {
    const start = wetAt.indexOf(true)
    // The first dry step after the peak: where it eases off.
    let end = -1
    for (let i = Math.max(peak, start) + 1; i < n; i++) if (!wetAt[i]) { end = i; break }
    const peakNote = peak > start + 1 && steps[peak].p >= steps[start].p * 1.5
      ? `heaviest near ${spoken(steps[peak].time)}` : null
    const endNote = end > 0 ? `easing by ${spoken(steps[end].time)}` : null
    let lead
    if (fallingNow || start === 0) {
      lead = radarTrend === 'ending' && end > 0 ? `${noun} letting up` : `${noun} now`
      if (!peakNote && end > 0) lead += `, ending around ${spoken(steps[end].time)}`
      else if (!peakNote && end < 0) lead = `${noun} for the next ${span}`
    } else {
      lead = `${noun} starts around ${spoken(steps[start].time)}`
    }
    const parts = [lead]
    if (peakNote) parts.push(peakNote)
    if (endNote && (peakNote || !(fallingNow || start === 0))) parts.push(endNote)
    sentence = `${parts.join(', ')}.`
  }

  return { bars, sentence, wet, snow }
}
