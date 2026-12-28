// The Briefing card's words: which day it covers, a headline about what's different, what
// to wear, and the morning, afternoon and evening. Pure, so it can be tested
// (briefing.test.js); BriefingCard.jsx draws it.
import { hourlyAsNow, nowcastEnd, RAIN_CODES, SNOW_CODES, THUNDER_CODES } from './weatherCodes'

const FREEZING_CODES = new Set([56, 57, 66, 67])
const FOG_CODES = new Set([45, 48])
const SLEET = 77
const SHOWER_CODES = new Set([80, 81, 82])
const DRIZZLE_CODES = new Set([51, 53, 55])

/** A wet hour counts as likely at this chance, and as possible at MAYBE_POP. */
const SURE_POP = 40
/** What an hour needs before rain is said to be likely around it, as on the rain card. */
const START_POP = 60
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

// What the Details tile names of an outfit with more pieces than need saying.
const NAMED_PIECES = { shorts: ['shorts'], coat: ['coat'], parka: ['coat', 'beanie'] }

/** Whether one outfit's item is for colder weather than another's, in different pieces. */
export function warmerDressed(item, than) {
  const rank = (id) => OUTFITS.findIndex(o => o.item === id)
  return rank(item) > rank(than) && outfitPieces(item).join() !== outfitPieces(than).join()
}

/**
 * An outfit in a few words, for its Details tile: every piece when there are one or two, else
 * the ones that matter most ("Coat and boots"), and "Bundle up" when it's cold enough for all
 * of them. The tile's icons show the rest.
 */
export function outfitWords(item, accessory = null) {
  if (item === 'beanie' || item === 'mitten') return 'Bundle up'
  const all = outfitPieces(item, accessory)
  const ids = all.length <= 2 ? all : [...(NAMED_PIECES[item] ?? PIECES[item]), ...(accessory ? [accessory] : [])]
  const names = ids.map((id, i) => (i ? PIECE_LABELS[id].toLowerCase() : PIECE_LABELS[id]))
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? ''
}

export function outfitFor(feels) {
  if (feels == null || Number.isNaN(feels)) return null
  return OUTFITS.find(o => feels >= o.min)
}

const lowerFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1)
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

/** Keeps "1 PM" together when a line wraps. */
const keepTimes = (s) => s.replace(/(\d) (AM|PM)\b/g, '$1\u00a0$2')

/** Degrees between two temperatures as shown, in the reader's unit. */
const degreesApart = (a, b, fmt) => Math.abs(parseInt(fmt(a), 10) - parseInt(fmt(b), 10))

export function addDays(dateStr, n) {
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
  if (code === 68) return 'mix'
  if (SNOW_CODES.has(code)) return 'snow'
  if (SHOWER_CODES.has(code)) return 'showers'
  if (DRIZZLE_CODES.has(code)) return 'drizzle'
  if (RAIN_CODES.has(code)) return 'rain'
  return null
}

const KIND_RANK = { storm: 5, ice: 4, sleet: 3.5, mix: 3.2, snow: 3, rain: 2, showers: 2, drizzle: 1 }

/** An hour's precipitation: { kind, sure } when likely or possible, else null. Sleet counts as snow here. */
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

/** The same with sleet by its own name, for the Briefing's words. */
function wetOf(hourly, i) {
  const wet = hourWet(hourly, i)
  return wet && hourly.weather_code?.[i] === SLEET ? { ...wet, kind: 'sleet' } : wet
}

const worstKind = (wets) => wets.reduce((a, w) => (!a || KIND_RANK[w.kind] > KIND_RANK[a] ? w.kind : a), null)

// The worst of these names a spell only when it's at least half of it. In fewer hours it gets
// its own time instead: one hour of thunder doesn't make ten hours of rain "Storms".
const ASIDES = ['storm', 'ice', 'sleet']
function mainKind(wets) {
  const worst = worstKind(wets)
  if (!ASIDES.includes(worst)) return worst
  const others = wets.filter(w => w.kind !== worst)
  return others.length && (wets.length - others.length) * 2 < wets.length ? mainKind(others) : worst
}

