// The Briefing card's words: which day it covers, a headline about what's different, what
// to wear, and the morning, afternoon and evening. Pure, so it can be tested
// (briefing.test.js); BriefingCard.jsx draws it.
import { RAIN_CODES, SNOW_CODES, THUNDER_CODES } from './weatherCodes'

const FREEZING_CODES = new Set([56, 57, 66, 67])
const FOG_CODES = new Set([45, 48])
const SHOWER_CODES = new Set([80, 81, 82])
const DRIZZLE_CODES = new Set([51, 53, 55])

/** A wet hour counts as likely at this chance, and as possible at MAYBE_POP. */
const SURE_POP = 40
const MAYBE_POP = 20

/** Hours [from, to) of each part of the day, local to the place. */
export const PARTS = [
  { id: 'morning',   label: 'Morning',   from: 6,  to: 12 },
  { id: 'afternoon', label: 'Afternoon', from: 12, to: 18 },
  { id: 'evening',   label: 'Evening',   from: 18, to: 22 },
]

/** What to wear for a feels-like temperature (°F), warmest first. */
export const OUTFITS = [
  { min: 100, text: 'Stay cool, drink water', item: 'tank' },
  { min: 90, text: 'T-shirt and shorts', item: 'shorts' },
  { min: 80, text: 'T-shirt weather', item: 'shirt' },
  { min: 70, text: 'Light clothes', item: 'shirt' },
  { min: 60, text: 'Light layers', item: 'longsleeve' },
  { min: 50, text: 'Light jacket', item: 'hoodie' },
  { min: 40, text: 'Warm jacket', item: 'jacket' },
  { min: 30, text: 'Coat and layers', item: 'coat' },
  { min: 20, text: 'Heavy layers', item: 'parka' },
  { min: 10, text: 'Heavy layers, hat and gloves', item: 'beanie' },
  { min: -Infinity, text: 'Warmest layers, limit time outside', item: 'mitten' },
]

/** An outfit's item in a word or two, by what goes on the outside, and the piece to draw. */
export const OUTFIT_SHORT = {
  tank: ['Tank top', 'tank'], shorts: ['Shorts', 'shorts'], shirt: ['T-shirt', 'tshirt'],
  longsleeve: ['Long sleeves', 'longsleeve'], hoodie: ['Hoodie', 'hoodie'], jacket: ['Jacket', 'jacket'],
  coat: ['Coat', 'coat'], parka: ['Coat, hat', 'coat'], beanie: ['Coat, gloves', 'coat'], mitten: ['Coat, gloves', 'coat'],
}

/**
 * Each piece to put on for an outfit's item (from OUTFITS), plus boots or an umbrella:
 * the Briefing draws one icon per piece. Colder items add a layer underneath and, below
 * 20°F feels like, a hat, a scarf and gloves.
 */
const PIECES = {
  tank: ['tank'],
  shorts: ['tshirt', 'shorts'],
  shirt: ['tshirt'],
  longsleeve: ['longsleeve'],
  hoodie: ['hoodie'],
  jacket: ['jacket'],
  coat: ['longsleeve', 'coat'],
  parka: ['hoodie', 'coat', 'beanie'],
  beanie: ['beanie', 'scarf', 'coat', 'gloves'],
  mitten: ['beanie', 'scarf', 'coat', 'gloves'],
}
export const PIECE_LABELS = {
  tank: 'Tank top', tshirt: 'T-shirt', shorts: 'Shorts', longsleeve: 'Long sleeves', hoodie: 'Hoodie',
  jacket: 'Jacket', coat: 'Coat', beanie: 'Hat', scarf: 'Scarf', gloves: 'Gloves',
  umbrella: 'Umbrella', boots: 'Boots',
}
export function outfitPieces(item, accessory = null) {
  const pieces = [...(PIECES[item] ?? [])]
  if (accessory) pieces.push(accessory)
  return pieces
}

// What the chip names of an outfit with more pieces than it has room for.
const CHIP_PIECES = { shorts: ['shorts'], coat: ['coat'], parka: ['coat', 'beanie'] }

