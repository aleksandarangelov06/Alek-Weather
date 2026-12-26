import { liveRainRate } from './rainRate'
import { precipTier, SNOW_CODES, THUNDER_CODES } from './weatherCodes'

// The next two hours of precipitation, in 15-minute steps, for the phone's rain tile:
// one bar per step and a sentence that says when it starts, peaks and eases.
// Amounts are inches per 15 minutes (the forecast asks for precipitation_unit=inch), each
// stamped at the end of its 15 minutes; a step here goes by when they begin.

export const RAIN_SOON_STEPS = 8
// Below this a step counts as dry: about 1 mm an hour.
const WET = 0.01
// Snow needs far less water to be seen falling: the least the app calls snow (PRECIP_RATE.TRACE).
const WET_SNOW = 0.004
// The bars scale to the peak, but never as if a drizzle were a downpour.
const SCALE_FLOOR = 0.05
// The rate a reported precipitation tier stands for, when the radar or a station says
// it is falling now and the model has less.
const STEP_MIN = 15
const LIKELY_POP = 60
// A dry gap of this many steps (an hour) is a break worth naming; a shorter one is on and off.
const BREAK_STEPS = 4
const dueNoun = (code) => (THUNDER_CODES.has(code) ? 'storms' : SNOW_CODES.has(code) ? 'snow' : 'rain')
const TIER_RATE = { 1: 0.02, 2: 0.08, 3: 0.12, 4: 0.12 }