const accessoryFor = (kind) => (['snow', 'ice', 'sleet', 'mix'].includes(kind) ? 'boots' : 'umbrella')

/**
 * Boots or an umbrella for heading out now, from what's falling this hour, else in the next
 * few. Rain later on is worth carrying an umbrella for, but snow tonight is no reason to put
 * boots on this afternoon: the clothing page has when to.
 * @param soon the next few hours, from the one under way; `all` runs to the end of the day
 */
function headingOut(hourly, soon, all) {
  const wetAt = (list) => list.map(i => wetOf(hourly, i)).filter(Boolean)
  const first = soon.length ? wetOf(hourly, soon[0]) : null
  if (first?.sure) return [first]
  const near = wetAt(soon)
  return near.length ? near : wetAt(all).filter(w => accessoryFor(w.kind) === 'umbrella')
}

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
  if (n && idx.filter(i => FOG_CODES.has(hourly.weather_code?.[i])).length >= n / 2) return { id: 'fog', isDay, word: 'Foggy' }
  if (avg < 1.2) return { id: 'clear', isDay, word: isDay ? 'Sunny' : 'Clear' }
  if (avg < 2.3) return { id: 'partly', isDay, word: isDay ? 'Partly sunny' : 'Partly cloudy' }
  return { id: 'cloudy', isDay, word: 'Cloudy' }
}

const gustAt = (hourly, i) => hourly.wind_gusts_10m?.[i] ?? hourly.wind_speed_10m?.[i] ?? 0

const PART_WET_WORD = { storm: 'Storms', ice: 'Icy', sleet: 'Sleet', mix: 'Rain, snow', snow: 'Snow', rain: 'Rain', showers: 'Showers', drizzle: 'Drizzle' }
const MAYBE_WORD = { storm: 'Storms possible', ice: 'Ice possible', sleet: 'Maybe sleet', mix: 'Maybe rain, snow', snow: 'Maybe snow' }