/**
 * An outfit in few enough words for a chip on a small phone: every piece when there are
 * one or two, else the ones that matter most ("Coat and boots"), and "Bundle up" when
 * it's cold enough for all of them. The chip's icons show the rest.
 */
export function outfitChipText(item, accessory = null) {
  if (item === 'beanie' || item === 'mitten') return 'Bundle up'
  const all = outfitPieces(item, accessory)
  const ids = all.length <= 2 ? all : [...(CHIP_PIECES[item] ?? PIECES[item]), ...(accessory ? [accessory] : [])]
  const names = ids.map((id, i) => (i ? PIECE_LABELS[id].toLowerCase() : PIECE_LABELS[id]))
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? ''
}

export function outfitFor(feels) {
  if (feels == null || Number.isNaN(feels)) return null
  return OUTFITS.find(o => feels >= o.min)
}

const lowerFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1)
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** The place's local date, hour and "YYYY-MM-DDTHH:MM", to match the forecast's times. */
export function placeNow(timezone, now = new Date()) {
  const todayStr = now.toLocaleDateString('en-CA', { timeZone: timezone })
  // en-CA gives "24" for midnight on some engines; the hourly times use "00".
  const hourStr = now.toLocaleString('en-CA', { hour: '2-digit', hour12: false, timeZone: timezone }).replace(/^24$/, '00')
  const minuteStr = now.toLocaleString('en-CA', { minute: '2-digit', timeZone: timezone }).padStart(2, '0')
  return { todayStr, hourStr, nowIso: `${todayStr}T${hourStr}:${minuteStr}` }
}

/**
 * The day the card covers. From sunset it looks ahead to tomorrow; that same day stays on
 * through midnight (when it becomes "today") and on until its own sunset.
 * nowIso is the place's local time, "YYYY-MM-DDTHH:MM", like the forecast's times.
 */
export function briefingDay({ daily, todayStr, nowIso }) {
  const i = daily?.time?.indexOf(todayStr) ?? -1
  if (i === -1 || daily.time[i + 1] == null) return 'today'
  const sunset = daily.sunset?.[i]
  return sunset && nowIso >= sunset ? 'tomorrow' : 'today'
}

/** Whether the sun has set today, so "Today" reads as "Tonight". */
export function afterSunset({ daily, todayStr, nowIso }) {
  const i = daily?.time?.indexOf(todayStr) ?? -1
  const sunset = i === -1 ? null : daily.sunset?.[i]
  return !!sunset && nowIso >= sunset
}

// ── Hours ──

function indicesFor(hourly, dateStr, from, to) {
  const out = []
  const times = hourly?.time ?? []
  for (let i = 0; i < times.length; i++) {
    if (!times[i].startsWith(dateStr)) continue
    const h = Number(times[i].slice(11, 13))
    if (h >= from && h < to) out.push(i)
  }
  return out
}

function wetKindOf(code) {
  if (THUNDER_CODES.has(code)) return 'storm'
  if (FREEZING_CODES.has(code)) return 'ice'
  if (SNOW_CODES.has(code)) return 'snow'
  if (SHOWER_CODES.has(code)) return 'showers'
  if (DRIZZLE_CODES.has(code)) return 'drizzle'
  if (RAIN_CODES.has(code)) return 'rain'
  return null
}

const KIND_RANK = { storm: 5, ice: 4, snow: 3, rain: 2, showers: 2, drizzle: 1 }

/** An hour's precipitation: { kind, sure } when likely or possible, else null. */
export function hourWet(hourly, i) {
  const code = hourly.weather_code?.[i]
  const pop = hourly.precipitation_probability?.[i]
  let kind = wetKindOf(code)
  // A good chance with nothing in the code: snow below freezing, rain otherwise.
  if (!kind && pop != null && pop >= 50) kind = (hourly.temperature_2m?.[i] ?? 40) <= 32 ? 'snow' : 'rain'
  if (!kind) return null
  if (pop == null) return { kind, sure: true }
  if (pop >= SURE_POP) return { kind, sure: true }
  if (pop >= MAYBE_POP) return { kind, sure: false }
  return null
}