const half = (h) => (h < 12 ? 'AM' : 'PM')
// "2026-12-19T09:00" → "9 AM", "09:15" → "9:15 AM": the short form the sentence uses.
function spoken(iso) {
  const [h, m] = iso.slice(11, 16).split(':').map(Number)
  const h12 = h % 12 || 12
  return `${m ? `${h12}:${String(m).padStart(2, '0')}` : h12} ${half(h)}`
}
// Axis labels always carry minutes: "9:00 AM", "9:15 AM".
function clock(iso) {
  const [h, m] = iso.slice(11, 16).split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${half(h)}`
}

const toMs = (iso) => Date.parse(`${iso}:00Z`)
const stepStart = (iso) => new Date(toMs(iso) - STEP_MIN * 60000).toISOString().slice(0, 16)

// Always rounded down: better early than caught out.
function waitWords(min) {
  if (min < 5) return 'any minute now'
  if (min < 60) return `in about ${min - (min % 5)} min`
  const quarters = Math.floor(min / 15) * 15
  return `in about ${Math.floor(quarters / 60)} hr${quarters % 60 ? ` ${quarters % 60} min` : ''}`
}

/**
 * The card's sentence at `nowIso`, the place's own clock: how long until it starts, or
 * `sentence` when it's falling, dry, or was due a while ago and no newer forecast has come.
 */
export function waitSentence({ sentence, noun, starts, rest }, nowIso) {
  if (!starts) return sentence
  const min = Math.floor((toMs(starts) - toMs(nowIso)) / 60000)
  return min <= -STEP_MIN ? sentence : `${[`${noun} ${waitWords(min)}`, ...rest].join(', ')}.`
}

/**
 * `minutely` is the forecast's minutely_15, `current` its current block, `liveCode` the
 * code the app shows now, and `hourly` says whether what's still to come is rain or snow.
 * Returns null without data; otherwise the bars, the sentence, and `wet` (rain now or within
 * the two hours), which decides whether Auto shows the tile. A bar's `rate` is inches of water
 * an hour, and `falling` whether it's coming down now. `starts` is when it's due, null unless
 * it's still to come, `ends` when what's falling now stops for good within the two hours, and `rest` what the sentence says after that (see waitSentence).
 * `snow` is what falls first, and a bar's own `snow` whether it has turned by then.
 * `likely` is rain only the hourly forecast has within the two hours: its hour and what it is.
 */
export function rainSoon({ minutely, hourly = null, current, liveCode, radarClear = null, radarTrend = null }) {
  const times = minutely?.time
  const precip = minutely?.precipitation
  const now = current?.time
  if (!times?.length || !precip?.length || !now) return null
  let si = times.findIndex(t => t > now)
  if (si < 0) return null
  const n = Math.min(RAIN_SOON_STEPS, times.length - si)
  if (n < 4) return null

  const steps = Array.from({ length: n }, (_, i) => ({ time: stepStart(times[si + i]), p: precip[si + i] ?? 0 }))

  // Falling now by the radar or a station, though the model has little: lift the first step.
  const fallingNow = precipTier(liveCode) > 0
  if (fallingNow) {
    const observed = current.weather_code_confirmed || radarClear === false
    const measured = (current.precipitation ?? 0) / 4
    const fromCode = observed ? (TIER_RATE[precipTier(liveCode)] ?? 0) : 0
    steps[0] = { ...steps[0], p: Math.max(steps[0].p, measured, fromCode, WET) }
  }

  // Named by the weather itself, as everywhere else in the app: what's falling now, else the
  // hour it's due in. Rain can fall below freezing, so the temperature is only a last resort.
  const codeAt = (time) => hourly?.weather_code?.[hourly.time.findIndex(t => t.startsWith(time.slice(0, 13)))]
  const coldNow = precipTier(liveCode) > 0 ? SNOW_CODES.has(liveCode) : current.temperature_2m != null && current.temperature_2m <= 32
  const wetAt = steps.map((s) => {
    const c = fallingNow && s.time.slice(0, 13) === steps[0].time.slice(0, 13) ? liveCode : codeAt(s.time)
    return s.p >= ((precipTier(c) > 0 ? SNOW_CODES.has(c) : coldNow) ? WET_SNOW : WET)
  })
  const first = Math.max(0, wetAt.indexOf(true))
  const code = [liveCode, codeAt(steps[first].time)].find(c => precipTier(c) > 0)
  const snow = code != null ? SNOW_CODES.has(code) : current.temperature_2m != null && current.temperature_2m <= 32
  const noun = snow ? 'Snow' : 'Rain'
  // Rain can turn to snow within the two hours, or back. The rest of the hour it starts in stays
  // as it is now, whatever the forecast had for it, and each later hour goes by its own code.
  let kind = snow
  const snowAt = steps.map((s, i) => {
    const c = s.time.slice(0, 13) > steps[first].time.slice(0, 13) ? codeAt(s.time) : null
    if (wetAt[i] && precipTier(c) > 0) kind = SNOW_CODES.has(c)
    return kind
  })
  const turn = snowAt.findIndex((k, i) => wetAt[i] && k !== snow)
  const turned = snow ? 'rain' : 'snow'
  const wet = fallingNow || wetAt.some(Boolean)
  const span = `${Math.round(n * 15 / 60)} hours`

  let peak = 0
  steps.forEach((s, i) => { if (s.p > steps[peak].p) peak = i })
  const scale = Math.max(steps[peak].p, SCALE_FLOOR)
  // Now goes by the same reading as the Rainfall card, so the two never name it differently.
  const live = liveRainRate({ current, minutely, radarClear, liveCode })
  const bars = steps.map((s, i) => {
    const v = Math.min(1, s.p / scale)
    return {
      time: s.time,
      v,
      snow: snowAt[i],
      rate: (i === 0 && live?.inHr) || s.p * 4,
      level: !wetAt[i] ? 'dry' : s.p >= 0.06 || (v > 0.6 && s.p >= 0.03) ? 'heavy' : 'light',
      label: i === 0 ? 'Now' : i % 2 === 0 ? clock(s.time) : '',
    }
  })

  let sentence, ends = null, starts = null, likely = null, rest = []
  // The hourly forecast can have rain likely that the 15-minute one hasn't picked up.
  const next = wet ? undefined : hourly?.time?.find((t, i) => t > now && t <= steps[n - 1].time &&
    precipTier(hourly.weather_code?.[i]) > 0 && hourly.precipitation_probability?.[i] >= LIKELY_POP)
  if (next) {
    likely = { at: next, noun: dueNoun(hourly.weather_code[hourly.time.indexOf(next)]) }
    sentence = `Dry for now, ${likely.noun} likely around ${spoken(likely.at)}.`
  } else if (!wet) {
    sentence = `No ${noun.toLowerCase()} for the next ${span}.`
  } else {
    const start = wetAt.indexOf(true)
    // The first dry step after the peak: where it eases off.
    let end = -1
    for (let i = Math.max(peak, start) + 1; i < n; i++) if (!wetAt[i]) { end = i; break }
    // The change matters more than the peak, so it takes its place.
    const turnNote = turn > 0 ? `turning to ${turned} around ${spoken(steps[turn].time)}` : null
    const peakNote = !turnNote && peak > start + 1 && steps[peak].p >= steps[start].p * 1.5
      ? `heaviest near ${spoken(steps[peak].time)}` : null
    // It only ends if nothing follows in the bars: a gap with more behind it is not the end.
    const last = wetAt.lastIndexOf(true)
    const pause = wetAt.indexOf(false, start)
    const back = pause > 0 ? wetAt.indexOf(true, pause) : -1
    const endNote = end > last ? `easing by ${spoken(steps[end].time)}` : null
    let lead
    let saidTurn = false
    if (fallingNow && back < 0 && pause > 0) ends = steps[pause].time
    const underway = fallingNow || (start === 0 && radarTrend === 'ending')
    if (underway && back > 0) {
      const letting = radarTrend === 'ending'
      if (letting || back - pause >= BREAK_STEPS) {
        // Over before it changes: what comes back is the other kind.
        saidTurn = turn === back
        lead = `${noun} ${letting ? 'letting up' : `now, stopping around ${spoken(steps[pause].time)}`}, ${saidTurn ? turned : 'more'} around ${spoken(steps[back].time)}`
      } else {
        lead = `${noun} on and off ${last + 1 < n ? `until ${spoken(steps[last + 1].time)}` : `for ${span}`}`
      }
    } else if (underway) {
      lead = radarTrend === 'ending' && end > 0 ? `${noun} letting up` : `${noun} now`
      if (turnNote) { if (end > turn) rest.push(`ending around ${spoken(steps[end].time)}`) }
      else if (!peakNote && end > 0) lead += `, ending around ${spoken(steps[end].time)}`
      else if (!peakNote && end < 0) lead = `${noun} for the next ${span}`
    } else {
      starts = steps[start].time
      lead = start === 0 ? `${noun} any minute now` : `${noun} starts around ${spoken(starts)}`
    }
    if (turnNote && !saidTurn) rest.unshift(turnNote)
    if (peakNote && !(underway && back > 0)) rest.push(peakNote)
    if (endNote && (peakNote || !underway)) rest.push(endNote)
    sentence = `${[lead, ...rest].join(', ')}.`
  }

  return {
    bars, sentence, noun, starts, ends, rest, likely, wet,
    snow: likely ? likely.noun === 'snow' : snow, falling: fallingNow,
  }
}

/** When what's falling now ends, by the 15-minute forecast, for buildBriefing's `wetEnds`. */
export const rainEnds = (weather, liveCode) => rainSoon({
  minutely: weather?.minutely_15, hourly: weather?.hourly, current: weather?.current, liveCode,
})?.ends ?? null

/** What the Precipitation setting shows: Auto only while it's falling or due within the two hours. */
export const rainShown = (info, mode) => (mode === 'off' || !info || (mode === 'auto' && !info.wet && !info.likely) ? null : info)

/** A bar's colours: its own kind's where rain has turned to snow, or snow to rain. */
export const barClass = (bar, snow) => `rain-soon-bar rain-soon-bar--${bar.level}${(bar.snow ?? snow) === snow ? '' : bar.snow ? ' rain-soon-bar--snow' : ' rain-soon-bar--rain'}`