/** One part of the day: temperature, one word, and an icon key. */
function summarizePart(hourly, idx, part) {
  const temps = idx.map(i => hourly.temperature_2m?.[i])
  const feels = idx.map(i => feelsAt(hourly, i))
  // The number you'd plan by: the morning's chill, the afternoon's warmth, the evening's middle.
  const how = part.id === 'morning' || part.id === 'overnight' ? 'min' : part.id === 'afternoon' ? 'max' : 'mean'
  const wets = idx.map(i => wetOf(hourly, i)).filter(Boolean)
  const sure = wets.filter(w => w.sure)
  const sky = skyOf(hourly, idx)
  const gust = Math.max(0, ...idx.map(i => gustAt(hourly, i)))
  const foggy = idx.filter(i => FOG_CODES.has(hourly.weather_code?.[i])).length >= idx.length / 2

  let word, icon
  if (sure.length) {
    const kind = worstKind(sure)
    word = PART_WET_WORD[kind]
    icon = kind === 'showers' ? 'rain' : kind === 'sleet' || kind === 'mix' ? 'snow' : kind
  } else if (wets.length) {
    const kind = worstKind(wets)
    word = MAYBE_WORD[kind] ?? 'Maybe rain'
    icon = ['snow', 'sleet', 'mix'].includes(kind) ? 'snow' : kind === 'storm' ? 'storm' : 'drizzle'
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

/** An hour's label, with the minutes when it isn't on the hour: "4:15 AM". */
function timeLabel(iso) {
  const m = iso.slice(14, 16), h = Number(iso.slice(11, 13))
  return m === '00' ? hourLabel(iso) : `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`
}

/** The hour after index i, as a label ("until 11 AM" means wet through 10). */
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

const WET_NOUN = { storm: 'Storms', ice: 'Freezing rain', sleet: 'Sleet', mix: 'Rain and snow', snow: 'Snow', rain: 'Rain', showers: 'Showers', drizzle: 'Drizzle' }
const MAYBE_NOUN = { storm: 'storms', ice: 'freezing rain', sleet: 'sleet', mix: 'rain and snow', snow: 'snow', rain: 'rain', showers: 'showers', drizzle: 'drizzle' }

/** Rain that turns to snow, or the other way: "Rain until 7 AM, then snow from 1 to 6 PM." */
function changeStory(hourly, [a, b], start, end, slack = 1) {
  const times = hourly.time
  const noun = (run) => WET_NOUN[mainKind(run.hours.map(x => x.w))]
  const a0 = a.hours[0].i, a1 = a.hours.at(-1).i
  const b0 = b.hours[0].i, b1 = b.hours.at(-1).i
  const joined = b0 - a1 <= 2
  const aEnd = joined ? hourLabel(times[b0]) : hourAfter(times, a1)
  const lead = a0 <= start + slack ? `until ${aEnd}` : `from ${rangeText(hourLabel(times[a0]), aEnd)}`
  const toEnd = b1 >= end - 1
  const when = joined ? (toEnd ? '' : ` until ${hourAfter(times, b1)}`)
    : toEnd ? ` after ${hourLabel(times[b0])}`
    : ` from ${rangeText(hourLabel(times[b0]), hourAfter(times, b1))}`
  return `${noun(a)} ${lead}, then ${lowerFirst(noun(b))}${when}.`
}

/** Storms, ice or sleet in only some of a wet spell, each with its time: "storms around 3 PM". */
function asideNotes(hourly, idx, day) {
  const sure = idx.map(i => ({ i, w: wetOf(hourly, i) })).filter(x => x.w?.sure)
  return ASIDES.flatMap(kind => {
    const at = sure.filter(x => x.w.kind === kind).map(x => x.i)
    if (!at.length) return []
    const a = at[0], b = at.at(-1)
    const when = b - a + 1 !== at.length ? 'at times'
      : day === 'today' && a === idx[0] ? `until ${hourAfter(hourly.time, b)}`
      : at.length === 1 ? `around ${hourLabel(hourly.time[a])}`
      : `from ${rangeText(hourLabel(hourly.time[a]), hourAfter(hourly.time, b))}`
    return [{ noun: MAYBE_NOUN[kind], when }]
  })
}

/** The spell's sentence, with any storms or ice it doesn't name itself. Arguments as spellStory's. */
function precipStory(hourly, idx, partList, day, ...rest) {
  const line = spellStory(hourly, idx, partList, day, ...rest)
  const extra = line ? asideNotes(hourly, idx, day).filter(x => !line.toLowerCase().includes(x.noun)) : []
  if (!extra.length) return line
  const text = extra.map(x => `${x.noun} ${x.when}`).join(' and ')
  return line.includes(', then') ? `${line} ${cap(text)}.` : `${line.slice(0, -1)}, ${text}.`
}

/** When precipitation comes and goes, in one sentence; null on a dry day. `wholeDay` when it
    covers a day from its start, so a dry morning is worth naming. `slack`: how many hours in it
    can start and still count as falling now; 0 when the first hour is known, not forecast.
    `startSaid`: the rain card above already says when it starts. `wetEnds`: when what's falling
    now stops, by the 15-minute forecast. */
function spellStory(hourly, idx, partList, day, underway, throughout = underway ? 'for the rest of the day' : 'most of the day', wholeDay = false, slack = 1, startSaid = false, wetEnds = null) {
  const times = hourly.time
  const wet = idx.map(i => ({ i, w: wetOf(hourly, i) }))
  const sure = wet.filter(x => x.w?.sure)
  const isSnowy = (x) => ['snow', 'sleet', 'mix'].includes(x.w.kind)
  if (sure.length) {
    const start = idx[0], end = idx[idx.length - 1]
    // Rain and snow are told apart, each with its own hours.
    const runs = []
    for (const x of sure) {
      const snow = isSnowy(x)
      if (runs.at(-1)?.snow === snow) runs.at(-1).hours.push(x)
      else runs.push({ snow, hours: [x] })
    }
    if (runs.length === 2) return changeStory(hourly, runs, start, end, slack)
    const noun = runs.length > 2
      ? `${WET_NOUN[mainKind(sure.filter(x => !isSnowy(x)).map(x => x.w))]} and snow`
      : WET_NOUN[mainKind(sure.map(x => x.w))]
    let first = sure[0].i, last = sure[sure.length - 1].i
    // A storm's less likely hours count too: the chip and the Storm Center time it by them all.
    const stormy = (i) => noun === WET_NOUN.storm && wet.some(x => x.i === i && x.w?.kind === 'storm')
    if (stormy(first)) while (stormy(first - 1)) first--
    if (stormy(last)) while (stormy(last + 1)) last++
    const span = last - first + 1
    // Over within two hours: to the quarter hour, as the rain card has it. Not when the hours
    // have more on the way after those two.
    if (wetEnds && first <= start + slack && times[last] < nowcastEnd(times[start])) {
      return `${noun} until ${timeLabel(wetEnds)}${wet.some(x => x.w && x.i > last) ? '' : ', then dry'}.`
    }
    const scattered = span >= 4 && sure.length < span * 0.6
    const lead = scattered ? `${noun} on and off` : noun
    if (sure.length >= idx.length * 0.8) {
      // Dry now, with a wet day ahead: when it starts matters most.
      if (day !== 'today' || startSaid || first <= start + slack) return `${noun} ${throughout}.`
      const likely = sure.find(x => hourly.precipitation_probability?.[x.i] >= START_POP)?.i
      const near = likely != null && likely - first <= 3
      const from = hourLabel(times[near ? likely : first])
      return `${noun} ${near ? 'likely around' : 'after'} ${from}, then ${throughout === 'tonight' ? 'through the night' : throughout}.`
    }
    // Only dry if there isn't even a chance on that side.
    const dryAfter = !wet.some(x => x.w && x.i > last)
    const dryBefore = !wet.some(x => x.w && x.i < first)
    if (first <= start + slack) return `${lead} until ${hourAfter(times, last)}${dryAfter ? ', then dry' : ''}.`
    if (last >= end - 1) {
      const at = hourLabel(times[first])
      return wholeDay && dryBefore ? `Dry until ${at}, then ${lowerFirst(lead)}.` : `${lead} after ${at}.`
    }
    return `${lead} from ${rangeText(hourLabel(times[first]), hourAfter(times, last))}.`
  }
  const maybe = wet.filter(x => x.w)
  if (!maybe.length) return null
  const noun = MAYBE_NOUN[worstKind(maybe.map(x => x.w))]
  const parts = partList.filter(p => maybe.some(x => p.idx.includes(x.i)))
  if (parts.length === 1) {
    const name = parts[0].part.id
    return `A chance of ${noun} ${day === 'today' ? `this ${name}` : `in the ${name}`}.`
  }
  // After the evening's last hour: over by midnight, or on into the night.
  if (!parts.length) return `A chance of ${noun} ${maybe.every(x => Number(times[x.i].slice(11, 13)) >= 22) ? 'before midnight' : 'overnight'}.`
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

/** "Sunny but cold": the sky and the warmth, or the warmth and the wind. */
function wordsNow(sky, warmth, wind) {
  if (wind) return `${warmth} and ${wind}`
  if (!sky) return warmth
  return `${sky} ${/sunny/i.test(sky) && /Chilly|Cold|Frigid/.test(warmth) ? 'but' : 'and'} ${lowerFirst(warmth)}`
}

/**
 * Once the day is under way: what it's like outside, then the one thing worth knowing about
 * later. Rain leads when there is any; else a big change in temperature, a change in the
 * wind, how it compares with yesterday, or just where the temperature is heading.
 * The daily high says little once it's passed, so this goes by the hours ahead.
 */
function nowStory({ hourly, idx, current, wetLine, nowHour, thenF, fmt }) {
  const soon = idx.slice(0, 2)
  const tempAt = (i) => hourly.temperature_2m?.[i]
  const tempNow = current?.temperature_2m ?? tempAt(idx[0])
  const feelsNow = current?.apparent_temperature ?? feelsAt(hourly, idx[0])
  if (feelsNow == null) return null
  const wetNow = !!wetLine && !!hourWet(hourly, idx[0])?.sure
  const gustNow = Math.max(current?.wind_gusts_10m ?? 0, ...soon.map(i => gustAt(hourly, i)))
  const speedNow = Math.max(current?.wind_speed_10m ?? 0, ...soon.map(i => hourly.wind_speed_10m?.[i] ?? 0))
  const windNow = windWord(gustNow, speedNow)
  const night = nowHour >= 17 && hourly.is_day?.[idx[0]] === 0

  // Wind and temperature are what you feel first; the sky only leads on a calm hour.
  const words = wordsNow(wetNow ? null : skyOf(hourly, soon).word, tempWord(feelsNow), windNow)
  const feelsOff = tempNow != null && Math.abs(feelsNow - tempNow) >= 6
  const feels = feelsOff ? `, feels like ${fmt(feelsNow)}` : ''

  // Later today: the biggest temperature swing, else a change in the wind.
  const change = () => {
    const later = idx.slice(3)
    const lf = later.map(i => ({ i, f: feelsAt(hourly, i) })).filter(x => x.f != null)
    if (!lf.length) return null
    const warm = lf.reduce((a, x) => (x.f > a.f ? x : a))
    const cold = lf.reduce((a, x) => (x.f < a.f ? x : a))
    const up = warm.f - feelsNow, down = feelsNow - cold.f
    const at = (i) => hourLabel(hourly.time[i])
    if (up >= 10 || down >= 10) {
      const rising = up >= down
      const x = rising ? warm : cold
      const t = tempAt(x.i)
      // Follows a "feels like" with another; else the plain temperature, if that moves too.
      const plain = !feelsOff && t != null && tempNow != null && (rising ? t - tempNow : tempNow - t) >= 5
      if (plain || feelsOff) return `${rising ? 'Up' : 'Down'} to ${fmt(plain ? t : x.f)} by ${at(x.i)}.`
      return `Feeling like ${fmt(x.f)} by ${at(x.i)}.`
    }
    const rank = (w) => WIND_RANK[w] ?? 0
    const laterWind = later.map(i => ({ i, w: windWord(gustAt(hourly, i), hourly.wind_speed_10m?.[i]) }))
    if (rank(windNow) >= 2) {
      const calm = laterWind.find(x => rank(x.w) <= 1)
      return calm ? `Calmer by ${at(calm.i)}.` : null
    }
    const gusty = laterWind.find(x => rank(x.w) >= 2)
    return gusty ? `${cap(gusty.w)} after ${at(gusty.i)}.` : null
  }

  // Already falling: how long, then only what the wind or the chill adds to it.
  if (wetNow) return [wetLine, windNow || feelsOff ? `${words}${feels}.` : change()].filter(Boolean).join(' ')
  // "For now" only when the rain has a start still to come.
  if (wetLine) return `${wetLine} ${words}${feels || (/ (after|from|around) /.test(wetLine) ? ' for now' : '')}.`

  const line = `${words}${night ? ' tonight' : ''}${feels}`
  const next = change()
  // Right after a "feels like", so its number reads as one too.
  if (next) return feelsOff && /^(Up|Down)/.test(next) ? `${line}, ${lowerFirst(next)}` : `${line}. ${next}`
  if (tempNow != null && thenF != null && Math.abs(tempNow - thenF) >= 7) {
    return `${line}. ${degreesApart(tempNow, thenF, fmt)}° ${tempNow > thenF ? 'warmer' : 'colder'} than this time yesterday.`
  }
  // Nothing much to say: where the temperature is heading, unless a "feels like" is there.
  if (feelsOff || tempNow == null) return `${line}.`
  const peak = pick(idx.map(tempAt), 'max')
  if (nowHour < 15 && peak != null && peak - tempNow >= 3) {
    return `${line}, ${peak < 52 ? `${fmt(peak)} at best` : `up to ${fmt(peak)}`} today.`
  }
  const overnight = []
  for (let i = idx[0]; i < hourly.time.length && i < idx[0] + 30 - nowHour; i++) overnight.push(tempAt(i))
  const low = pick(overnight, 'min')
  if (nowHour >= 15 && low != null && tempNow - low >= 3) return `${line}, down to ${fmt(low)}${night ? '' : ' tonight'}.`
  return `${line}.`
}

/** The day's high, against the day before's when they differ enough: "high of 14°, up from 9° today". */
export function highPhrase({ high, ref = null, refWord, fmt }) {
  if (high == null || Number.isNaN(high)) return null
  const d = ref == null ? 0 : high - ref
  const versus = Math.abs(d) >= 4 && fmt(high) !== fmt(ref) ? `, ${d > 0 ? 'up' : 'down'} from ${fmt(ref)} ${refWord}` : ''
  return `high of ${fmt(high)}${versus}`
}

const SAID = {
  rain: /rain|shower|drizzle/i, storm: /storm/i, snow: /snow|flurr/i, ice: /\bic[ey]|freezing|sleet|wintry/i,
  'swing-day': /(warmer|colder) than|(up|down) from/i, 'swing-range': /in the morning/i,
}

/**
 * What to watch for that the headline hasn't already said, for the chips under it.
 * Serious hazards always stay. Of the unusual things, one per kind: "Record warmth
 * possible" doesn't need "Warmest day this week" beside it.
 */
export function unsaidWatch({ headline, hazards = [], heads = [] }) {
  const said = (id) => !!SAID[id]?.test(headline ?? '')
  const isSerious = (h) => h.level === 'severe' || h.level === 'warning'
  const tones = new Set()
  const fresh = heads.filter(x => {
    if (said(x.id) || tones.has(x.tone)) return false
    tones.add(x.tone)
    return true
  })
  return [
    ...hazards.filter(isSerious).map(h => ({ kind: 'hazard', h })),
    ...fresh.map(x => ({ kind: 'heads', x })),
    // An all-clear ("Dry rest of the day") is in the headline too.
    ...hazards.filter(h => !isSerious(h) && h.level !== 'good' && !said(h.id)).map(h => ({ kind: 'hazard', h })),
  ]
}

// ── What to wear through the day ──

/**
 * What to wear from hour to hour, for the page behind the Briefing's clothing chips: the
 * waking day (or what's left of it) in stretches that call for the same clothes. An hour
 * that differs by itself joins whichever side is dressed warmer.
 * @returns { stretches: [{ start, to, item, pieces, count, lo, hi }], hours, end, lo, hi, wet };
 *          `to` is a label ("5 PM"), `count` its hours, `hours` each { time, now, feels },
 *          `end` the hour the last one runs up to,
 *          and `wet` what may fall, first to come first: { noun, sure, from, to, accessory },
 *          one for the hours that want an umbrella and one for those that want boots;
 *          `from` and `to` are null where it runs to that end of the hours
 */
export function outfitPlan({ hourly, dateStr, fromHour = 0, live = false }) {
  const from = live ? Math.max(fromHour, PARTS[0].from) : PARTS[0].from
  // An evening runs on to midnight, or its last hours would be a chart of one or two.
  const to = live && fromHour >= PARTS[2].from ? 24 : PARTS[2].to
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
  const wets = all.map(i => ({ i, w: wetOf(hourly, i) })).filter(x => x.w)
  // Whichever the first wet hour wants comes first.
  const wet = [...new Set(wets.map(x => accessoryFor(x.w.kind)))].map(accessory => {
    const group = wets.filter(x => accessoryFor(x.w.kind) === accessory)
    const sure = group.filter(x => x.w.sure)
    const counted = sure.length ? sure : group
    return {
      noun: WET_NOUN[worstKind(counted.map(x => x.w))], sure: sure.length > 0,
      from: counted[0].i === all[0] ? null : hourLabel(hourly.time[counted[0].i]),
      to: counted.at(-1).i === last ? null : hourAfter(hourly.time, counted.at(-1).i),
      accessory,
    }
  })
  return {
    stretches, hours, end,
    lo: end ? Math.min(...shown) : null,
    hi: end ? Math.max(...shown) : null,
    wet,
  }
}

// ── Tonight ──

/** The parts of a night, in hours from the evening's own midnight: 30 is 6 AM the next day. */
const NIGHT_PARTS = [
  { id: 'evening',   label: 'Evening',   from: 18, to: 22 },
  { id: 'overnight', label: 'Overnight', from: 22, to: 30 },
  { id: 'morning',   label: 'Morning',   from: 30, to: 34 },
]

/**
 * From this evening to tomorrow morning, for the Briefing once the day is over: an evening's
 * last hours by themselves are too few to draw, and its high has passed.
 * @returns null before 6 PM or without the hours, else { from, to, spans, parts, low, lowAt };
 *          `from` and `to` count on past 24, `spans` are the parts with the hours each covers,
 *          and `lowAt` is a label ("6 AM"), or null when it's coldest now
 */
export function nightAhead({ hourly, todayStr, nowHour }) {
  if (nowHour < NIGHT_PARTS[0].from) return null
  const first = hourly?.time?.indexOf(`${todayStr}T${String(nowHour).padStart(2, '0')}:00`) ?? -1
  const to = NIGHT_PARTS.at(-1).to
  if (first === -1 || first + to - nowHour >= hourly.time.length) return null
  // An evening with an hour left is no part of its own.
  const spans = NIGHT_PARTS.filter(p => p.to - nowHour >= 2)
    .map((p, k) => ({ ...p, from: k ? p.from : nowHour }))
  const range = (a, b) => Array.from({ length: b - a }, (_, k) => first + a - nowHour + k)
  const temps = range(nowHour, to + 1).map(i => ({ i, t: hourly.temperature_2m?.[i] })).filter(x => x.t != null)
  if (!temps.length) return null
  const cold = temps.reduce((a, x) => (x.t < a.t ? x : a))
  return {
    from: nowHour, to, spans,
    parts: spans.map(p => summarizePart(hourly, range(p.from, p.to), p)),
    low: cold.t, lowAt: cold.i === first ? null : hourLabel(hourly.time[cold.i]),
  }
}

// ── The briefing ──

/**
 * Everything the card says about one day.
 * @param day 'today' | 'tomorrow'
 * @param nowHour the place's current hour, 0-23
 * @param hazards dayHazards() for the same day, for the watch-out lines
 * @param heads   dayHeadsUp() for the same day: when a chip says how unusual the temperature
 *                is, the headline leaves out how it compares
 * @param liveCode the weather now, where it's known: it speaks for the hour under way
 * @param wetEnds when what's falling now stops, if that's within two hours (rainEnds in rainSoon.js)
 * @param startSaid whether the rain card is showing above, which says when rain starts
 */
export function buildBriefing({
  hourly: forecast, daily, yesterday, current, todayStr, nowHour, day, hazards = [], heads = [], liveCode = null, startSaid = false, wetEnds = null,
  fmt = (f) => `${Math.round(f)}°`,
}) {
  if (!forecast?.time?.length || !todayStr) return null
  const hourly = hourlyAsNow(forecast, forecast.time.indexOf(`${todayStr}T${String(nowHour).padStart(2, '0')}:00`), liveCode)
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
  // Up before dawn, the rain falling now counts too.
  // By evening it runs on to the morning: a storm after midnight is still tonight's.
  const wetIdx = !live ? idx
    : nowHour < PARTS[0].from ? indicesFor(hourly, dateStr, nowHour, to)
    : nowHour >= PARTS[2].from ? [...indicesFor(hourly, dateStr, nowHour, 24), ...indicesFor(hourly, addDays(dateStr, 1), 0, PARTS[0].from)]
    : idx
  const wetLine = precipStory(hourly, wetIdx, partList, day, live && nowHour > PARTS[0].from,
    live && nowHour >= PARTS[2].from ? 'tonight' : undefined, !live || nowHour < PARTS[0].from, live && liveCode != null ? 0 : 1, startSaid, live ? wetEnds : null)
  const highD = dayIdx === -1 ? null : daily.temperature_2m_max?.[dayIdx]
  const refHigh = live ? yesterday?.max : dayIdx > 0 ? daily.temperature_2m_max?.[dayIdx - 1] : null
  const diffF = highD != null && refHigh != null ? highD - refHigh : null

  const morning = parts.find(p => p.id === 'morning')
  const afternoon = parts.find(p => p.id === 'afternoon')
  // Once the day is under way, what's still ahead: a high that already passed doesn't count.
  const underway = live && nowHour >= PARTS[0].from
  const aheadMax = pick(idx.map(i => hourly.temperature_2m?.[i]), 'max')
  const peakF = underway ? (aheadMax ?? highD) : (highD ?? aheadMax)
  let headline = null
  if (underway) {
    const yIdx = hourly.time.indexOf(`${addDays(todayStr, -1)}T${String(nowHour).padStart(2, '0')}:00`)
    headline = nowStory({
      hourly, idx, current, wetLine, nowHour, fmt,
      thenF: yIdx === -1 ? null : hourly.temperature_2m?.[yIdx],
    })
  }
  if (!headline) {
    const unusual = heads.some(x => /^(record|warm|cold)-(high|low|normal)$/.test(x.id))
    const high = highPhrase({ high: peakF, ref: unusual || underway ? null : refHigh, refWord: live ? 'yesterday' : 'today', fmt })
    if (wetLine) {
      headline = [wetLine, high && `${cap(high)}.`].filter(Boolean).join(' ')
    } else {
      // Judged by daylight while there's any left: a sunny afternoon isn't "clear" for its evening.
      const daylight = idx.filter(i => hourly.is_day?.[i] !== 0)
      const gust = Math.max(0, ...idx.map(i => gustAt(hourly, i)))
      const sky = `${skyOf(hourly, daylight.length ? daylight : idx).word}${gust >= 30 ? ' and windy' : ''}`
      const span = (k) => (morning?.[k] != null && afternoon?.[k] != null ? afternoon[k] - morning[k] : 0)
      if (span('feels') >= 20) {
        // A cold start and a mild afternoon: both numbers, as felt if only that differs.
        const k = span('temp') >= 15 ? 'temp' : 'feels'
        headline = `${sky}, ${k === 'feels' ? 'feels like ' : ''}${fmt(morning[k])} in the morning and ${fmt(afternoon[k])} by afternoon.`
      } else {
        headline = `${high ? `${sky}, ${high}` : sky}.`
      }
    }
  }
  headline = keepTimes(headline)
  const wet = wetLine ? keepTimes(wetLine) : null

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
    // Up to midnight: rain before dawn is no reason to take an umbrella out tonight.
    const wets = live ? headingOut(hourly, idx.slice(0, 4), wetIdx.filter(i => hourly.time[i].startsWith(dateStr))) : wetIdx.map(i => hourWet(hourly, i)).filter(Boolean)
    const sure = wets.filter(w => w.sure)
    const kind = worstKind(sure.length ? sure : wets)
    let accessory = null
    if (kind) {
      accessory = accessoryFor(kind)
      const boots = accessory === 'boots'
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
    day, dateStr, headline, wet, outfit, parts, watch, notable,
    // What colours the card: a serious hazard, else precipitation, else the day's warmth.
    tone: serious ? serious.level : sureWet ? 'wet' : 'temp',
    toneF: peakF,
  }
}