const worstKind = (wets) => wets.reduce((a, w) => (!a || KIND_RANK[w.kind] > KIND_RANK[a] ? w.kind : a), null)

const feelsAt = (hourly, i) => hourly.apparent_temperature?.[i] ?? hourly.temperature_2m?.[i]

function pick(values, how) {
  const v = values.filter(x => x != null)
  if (!v.length) return null
  if (how === 'min') return Math.min(...v)
  if (how === 'max') return Math.max(...v)
  return v.reduce((s, x) => s + x, 0) / v.length
}

function skyOf(hourly, idx) {
  let sum = 0, n = 0, day = 0
  for (const i of idx) {
    const c = hourly.weather_code?.[i]
    if (c == null) continue
    sum += c <= 3 ? c : 3
    n++
    if (hourly.is_day?.[i] !== 0) day++
  }
  const avg = n ? sum / n : 1.5
  const isDay = day >= n / 2
  if (avg < 1.2) return { id: 'clear', isDay, word: isDay ? 'Sunny' : 'Clear' }
  if (avg < 2.3) return { id: 'partly', isDay, word: isDay ? 'Partly sunny' : 'Partly cloudy' }
  return { id: 'cloudy', isDay, word: 'Cloudy' }
}

const gustAt = (hourly, i) => hourly.wind_gusts_10m?.[i] ?? hourly.wind_speed_10m?.[i] ?? 0

const PART_WET_WORD = { storm: 'Storms', ice: 'Icy', snow: 'Snow', rain: 'Rain', showers: 'Showers', drizzle: 'Drizzle' }
const MAYBE_WORD = { storm: 'Storms possible', ice: 'Ice possible', snow: 'Maybe snow' }

/** One part of the day: temperature, one word, and an icon key. */
function summarizePart(hourly, idx, part) {
  const temps = idx.map(i => hourly.temperature_2m?.[i])
  const feels = idx.map(i => feelsAt(hourly, i))
  // The number you'd plan by: the morning's chill, the afternoon's warmth, the evening's middle.
  const how = part.id === 'morning' ? 'min' : part.id === 'afternoon' ? 'max' : 'mean'
  const wets = idx.map(i => hourWet(hourly, i)).filter(Boolean)
  const sure = wets.filter(w => w.sure)
  const sky = skyOf(hourly, idx)
  const gust = Math.max(0, ...idx.map(i => gustAt(hourly, i)))
  const foggy = idx.filter(i => FOG_CODES.has(hourly.weather_code?.[i])).length >= idx.length / 2

  let word, icon
  if (sure.length) {
    const kind = worstKind(sure)
    word = PART_WET_WORD[kind]
    icon = kind === 'showers' ? 'rain' : kind
  } else if (wets.length) {
    const kind = worstKind(wets)
    word = MAYBE_WORD[kind] ?? 'Maybe rain'
    icon = kind === 'snow' ? 'snow' : kind === 'storm' ? 'storm' : 'drizzle'
  } else if (foggy) {
    word = 'Foggy'; icon = 'fog'
  } else if (gust >= 30) {
    word = 'Windy'; icon = 'wind'
  } else if (gust >= 22) {
    word = 'Breezy'; icon = 'wind'
  } else {
    word = sky.word; icon = sky.id
  }
  return {
    id: part.id, label: part.label,
    temp: pick(temps, how), feels: pick(feels, how),
    word, icon, isDay: sky.isDay,
  }
}

// ── Words ──

function hourLabel(iso) {
  const h = Number(iso.slice(11, 13))
  if (h === 0 || h === 24) return 'midnight'
  if (h === 12) return 'noon'
  return `${h % 12} ${h < 12 ? 'AM' : 'PM'}`
}

/** The hour after index i, as a label ("until about 11 AM" means wet through 10). */
function hourAfter(times, i) {
  if (times[i + 1]) return hourLabel(times[i + 1])
  const h = Number(times[i].slice(11, 13)) + 1
  return hourLabel(`${times[i].slice(0, 11)}${String(h).padStart(2, '0')}`)
}

function rangeText(fromLabel, toLabel) {
  const half = (s) => (/AM$/.test(s) ? 'AM' : /PM$/.test(s) ? 'PM' : null)
  const same = half(fromLabel) && half(fromLabel) === half(toLabel)
  return same ? `${fromLabel.replace(/ (AM|PM)$/, '')} to ${toLabel}` : `${fromLabel} to ${toLabel}`
}

const WET_NOUN = { mix: 'Rain and snow', storm: 'Storms', ice: 'Freezing rain', snow: 'Snow', rain: 'Rain', showers: 'Showers', drizzle: 'Drizzle' }
const MAYBE_NOUN = { mix: 'rain or snow', storm: 'storms', ice: 'freezing rain', snow: 'snow', rain: 'rain', showers: 'showers', drizzle: 'drizzle' }

/** When precipitation comes and goes, in one sentence; null on a dry day. */
function precipStory(hourly, idx, partList, day, underway, throughout = underway ? 'for the rest of the day' : 'most of the day', kindOf = worstKind) {
  const times = hourly.time
  const wet = idx.map(i => ({ i, w: hourWet(hourly, i) }))
  const sure = wet.filter(x => x.w?.sure)
  if (sure.length) {
    const noun = WET_NOUN[kindOf(sure.map(x => x.w))]
    const first = sure[0].i, last = sure[sure.length - 1].i
    const span = last - first + 1
    const scattered = span >= 4 && sure.length < span * 0.6
    const lead = scattered ? `${noun} on and off` : noun
    const start = idx[0], end = idx[idx.length - 1]
    if (sure.length >= idx.length * 0.8) {
      return `${noun} ${throughout}.`
    }
    if (first <= start + 1) return `${lead} until about ${hourAfter(times, last)}, then drying out.`
    if (last >= end - 1) return `${lead} from about ${hourLabel(times[first])}.`
    return `${lead} from about ${rangeText(hourLabel(times[first]), hourAfter(times, last))}.`
  }
  const maybe = wet.filter(x => x.w)
  if (!maybe.length) return null
  const noun = MAYBE_NOUN[kindOf(maybe.map(x => x.w))]
  const parts = partList.filter(p => maybe.some(x => p.idx.includes(x.i)))
  if (parts.length === 1) {
    const name = parts[0].part.id
    return `A chance of ${noun} ${day === 'today' ? `this ${name}` : `in the ${name}`}.`
  }
  if (!parts.length) return `A chance of ${noun} overnight.`
  return `A chance of ${noun} at times.`
}

export function tempWord(f) {
  return f >= 88 ? 'Hot'
    : f >= 80 ? 'Warm'
    : f >= 68 ? 'Mild'
    : f >= 52 ? 'Cool'
    : f >= 38 ? 'Chilly'
    : f >= 20 ? 'Cold'
    : 'Frigid'
}

/** How the wind feels, from gusts and sustained speed (mph), or null when it's calm enough to skip. */
export function windWord(gust, speed = 0) {
  const g = gust ?? 0, s = speed ?? 0
  if (g >= 45 || s >= 30) return 'very windy'
  if (g >= 30 || s >= 20) return 'windy'
  if (g >= 22 || s >= 14) return 'breezy'
  return null
}

const WIND_RANK = { 'very windy': 3, windy: 2, breezy: 1 }

const joinWords = (words) => (words.length > 2
  ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
  : words.join(' and '))

/**
 * Once the day is under way: what it's like outside right now, then the one change worth
 * knowing about later (warming up, turning colder, the wind picking up or easing).
 * The daily high says little once it's passed, so this goes by the hours ahead.
 */
function nowStory({ hourly, idx, current, wetNow, fmt }) {
  const soon = idx.slice(0, 2)
  const tempNow = current?.temperature_2m ?? hourly.temperature_2m?.[idx[0]]
  const feelsNow = current?.apparent_temperature ?? feelsAt(hourly, idx[0])
  if (feelsNow == null) return null
  const gustNow = Math.max(current?.wind_gusts_10m ?? 0, ...soon.map(i => gustAt(hourly, i)))
  const speedNow = Math.max(current?.wind_speed_10m ?? 0, ...soon.map(i => hourly.wind_speed_10m?.[i] ?? 0))
  const windNow = windWord(gustNow, speedNow)

  // Wind and temperature are what you feel first; the sky only leads on a calm hour.
  const words = []
  if (!wetNow && !windNow) words.push(skyOf(hourly, soon).word)
  words.push(words.length ? lowerFirst(tempWord(feelsNow)) : tempWord(feelsNow))
  if (windNow) words.push(windNow)
  let line = `${cap(joinWords(words))} right now`
  const gap = tempNow != null ? feelsNow - tempNow : 0
  if (Math.abs(gap) >= 6) line += `, feels like ${fmt(feelsNow)}`
  const sentences = [`${line}.`]

  // Later today: the biggest temperature swing, else a change in the wind.
  const later = idx.slice(3)
  if (later.length) {
    const lf = later.map(i => ({ i, f: feelsAt(hourly, i) })).filter(x => x.f != null)
    const warm = lf.reduce((a, x) => (!a || x.f > a.f ? x : a), null)
    const cold = lf.reduce((a, x) => (!a || x.f < a.f ? x : a), null)
    const up = warm ? warm.f - feelsNow : 0
    const down = cold ? feelsNow - cold.f : 0
    const at = (i) => hourLabel(hourly.time[i])
    if (up >= 10 && up >= down) {
      const w = tempWord(warm.f)
      sentences.push(w !== tempWord(feelsNow) ? `Warming to ${lowerFirst(w)} by ${at(warm.i)}.` : `Warmer by ${at(warm.i)}.`)
    } else if (down >= 10) {
      const w = tempWord(cold.f)
      const same = feelsNow < 52 ? 'Even colder' : 'Cooler'
      sentences.push(w !== tempWord(feelsNow) ? `Turning ${lowerFirst(w)} by ${at(cold.i)}.` : `${same} by ${at(cold.i)}.`)
    } else {
      const laterWind = later.map(i => ({ i, w: windWord(gustAt(hourly, i), hourly.wind_speed_10m?.[i]) }))
      const rank = (w) => WIND_RANK[w] ?? 0
      if (rank(windNow) >= 2) {
        const calm = laterWind.find(x => rank(x.w) <= 1)
        if (calm) sentences.push(`Wind easing by ${at(calm.i)}.`)
      } else {
        const gusty = laterWind.find(x => rank(x.w) >= 2)
        if (gusty) sentences.push(`${cap(gusty.w)} from about ${at(gusty.i)}.`)
      }
    }
  }
  return { sentences, feelsNow, tempNow }
}

/** How the day's high compares with the day before, or null when it isn't worth saying. */
export function changeSentence(diffF, refWord) {
  if (diffF == null || Number.isNaN(diffF)) return null
  const a = Math.abs(diffF)
  const dir = diffF < 0 ? 'colder' : 'warmer'
  if (a >= 15) return `Much ${dir} than ${refWord}.`
  if (a >= 7) return `${cap(dir)} than ${refWord}.`
  if (a >= 4) return `A bit ${dir} than ${refWord}.`
  return `About like ${refWord}.`
}

// What falls over a whole day: snow is only named alone when hardly any of it is rain.
function mainKind(wets) {
  const worst = worstKind(wets)
  if (worst !== 'snow') return worst
  const wetter = wets.filter(w => w.kind !== 'snow')
  const share = wetter.length / wets.length
  if (share < 0.25) return 'snow'
  return share > 0.75 ? worstKind(wetter) : 'mix'
}

/**
 * One sentence for the hours [from, to) of the forecast, for a day's page: how warm it
 * gets and what falls, or the sky on a dry day. `live` when they start with this hour.
 */
export function dayLine({ hourly, from, to, live = false }) {
  const idx = []
  for (let i = from; i < Math.min(to, hourly?.time?.length ?? 0); i++) idx.push(i)
  if (!idx.length) return null
  const dates = new Set(idx.map(i => hourly.time[i].slice(0, 10)))
  // Late in the evening the hours run on past midnight.
  const night = dates.size > 1
  const partList = PARTS.map(part => ({
    part,
    idx: idx.filter(i => { const h = Number(hourly.time[i].slice(11, 13)); return h >= part.from && h < part.to }),
  })).filter(p => p.idx.length)
  const peak = pick(idx.map(i => hourly.temperature_2m?.[i]), 'max')
  const warmth = peak == null ? null : tempWord(peak)
  const wet = precipStory(hourly, idx, partList, live && !night ? 'today' : 'later', live, night ? 'through the night' : undefined, mainKind)
  if (wet) return warmth ? `${warmth}, with ${lowerFirst(wet)}` : wet
  // Judged by daylight while there's any left: a sunny afternoon isn't "clear" for its evening.
  const daylight = idx.filter(i => hourly.is_day?.[i] !== 0)
  const gust = Math.max(0, ...idx.map(i => gustAt(hourly, i)))
  const words = [skyOf(hourly, daylight.length ? daylight : idx).word, warmth && lowerFirst(warmth), gust >= 30 ? 'windy' : null]
  return `${joinWords(words.filter(Boolean))}.`
}

// ── What to wear through the day ──

/**
 * What to wear from hour to hour, for the page behind the Briefing's clothing chips: the
 * waking day (or what's left of it) in stretches that call for the same clothes. An hour
 * that differs by itself joins whichever side is dressed warmer.
 * @returns { stretches: [{ start, to, item, pieces, count, lo, hi }], hours, end, lo, hi, wet };
 *          `to` is a label ("5 PM"), `count` its hours, `hours` each { time, now, feels },
 *          `end` the hour the last one runs up to,
 *          and `wet` what may fall: { noun, sure, from, to, accessory }, or null;
 *          `from` and `to` are null where it runs to that end of the hours
 */
export function outfitPlan({ hourly, dateStr, fromHour = 0, live = false }) {
  const from = live ? Math.max(fromHour, PARTS[0].from) : PARTS[0].from
  const to = live && fromHour >= PARTS[2].to ? 24 : PARTS[2].to
  const rank = (o) => OUTFITS.indexOf(o)
  const same = (a, b) => outfitPieces(a.item).join() === outfitPieces(b.item).join()

  let runs = []
  const join = (list) => list.reduce((out, r) => {
    const last = out[out.length - 1]
    if (!last || !same(last.outfit, r.outfit)) return [...out, r]
    const outfit = rank(r.outfit) > rank(last.outfit) ? r.outfit : last.outfit
    return [...out.slice(0, -1), { outfit, idx: [...last.idx, ...r.idx] }]
  }, [])
  for (const i of indicesFor(hourly, dateStr, from, to)) {
    const outfit = outfitFor(feelsAt(hourly, i))
    if (outfit) runs.push({ outfit, idx: [i] })
  }
  runs = join(runs)
  while (runs.length > 1) {
    const k = runs.findIndex(r => r.idx.length === 1)
    if (k === -1) break
    const before = runs[k - 1], after = runs[k + 1]
    const into = !after || (before && rank(before.outfit) >= rank(after.outfit)) ? before : after
    runs = join(runs.map(r => (r === into ? { ...into, idx: [...into.idx, ...runs[k].idx].sort((a, b) => a - b) } : r))
      .filter((_, n) => n !== k))
  }

  const stretches = runs.map(({ outfit, idx }) => {
    const feels = idx.map(i => feelsAt(hourly, i))
    return {
      start: hourly.time[idx[0]], to: hourAfter(hourly.time, idx[idx.length - 1]), count: idx.length,
      item: outfit.item, pieces: outfitPieces(outfit.item),
      lo: Math.min(...feels), hi: Math.max(...feels),
    }
  })
  const all = runs.flatMap(r => r.idx)
  const nowHere = (i) => live && Number(hourly.time[i].slice(11, 13)) === fromHour
  const hours = all.map(i => ({ time: hourly.time[i], now: nowHere(i), feels: feelsAt(hourly, i) }))
  const last = all[all.length - 1]
  const end = all.length ? {
    time: hourly.time[last + 1] ?? hourly.time[last], now: false,
    feels: feelsAt(hourly, last + 1) ?? feelsAt(hourly, last),
  } : null
  const shown = end ? [...hours, end].map(h => h.feels) : []
  const wets = all.map(i => ({ i, w: hourWet(hourly, i) })).filter(x => x.w)
  const sure = wets.filter(x => x.w.sure)
  const counted = sure.length ? sure : wets
  const kind = worstKind(counted.map(x => x.w))
  return {
    stretches, hours, end,
    lo: end ? Math.min(...shown) : null,
    hi: end ? Math.max(...shown) : null,
    wet: kind ? {
      noun: WET_NOUN[kind], sure: sure.length > 0,
      from: counted[0].i === all[0] ? null : hourLabel(hourly.time[counted[0].i]),
      to: counted.at(-1).i === last ? null : hourAfter(hourly.time, counted.at(-1).i),
      accessory: kind === 'snow' || kind === 'ice' ? 'boots' : 'umbrella',
    } : null,
  }
}

// ── The briefing ──

/**
 * Everything the card says about one day.
 * @param day 'today' | 'tomorrow' (see briefingDay)
 * @param nowHour the place's current hour, 0-23
 * @param hazards dayHazards() for the same day, for the watch-out lines
 */
export function buildBriefing({
  hourly, daily, yesterday, current, todayStr, nowHour, day, hazards = [],
  fmt = (f) => `${Math.round(f)}°`,
}) {
  if (!hourly?.time?.length || !todayStr) return null
  const dateStr = day === 'tomorrow' ? addDays(todayStr, 1) : todayStr
  const dayIdx = daily?.time?.indexOf(dateStr) ?? -1
  const live = day === 'today'

  // The waking day, or what's left of it.
  const from = live ? Math.max(nowHour, PARTS[0].from) : PARTS[0].from
  const to = live && nowHour >= PARTS[2].to ? 24 : PARTS[2].to
  const idx = indicesFor(hourly, dateStr, from, to)
  if (!idx.length) return null

  const partList = PARTS.map(part => ({
    part,
    idx: indicesFor(hourly, dateStr, Math.max(part.from, from), part.to),
  })).filter(p => p.idx.length)
  const parts = partList.map(p => summarizePart(hourly, p.idx, p.part))

  // ── Headline ──
  const wetLine = precipStory(hourly, idx, partList, day, live && nowHour > PARTS[0].from)
  const highD = dayIdx === -1 ? null : daily.temperature_2m_max?.[dayIdx]
  const refHigh = live ? yesterday?.max : dayIdx > 0 ? daily.temperature_2m_max?.[dayIdx - 1] : null
  const diffF = highD != null && refHigh != null ? highD - refHigh : null
  const change = changeSentence(diffF, live ? 'yesterday' : 'today')

  const morning = parts.find(p => p.id === 'morning')
  const afternoon = parts.find(p => p.id === 'afternoon')
  // Once the day is under way, what's still ahead: a high that already passed doesn't count.
  const underway = live && nowHour >= PARTS[0].from
  const aheadMax = pick(idx.map(i => hourly.temperature_2m?.[i]), 'max')
  const peakF = underway ? (aheadMax ?? highD) : (highD ?? aheadMax)
  let skyLine = null
  let headline
  const now = underway ? nowStory({ hourly, idx, current, wetNow: !!hourWet(hourly, idx[0])?.sure, fmt }) : null
  if (now) {
    // Right now first, then rain if it's coming, else the change later today. The day's
    // highs compared say little about stepping outside; this hour against yesterday's does.
    const sentences = [now.sentences[0], wetLine ?? now.sentences[1]]
    const yIdx = hourly.time.indexOf(`${addDays(todayStr, -1)}T${String(nowHour).padStart(2, '0')}:00`)
    const thenF = yIdx === -1 ? null : hourly.temperature_2m?.[yIdx]
    const nowDiff = now.tempNow != null && thenF != null ? now.tempNow - thenF : null
    // Two sentences at most: the comparison only fills an empty second slot.
    if (!sentences[1] && nowDiff != null && Math.abs(nowDiff) >= 7) sentences[1] = changeSentence(nowDiff, 'this time yesterday')
    headline = sentences.filter(Boolean).join(' ')
  } else if (!wetLine) {
    const swing = morning?.feels != null && afternoon?.feels != null ? afternoon.feels - morning.feels : 0
    if (swing >= 20) {
      skyLine = `${tempWord(morning.feels)} start, ${lowerFirst(tempWord(afternoon.feels))} afternoon.`
    } else {
      // Judged by daylight while there's any left: a sunny afternoon isn't "clear" for its evening.
      const daylight = idx.filter(i => hourly.is_day?.[i] !== 0)
      const sky = skyOf(hourly, daylight.length ? daylight : idx)
      const gust = Math.max(0, ...idx.map(i => gustAt(hourly, i)))
      const words = [sky.word, peakF != null ? lowerFirst(tempWord(peakF)) : null, gust >= 30 ? 'windy' : null].filter(Boolean)
      skyLine = words.length > 2
        ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}.`
        : `${words.join(' and ')}.`
    }
  }
  if (!now) {
    const notableChange = diffF != null && Math.abs(diffF) >= 4
    headline = [wetLine ?? skyLine, notableChange || !wetLine ? change : null].filter(Boolean).join(' ')
  }

  // ── What to wear ──
  // Dressed for heading out: the morning, or the next few hours once the day is under way.
  const dressIdx = live && nowHour >= 10 ? idx.slice(0, 4) : indicesFor(hourly, dateStr, from, 10)
  const dressFeels = pick((dressIdx.length ? dressIdx : idx.slice(0, 4)).map(i => feelsAt(hourly, i)), 'min')
  let outfit = null
  const base = outfitFor(dressFeels)
  if (base) {
    // What you'd put on first leads; a big change later in the day gets its own line.
    const when = !live ? 'Tomorrow morning' : nowHour < 10 ? 'This morning' : 'Now'
    let text = base.text
    let then = null
    const rank = (o) => OUTFITS.indexOf(o)
    const warmer = outfitFor(afternoon?.feels)
    const evening = parts.find(p => p.id === 'evening')
    const colder = outfitFor(pick(
      indicesFor(hourly, dateStr, Math.max(18, from), 22).map(i => feelsAt(hourly, i)), 'min',
    ))
    if (morning && warmer && rank(base) - rank(warmer) >= 2) {
      then = { when: 'afternoon', text: warmer.text, item: warmer.item }
    } else if (evening && colder && rank(colder) - rank(base) >= 2) {
      then = { when: 'evening', text: colder.text, item: colder.item }
    }
    const wets = idx.map(i => hourWet(hourly, i)).filter(Boolean)
    const sure = wets.filter(w => w.sure)
    const kind = worstKind(sure.length ? sure : wets)
    let accessory = null
    if (kind) {
      const boots = kind === 'snow' || kind === 'ice'
      accessory = boots ? 'boots' : 'umbrella'
      text += boots
        ? (sure.length ? ', wear boots' : ', boots just in case')
        : (sure.length ? ', bring an umbrella' : ', an umbrella just in case')
    }
    const thenText = then ? `Then ${lowerFirst(then.text)} by the ${then.when}` : null
    outfit = {
      when, text, then: thenText, item: base.item, accessory, feels: dressFeels,
      later: then && { when: then.when, item: then.item },
    }
  }

  // ── Watch out ──
  // Rain is in the headline and the umbrella; ordinary storms are in the headline too.
  const watch = hazards
    .filter(h => h.id !== 'dry' && h.id !== 'rain' && h.level !== 'good' && h.level !== 'info')
    .filter(h => h.id !== 'storm' || h.level === 'severe')
    .slice(0, 2)

  const sureWet = idx.some(i => hourWet(hourly, i)?.sure)
  const serious = watch.find(h => h.level === 'severe' || h.level === 'warning')
  const notable = sureWet || (diffF != null && Math.abs(diffF) >= 7) || !!serious ||
    (dressFeels != null && dressFeels <= 20) || (afternoon?.feels != null && afternoon.feels >= 95)

  return {
    day, dateStr, headline, outfit, parts, watch, notable,
    // What colours the card: a serious hazard, else precipitation, else the day's warmth.
    tone: serious ? serious.level : sureWet ? 'wet' : 'temp',
    toneF: peakF,
  }
}
