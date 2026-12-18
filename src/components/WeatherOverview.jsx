import { memo } from 'react'
import { Sun, Moon, Cloud, CloudMoon, CloudSun, CloudFog, CloudRain, CloudSnow, CloudLightning, Droplets, Sunset, Thermometer, Shirt, Wind, Snowflake } from 'lucide-react'
import { TankTop, Shorts, LongSleeve, Hoodie, Jacket, Coat, Parka, Beanie, Mitten, Boot, RainUmbrella } from './clothingGlyphs'
import { WindTurbine } from './WindTurbine'
import { SNOW_CODES, getWeatherInfo, liveWeatherCode, nowcastHourlyCode, precipTier, tempInk } from '../utils/weatherCodes'
import { formatWind, unitSuffix, unitValue } from '../utils/units'
import { LINE_ICON_FOR_ID } from '../utils/iconSet'
import { getMoonInfo } from '../utils/moon'
import { outfitFor } from '../utils/briefing'

const lucideForCode = (code, isNight) =>
  LINE_ICON_FOR_ID[getWeatherInfo(code, isNight).icon] ?? Thermometer

function iconForInsight(text, isDay) {
  const t = text.toLowerCase()
  if (/thunder|stormy|storms/.test(t))          return CloudLightning
  if (/freezing rain|sleet|freezing drizzle/.test(t)) return CloudSnow
  if (/snow/.test(t))                           return CloudSnow
  if (/heat wave/.test(t))                      return Thermometer
  if (/air quality|smoke|smog|haze/.test(t))    return Wind
  if (/freezing/.test(t))                       return Snowflake
  if (/rain|shower|drizzle/.test(t))            return CloudRain
  if (/fog/.test(t))                            return CloudFog
  if (/wind/.test(t))                           return WindTurbine
  if (/\buv\b/.test(t))                         return Sun
  if (/hot|heat/.test(t))                       return Thermometer
  if (/warmer|cooler|warming|cooling|arctic|cold (snap|spell)|degrees|temperature/.test(t)) return Thermometer
  if (/overcast|cloud/.test(t))                 return Cloud
  if (/clear|sunny|sunshine|\bsun\b/.test(t))   return isDay ? Sun : Moon
  return isDay ? CloudSun : Cloud
}

const LEVEL_COLOR = {
  severe: 'var(--cond-red)', warning: 'var(--cond-orange)', info: 'var(--cond-info)',
  notice: '#8b949e', good: 'var(--cond-green)', neutral: 'var(--text-tertiary)',
}
const insightColor = (item) =>
  item.level === 'severe' && !item.immediate ? '#f4602d'
    : LEVEL_COLOR[item.level] ?? 'var(--text-tertiary)'

const SEVERE_CODES   = new Set([95, 96, 99, 82])
const ICE_CODES      = new Set([56, 57, 66, 67]) // freezing rain/drizzle — hazardous at any intensity
const HEAVY_CODES    = new Set([65, 75, 86])
const MODERATE_CODES = new Set([63, 73, 81, 55])
const LIGHT_CODES    = new Set([51, 53, 61, 71, 77, 80, 85])
const FOG_CODES      = new Set([45, 48])
// Clothing advice counts precipitation this many hours out, at this chance or more.
const WET_SOON_HOURS = 6
const WET_SOON_POP   = 40

function classify(code) {
  if (SEVERE_CODES.has(code))   return 'severe'
  if (ICE_CODES.has(code))      return 'ice'
  if (HEAVY_CODES.has(code))    return 'heavy'
  if (MODERATE_CODES.has(code)) return 'moderate'
  if (LIGHT_CODES.has(code))    return 'light'
  if (FOG_CODES.has(code))      return 'fog'
  return 'clear'
}

function classifyExt(code) {
  const base = classify(code)
  if (base !== 'clear') return base
  if (code === 3) return 'overcast'
  if (code === 2) return 'pcloudy'
  return 'sunny'
}
const RANK = { severe: 0, ice: 1, heavy: 2, moderate: 3, light: 4, fog: 5, overcast: 6, pcloudy: 7, sunny: 8 }
const isPrecipCat = (cat) => RANK[cat] <= RANK.light
const isGoodCat   = (cat) => cat === 'sunny' || cat === 'pcloudy'
const worstOf     = (list) => list.reduce((acc, c) => {
  const cat = classifyExt(c); return RANK[cat] < RANK[acc] ? cat : acc
}, 'sunny')
const worstCodeOf = (list) => list.reduce(
  (acc, c) => RANK[classifyExt(c)] < RANK[classifyExt(acc)] ? c : acc, list[0]
)

function precipPhrase(cat, code) {
  if (cat === 'severe')   return [95, 96, 99].includes(code) ? 'a thunderstorm' : 'violent showers'
  if (cat === 'ice')      return code === 56 || code === 57 ? 'freezing drizzle' : 'freezing rain'
  if (cat === 'heavy')    return SNOW_CODES.has(code) ? 'heavy snow' : 'heavy rain'
  if (cat === 'moderate') return SNOW_CODES.has(code) ? 'moderate snow' : 'rain'
  if (cat === 'light')    return SNOW_CODES.has(code) ? 'light snow' : 'showers'
  return 'rain'
}

// Clock label for a 0–23 hour, e.g. 19 → "7pm". Noon/midnight get names.
function fmtClock(hour) {
  if (hour === 0)  return 'midnight'
  if (hour === 12) return 'noon'
  return hour < 12 ? `${hour}am` : `${hour - 12}pm`
}

function fmtClockMinutes(iso) {
  const h = parseInt(iso.slice(11, 13), 10)
  const m = iso.slice(14, 16)
  if (m === '00') return fmtClock(h)
  return `${h % 12 === 0 ? 12 : h % 12}:${m}${h < 12 ? 'am' : 'pm'}`
}

function hashStr(s) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

// 16-point compass label for a bearing in degrees (0 = N, 90 = E).
const COMPASS = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW']
const compassDir = (deg) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16]

const OUTFIT_ICONS = {
  tank: TankTop, shorts: Shorts, shirt: Shirt, longsleeve: LongSleeve, hoodie: Hoodie,
  jacket: Jacket, coat: Coat, parka: Parka, beanie: Beanie, mitten: Mitten,
}

const tempWord = (f) =>
  f >= 88 ? 'Hot'
  : f >= 80 ? 'Warm'
  : f >= 68 ? 'Mild'
  : f >= 52 ? 'Cool'
  : f >= 38 ? 'Chilly'
  : f >= 20 ? 'Cold'
  : 'Frigid'

function timeDesc(slotIndex, currentMinute, hourlyTimes, start, timezone) {
  if (slotIndex === 0) return 'right now'
  const slotTimeStr = hourlyTimes?.[start + slotIndex]
  const slotHour = slotTimeStr ? parseInt(slotTimeStr.slice(11, 13), 10) : -1

  const mins = (60 - currentMinute) + (slotIndex - 1) * 60
  if (mins < 25) return 'in a few minutes'
  if (mins < 70) return 'within the hour'
  if (slotHour < 0) return `in about ${Math.round(mins / 60)} hours` // no slot time; best effort

  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: timezone })
  if (!slotTimeStr.startsWith(todayStr) && mins >= 360) return `tomorrow around ${fmtClock(slotHour)}`
  return `around ${fmtClock(slotHour)}`
}

export const WeatherOverview = memo(function WeatherOverview({ hourly, daily, current, minutely, radarClear = null, timezone, hasActiveAlert, unit, units, airQuality = null, showInsight = true, showConditions = true, showAirQuality = true, showClothing = true, skipTomorrow = false, colorCode = true }) {
  const now = new Date()
  const currentMinute = parseInt(
    now.toLocaleString('en-CA', { minute: '2-digit', timeZone: timezone }),
    10
  )
  const currentHourStr = now.toLocaleString('en-CA', {
    hour: '2-digit', hour12: false, timeZone: timezone,
  })

  const todayStr = now.toLocaleDateString('en-CA', { timeZone: timezone })
  const startIdx = hourly.time.findIndex(t => t.startsWith(`${todayStr}T${currentHourStr}`))
  const start = startIdx === -1 ? 0 : startIdx
  const LOOK_AHEAD = 24

  const codes = hourly.weather_code.slice(start, start + LOOK_AHEAD)

  const rawNowIsPrecip = codes.length > 0 && precipTier(codes[0]) > 0
  if (codes.length > 0) {
    const live = liveWeatherCode(current, minutely, radarClear)
    if (live != null && (radarClear === true || precipTier(live) > 0 || !rawNowIsPrecip)) codes[0] = live
  }

  for (let i = 1; i < codes.length; i++) {
    const slotTime = hourly.time[start + i]
    if (slotTime) codes[i] = nowcastHourlyCode(codes[i], minutely, slotTime, current)
  }

  const probAt = (slotIndex) => hourly.precipitation_probability?.[start + slotIndex]

  const article = (lower) =>
    lower.endsWith('s') ? '' : (/^[aeiou]/.test(lower) ? 'an ' : 'a ')

  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

  const vary = (key, options) => options[hashStr(`${todayStr}|${timezone}|${key}`) % options.length]

  const slotDateStr = (i) => hourly.time?.[start + i]?.slice(0, 10)

  const precipMeasuredNow = (() => {
    if ((current?.precipitation ?? 0) > 0.001) return true
    const times = minutely?.time, precip = minutely?.precipitation
    if (times?.length && precip?.length && current?.time) {
      let si = times.findIndex(t => t >= current.time)
      if (si < 0) si = 0
      if ((precip[si] ?? 0) > 0.001) return true
    }
    return false
  })()

  const precipNow = precipMeasuredNow && radarClear !== true

  let firstSevere = -1, firstIce = -1, firstHeavy = -1, firstModerate = -1, firstLight = -1, firstFog = -1
  for (let i = 0; i < codes.length; i++) {
    const cat = classify(codes[i])
    if (i === 0 && isPrecipCat(cat) && !precipNow) continue
    if (cat === 'severe'   && firstSevere   === -1) firstSevere   = i
    if (cat === 'ice'      && firstIce      === -1) firstIce      = i
    if (cat === 'heavy'    && firstHeavy    === -1) firstHeavy    = i
    if (cat === 'moderate' && firstModerate === -1) firstModerate = i
    if (cat === 'light'    && firstLight    === -1) firstLight    = i
    if (cat === 'fog'      && firstFog      === -1) firstFog      = i
  }

  const spanPhrase = (pred) => {
    let end = 0
    while (end + 1 < codes.length && pred(codes[end + 1])) end++
    if (end < 2) return null
    const t = hourly.time?.[start + end]
    if (!t) return null
    const h = parseInt(t.slice(11, 13), 10)
    if (!t.startsWith(todayStr)) return h >= 12 ? 'into tomorrow' : 'through the night'
    if (h < 12) return 'through the morning'
    if (h < 17) return 'through the afternoon'
    if (h < 21) return 'into the evening'
    return 'through the night'
  }

  const nowcastInsight = (() => {
    const times = minutely?.time, precip = minutely?.precipitation
    if (!times?.length || !precip?.length || !current?.time) return null
    let si = times.findIndex(t => t >= current.time)
    if (si < 0) return null

    const N = Math.min(5, times.length - si) // 0–60 min, five 15-min slots
    let onset = -1, peak = 0
    for (let i = 0; i < N; i++) {
      const p = precip[si + i] ?? 0
      if (p >= 0.02 && onset === -1) onset = i
      if (onset !== -1) peak = Math.max(peak, p)
    }
    if (onset === -1) return null

    const mins = onset * 15
    if (mins === 0) return null // already falling — handled by current conditions

    const hourOffset = Math.min(codes.length - 1, Math.floor((currentMinute + mins) / 60))
    const isSevereOnset = SEVERE_CODES.has(codes[hourOffset])
    const noun = isSevereOnset ? 'thunderstorm'
      : ICE_CODES.has(codes[hourOffset]) ? 'freezing rain'
      : SNOW_CODES.has(codes[hourOffset]) ? 'snow' : 'rain'
    const article = isSevereOnset ? 'a ' : ''
    const when = mins >= 60 ? 'within the hour' : `in about ${mins} minutes`
    const p = probAt(hourOffset)

    if (isSevereOnset) return {
      level: 'warning',
      text: p != null ? `${p}% chance of a thunderstorm ${when}.` : `Thunderstorm expected ${when}.`,
    }
    if (peak >= 0.08) return { level: 'warning', text: p != null ? `${p}% chance of heavy ${noun} starting ${when}.` : `Heavy ${noun} starting ${when}.` }
    if (peak >= 0.04) return { level: 'info',    text: p != null ? `${p}% chance of ${article}${noun} moving in ${when}.` : `${cap(noun)} moving in ${when}.` }
    return {
      level: 'notice',
      text: p != null ? `${p}% chance of light ${noun} ${when}.` : `Light ${noun} ${when}.`,
    }
  })()

  const precipNowInsight = (() => {
    if (!precipNow) return null
    const noun = ICE_CODES.has(codes[0]) ? 'freezing rain'
      : SNOW_CODES.has(codes[0]) ? 'snow' : 'rain'

    if (!precipMeasuredNow) {
      const cat = classify(codes[0])
      const heavy = cat === 'heavy' || cat === 'severe'
      const adj = heavy ? 'Heavy ' : cat === 'light' ? 'Light ' : ''
      return {
        level: heavy ? 'warning' : 'info',
        text: adj ? `${adj}${noun} right now.` : `${cap(noun)} right now.`,
      }
    }

    let endSlot = -1
    const times = minutely?.time, precip = minutely?.precipitation
    if (times?.length && precip?.length && current?.time) {
      const si = times.findIndex(t => t >= current.time)
      if (si >= 0) {
        const LIGHT = 0.02 // in/15min — same as elsewhere
        const HORIZON = Math.min(12, times.length - si) // look up to ~3h ahead
        for (let i = 0; i < HORIZON; i++) {
          if ((precip[si + i] ?? 0) >= LIGHT) continue
          let stays = true
          for (let j = i + 1; j < Math.min(i + 2, HORIZON); j++) {
            if ((precip[si + j] ?? 0) >= LIGHT) { stays = false; break }
          }
          if (stays) { endSlot = i; break }
        }
      }
    }

    if (endSlot === 0) return { level: 'info', text: `${cap(noun)} ending shortly.` }
    if (endSlot > 0) {
      const mins = endSlot * 15
      const when = mins <= 20 ? 'shortly'
        : mins < 75 ? 'within the hour'
        : `in about ${Math.round(mins / 60)} hours`
      return { level: 'info', text: `${cap(noun)} ending ${when}.` }
    }
    const span = spanPhrase(c => precipTier(c) > 0)
    return { level: 'info', text: span ? `${cap(noun)} continuing ${span}.` : `${cap(noun)} expected to continue.` }
  })()

  const dayArcInsight = (() => {
    const currentHour = parseInt(currentHourStr, 10)
    if (currentHour >= 18) return null

    const todayStr = now.toLocaleDateString('en-CA', { timeZone: timezone })

    const PERIODS = [
      { lo: 6,  hi: 11, label: 'this morning'  },
      { lo: 12, hi: 16, label: 'this afternoon' },
      { lo: 17, hi: 20, label: 'this evening'   },
    ]

    const periods = PERIODS.map(p => {
      const slots = []
      for (let i = 1; i < codes.length; i++) {
        const t = hourly.time?.[start + i]
        if (!t || !t.startsWith(todayStr)) break
        const h = parseInt(t.slice(11, 13), 10)
        if (h >= p.lo && h <= p.hi && h > currentHour) slots.push(codes[i])
      }
      if (!slots.length) return null
      return { ...p, cat: worstOf(slots), repCode: worstCodeOf(slots) }
    }).filter(Boolean)

    if (periods.length < 2) return null
    const first = periods[0]
    const last  = periods[periods.length - 1]
    const mid   = periods.length >= 3 ? periods[1] : null

    let text = null

    // Three-period patterns take priority (more specific)
    if (mid) {
      if (isGoodCat(first.cat) && isPrecipCat(mid.cat) && isGoodCat(last.cat)) {
        text = `Sunny ${first.label}, then ${precipPhrase(mid.cat, mid.repCode)} ${mid.label}, clearing ${last.label}.`
      } else if (isPrecipCat(first.cat) && isGoodCat(mid.cat) && isPrecipCat(last.cat)) {
        const noun = SNOW_CODES.has(first.repCode) ? 'snow' : 'rain'
        text = `${cap(noun)} ${first.label} with a break ${mid.label}, then more ${noun} ${last.label}.`
      } else if (isGoodCat(first.cat) && mid.cat === 'overcast' && isPrecipCat(last.cat)) {
        text = `Sunny ${first.label}, clouding over ${mid.label}, then ${precipPhrase(last.cat, last.repCode)} ${last.label}.`
      }
    }

    if (!text && first.cat !== last.cat) {
      if (isGoodCat(first.cat) && isPrecipCat(last.cat)) {
        const open = first.cat === 'sunny' ? 'Some sun' : 'Partly cloudy'
        text = last.cat === 'severe'
          ? `${open} ${first.label}, then turning stormy ${last.label}.`
          : `${open} ${first.label}, then ${precipPhrase(last.cat, last.repCode)} developing ${last.label}.`
      } else if (isPrecipCat(first.cat) && isGoodCat(last.cat)) {
        const noun = [95, 96, 99].includes(first.repCode) ? 'Storms'
          : SNOW_CODES.has(first.repCode) ? 'Snow' : 'Rain'
        const clearing = last.cat === 'sunny' ? 'clearing to sunshine' : 'improving to partly cloudy'
        text = `${noun} ${first.label}, then ${clearing} ${last.label}.`
      } else if (first.cat === 'overcast' && isGoodCat(last.cat)) {
        const ending = last.cat === 'sunny' ? 'sunshine breaking through' : 'some clearing'
        text = `Overcast ${first.label} with ${ending} ${last.label}.`
      } else if (isGoodCat(first.cat) && last.cat === 'overcast') {
        const open = first.cat === 'sunny' ? 'Sunny' : 'Partly cloudy'
        text = `${open} ${first.label}, then increasing clouds ${last.label}.`
      }
    }

    return text ? { level: 'neutral', text } : null
  })()

  const conditionsSummary = (() => {
    if (!codes.length) return null

    const win = []
    for (let i = 0; i < codes.length; i++) {
      const t = hourly.time?.[start + i]
      if (!t) break
      if (i > 0 && !t.startsWith(todayStr)) break
      win.push(i)
    }
    if (win.length < 4) {
      win.length = 0
      for (let i = 0; i < Math.min(8, codes.length); i++) win.push(i)
    }

    // Sky tally (precip and fog count as cloud) plus humidity/temp averages.
    let clear = 0, partly = 0, cloud = 0, fogHours = 0
    let rhSum = 0, rhN = 0, tSum = 0, tN = 0
    const rain = { hours: 0, showery: 0, steady: 0, maxTier: 0, first: -1 }
    const snow = { hours: 0, maxTier: 0, first: -1 }
    let iceHours = 0, thunderHours = 0, thunderHeavy = false
    let fogFirst = -1, iceFirst = -1, thunderFirst = -1

    for (const i of win) {
      const c = codes[i]
      const rh = hourly.relative_humidity_2m?.[start + i]
      const tp = hourly.temperature_2m?.[start + i]
      if (rh != null) { rhSum += rh; rhN++ }
      if (tp != null) { tSum += tp; tN++ }

      const tier = precipTier(c)
      if (tier === 0) {
        if (FOG_CODES.has(c)) { fogHours++; cloud++; if (fogFirst < 0) fogFirst = i }
        else if (c === 3) cloud++
        else if (c === 2) partly++
        else clear++
        continue
      }
      cloud++ // any precipitation implies cloudy skies
      if ([95, 96, 99].includes(c)) {
        thunderHours++
        if (c === 96 || c === 99) thunderHeavy = true
        if (thunderFirst < 0) thunderFirst = i
      }
      else if (SNOW_CODES.has(c)) {
        snow.hours++
        snow.maxTier = Math.max(snow.maxTier, tier)
        if (snow.first < 0) snow.first = i
      }
      else if (ICE_CODES.has(c)) { iceHours++; if (iceFirst < 0) iceFirst = i }
      else {
        rain.hours++
        rain.maxTier = Math.max(rain.maxTier, tier)
        if (rain.first < 0) rain.first = i
        if ([51, 53, 80, 81, 82].includes(c)) rain.showery++; else rain.steady++
      }
    }

    const avgRh = rhN ? rhSum / rhN : null
    const avgT  = tN ? tSum / tN : null
    const humid = avgRh != null && avgT != null && avgRh >= 70 && avgT >= 68

    // Quantifier for countable events (showers, thunderstorms).
    const many = (n) => n <= 1 ? 'a' : n === 2 ? 'a couple of' : n <= 4 ? 'a few' : 'several'

    const periodOf = (h) => h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'night'
    const whenLabel = (i) => {
      const t = hourly.time?.[start + i]
      if (!t) return null
      if (i === 0) return 'right now'
      const h = parseInt(t.slice(11, 13), 10)
      const p = periodOf(h)
      if (!t.startsWith(todayStr)) return h < 5 ? 'overnight' : `tomorrow ${p}`
      if (p === periodOf(parseInt(currentHourStr, 10))) return p === 'night' ? 'later tonight' : `later this ${p}`
      return p === 'night' ? 'tonight' : `this ${p}`
    }

    const clockLabel = (i) => {
      const t = hourly.time?.[start + i]
      if (!t) return null
      if (i === 0) return 'right now'
      const h = parseInt(t.slice(11, 13), 10)
      if (t.startsWith(todayStr)) return `beginning around ${fmtClock(h)}`
      return h < 5 ? `beginning around ${fmtClock(h)} tonight` : `beginning around ${fmtClock(h)} tomorrow`
    }

    const events = []

    if (fogHours >= 2 && rain.hours === 0 && snow.hours === 0 && thunderHours === 0)
      events.push({ rank: 0, at: fogFirst, clock: false, text: 'areas of fog' })

    if (rain.hours > 0) {
      const heavy = rain.maxTier >= 3
      if (rain.showery >= rain.steady) {
        events.push({
          rank: 1 + rain.maxTier,
          at: rain.first,
          clock: true,
          text: rain.hours === 1
            ? (heavy ? 'a heavy shower' : 'a shower')
            : `${many(rain.hours)} ${heavy ? 'heavy showers' : 'showers'}`,
        })
      } else {
        events.push({
          rank: 1 + rain.maxTier,
          at: rain.first,
          clock: true,
          text: heavy
            ? (rain.hours >= 3 ? 'periods of heavy rain' : 'heavy rain')
            : (rain.hours >= 3 ? 'periods of rain' : rain.maxTier <= 1 ? 'a little rain' : 'some rain'),
        })
      }
    }

    if (snow.hours > 0) {
      const heavy = snow.maxTier >= 3
      events.push({
        rank: 2 + snow.maxTier,
        at: snow.first,
        clock: true,
        text: snow.hours >= 3
          ? (heavy ? 'periods of heavy snow' : 'periods of snow')
          : heavy ? 'heavy snow' : snow.maxTier <= 1 ? 'a little snow' : 'some snow',
      })
    }

    if (iceHours > 0)
      events.push({ rank: 6, at: iceFirst, clock: true, text: iceHours >= 2 ? 'freezing rain' : 'a bit of freezing rain' })

    if (thunderHours > 0)
      events.push({
        rank: 8,
        at: thunderFirst,
        clock: true,
        text: thunderHeavy ? 'a heavy thunderstorm'
          : thunderHours === 1 ? 'a thunderstorm'
          : `${many(thunderHours)} thunderstorms`,
      })

    if (events.length === 0 && !humid) return null

    // Base sky descriptor from the dominant tally.
    const isDay = current?.is_day !== 0
    let base
    if (cloud >= partly && cloud >= clear) base = 'Cloudy'
    else if (partly >= clear) base = isDay ? 'Partly cloudy' : 'Partly cloudy'
    else base = (cloud === 0 && partly === 0)
      ? (isDay ? 'Sunny' : 'Clear')
      : (isDay ? 'Mostly sunny' : 'Mostly clear')

    const head = humid ? `${base} and humid` : base

    if (events.length === 0) return { level: 'neutral', text: `${head}.`, rich: false }

    events.sort((a, b) => a.rank - b.rank)

    const worst = events[events.length - 1]
    const timeFor = (e) => e.at >= 0 ? (e.clock ? clockLabel(e.at) : whenLabel(e.at)) : null

    let lead = null
    if (worst.clock && worst.at >= 0) {
      const earliest = events.reduce((a, b) => (b.clock && b.at >= 0 && b.at < a.at ? b : a), worst)
      if (earliest !== worst && worst.at - earliest.at >= 2) lead = earliest
    }

    const leadLabel = lead ? timeFor(lead) : null
    let worstLabel = timeFor(worst)
    if (leadLabel?.startsWith('beginning ') && worstLabel?.startsWith('beginning '))
      worstLabel = worstLabel.slice('beginning '.length)

    const list = events.map((e) => {
      const label = e === worst ? worstLabel : e === lead ? leadLabel : null
      return label ? `${e.text} ${label}` : e.text
    })
    const tail = list.length === 0 ? ''
      : list.length === 1 ? ` with ${list[0]}`
      : ` with ${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`

    return { level: 'neutral', text: `${head}${tail}.`, rich: events.length >= 2 }
  })()

  const narrativeInsight = (conditionsSummary && conditionsSummary.rich)
    ? conditionsSummary
    : (dayArcInsight ?? conditionsSummary)

  const insights = []

  const maxProbFor = (cat) => {
    let max = null
    for (let i = 1; i < codes.length; i++) {
      if (classify(codes[i]) !== cat) continue
      const p = probAt(i)
      if (p != null) max = max == null ? p : Math.max(max, p)
    }
    return max
  }

  const aboveThreshold = (slotIndex, min) => {
    if (slotIndex === 0) return true
    const raw = probAt(slotIndex)
    return raw == null || raw >= min
  }

  const severeP = firstSevere > 0 ? maxProbFor('severe') : null
  const showSevere = firstSevere !== -1 &&
    (hasActiveAlert || firstSevere === 0 || aboveThreshold(firstSevere, 30))

  const severeInsight = (() => {
    if (!showSevere) return null
    const when = timeDesc(firstSevere, currentMinute, hourly.time, start, timezone)
    const isThunder = [95, 96, 99].includes(codes[firstSevere])
    const stormSpan = firstSevere === 0 ? spanPhrase(c => SEVERE_CODES.has(c)) : null
    const stormNoun = isThunder ? 'Thunderstorms' : 'Violent showers'
    return {
      level: 'severe',
      immediate: firstSevere === 0 || slotDateStr(firstSevere) === todayStr,
      dedupeKey: `severe:${slotDateStr(firstSevere)}`,
      text: stormSpan
        ? `${stormNoun} continuing ${stormSpan}.`
        : (hasActiveAlert || firstSevere === 0)
        ? (isThunder
            ? (severeP != null ? `${severeP}% chance of a thunderstorm ${when}.` : `Thunderstorm ${when}.`)
            : (severeP != null ? `${severeP}% chance of violent rain showers ${when}.` : `Violent rain showers ${when}.`))
        : (isThunder
            ? (severeP != null ? `${severeP}% chance of a possible thunderstorm ${when}.` : `Possible thunderstorm ${when}.`)
            : (severeP != null ? `${severeP}% chance of possible violent rain showers ${when}.` : `Possible violent rain showers ${when}.`)),
    }
  })()

  if (severeInsight?.immediate) {
    insights.push(severeInsight)
  } else if (precipNowInsight) {
    insights.push(precipNowInsight)
  } else if (nowcastInsight) {
    insights.push(nowcastInsight)
  } else if (severeInsight) {
    insights.push(severeInsight)
  } else if (firstIce !== -1 && aboveThreshold(firstIce, 30)) {
    const when = timeDesc(firstIce, currentMinute, hourly.time, start, timezone)
    const p = maxProbFor('ice')
    insights.push({
      level: 'warning',
      dedupeKey: `ice:${slotDateStr(firstIce)}`,
      text: p != null
        ? `${p}% chance of freezing rain ${when}.`
        : `Freezing rain expected ${when}.`,
    })
  } else if (firstHeavy !== -1 && aboveThreshold(firstHeavy, 50)) {
    const when = timeDesc(firstHeavy, currentMinute, hourly.time, start, timezone)
    const isSnow = [75, 86].includes(codes[firstHeavy])
    const p = maxProbFor('heavy')
    insights.push({
      level: 'warning',
      dedupeKey: `heavy:${slotDateStr(firstHeavy)}`,
      text: isSnow
        ? (p != null ? `${p}% chance of heavy snow ${when}.` : `Heavy snow arriving ${when}.`)
        : (p != null ? `${p}% chance of heavy rain ${when}.` : `Heavy rain expected ${when}.`),
    })
  } else if (firstModerate !== -1 && aboveThreshold(firstModerate, 40)) {
    const when = timeDesc(firstModerate, currentMinute, hourly.time, start, timezone)
    const isSnow = codes[firstModerate] === 73
    const p = maxProbFor('moderate')
    insights.push({
      level: 'info',
      dedupeKey: `moderate:${slotDateStr(firstModerate)}`,
      text: isSnow
        ? (p != null ? `${p}% chance of moderate snow ${when}.` : `Moderate snow on the way ${when}.`)
        : (p != null ? `${p}% chance of rain ${when}.` : `Rain moving in ${when}.`),
    })
  } else if (firstLight !== -1) {
    const info = getWeatherInfo(codes[firstLight])
    const when = timeDesc(firstLight, currentMinute, hourly.time, start, timezone)
    const prob = firstLight > 0 ? maxProbFor('light') : null
    const label = info.label.toLowerCase()
    insights.push({
      level: 'notice',
      dedupeKey: `light:${slotDateStr(firstLight)}`,
      text: prob != null
        ? `${prob}% chance of ${article(label)}${label} ${when}.`
        : `${info.label} ${when}.`,
    })
  }

  if (severeInsight && !insights.includes(severeInsight)) {
    insights.push(severeInsight)
  }

  if (firstFog !== -1 && insights.length < 2) {
    const when = timeDesc(firstFog, currentMinute, hourly.time, start, timezone)
    insights.push({
      level: 'notice',
      dedupeKey: `fog:${slotDateStr(firstFog)}`,
      icon: CloudFog,
      text: firstFog === 0
        ? vary('fog-now', [
            'Foggy right now, with low visibility.',
            'Fog is cutting visibility right now.',
            'Foggy out right now; take it slow on the roads.',
          ])
        : vary('fog', [
            `Foggy conditions expected ${when}.`,
            `Fog developing ${when}.`,
            `Patchy fog likely ${when}.`,
          ]),
    })
  }

  if (showAirQuality && airQuality?.us_aqi != null) {
    const aqi = airQuality.us_aqi
    if (aqi > 300) {
      insights.push({
        level: 'severe',
        immediate: true,
        dedupeKey: 'aqi',
        text: 'Air quality is hazardous. Avoid all outdoor activity and keep windows closed.',
      })
    } else if (aqi > 200) {
      insights.push({
        level: 'warning',
        dedupeKey: 'aqi',
        text: 'Air quality is very unhealthy. Limit time outdoors and wear a mask if you go out.',
      })
    }
  }

  if (narrativeInsight) {
    if (insights.length === 0) {
      insights.push(narrativeInsight)
    } else if (insights.length === 1 && insights[0].level !== 'severe') {
      insights.unshift(narrativeInsight)
    }
  }

  let tempPatternActive = false
  let heatWaveActive = false
  if (daily?.temperature_2m_max?.length > 2 && daily.temperature_2m_min) {
    const highs = daily.temperature_2m_max
    const lows  = daily.temperature_2m_min
    const times = daily.time ?? []
    const nDays = highs.length
    const patternHour = parseInt(currentHourStr, 10)
    const toDisplay = (f) => Math.round(unit === 'C' ? (f - 32) * 5 / 9 : f)
    const degU = `°${unit}`
    const dayName = (i) => new Date(`${times[i]}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' })
    // Name the last day of a run, or "the week" when it reaches the forecast end.
    const throughPhrase = (endIdx) =>
      endIdx >= nDays - 1 ? 'through the week' : `through ${dayName(endIdx)}`
    const dayAvg = (i) => {
      const h = highs[i], l = lows[i]
      return h == null ? null : (l == null ? h : (h + l) / 2)
    }

    // Longest run of days satisfying pred that begins today or tomorrow.
    const leadingRun = (pred) => {
      for (const s of [0, 1]) {
        if (s >= nDays || !pred(s)) continue
        let end = s
        while (end + 1 < nDays && pred(end + 1)) end++
        return { start: s, end, len: end - s + 1 }
      }
      return null
    }

    const smoke = (() => {
      if (!showAirQuality || !airQuality) return null
      // On the US AQI, the same scale the air quality tile and outlook chart show.
      const REDUCED_AQI = 80   // upper Moderate
      const POOR_AQI    = 101  // Unhealthy for Sensitive Groups
      const HEAVY_AQI   = 151  // Unhealthy; worth a warning
      const nowAqi = airQuality.us_aqi ?? 0
      let peakAqi = nowAqi
      const smokyDates = []
      const aq = airQuality.hourly
      if (aq?.time && aq?.us_aqi) {
        // Only hours from now on: earlier hours today have already passed.
        const nowKey = `${todayStr}T${String(patternHour % 24).padStart(2, '0')}`
        const perDay = new Map()
        for (let j = 0; j < aq.time.length; j++) {
          const v = aq.us_aqi[j]
          if (v == null || aq.time[j].slice(0, 13) < nowKey) continue
          const d = aq.time[j].slice(0, 10)
          if (v > (perDay.get(d) ?? 0)) perDay.set(d, v)
          if (v > peakAqi) peakAqi = v
        }
        for (const [d, v] of perDay) if (v >= REDUCED_AQI) smokyDates.push(d)
      }
      const smokyNow = nowAqi >= REDUCED_AQI
      if (!smokyNow && smokyDates.length === 0) return null
      const tomorrowStr = new Date(new Date(`${todayStr}T12:00:00`).getTime() + 864e5)
        .toLocaleDateString('en-CA')
      const dayWord = (d) => d === todayStr ? 'today' : d === tomorrowStr ? 'tomorrow'
        : new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' })
      const when = smokyDates.length >= 3 ? 'at times through the week'
        : smokyDates.length === 2 ? `${dayWord(smokyDates[0])} and ${dayWord(smokyDates[1])}`
        : smokyDates.length === 1 ? dayWord(smokyDates[0])
        : 'right now'
      const quality = peakAqi >= POOR_AQI ? 'poor air quality' : 'reduced air quality'
      return {
        heavy: peakAqi >= HEAVY_AQI,
        quality,
        when,
        // Standalone sentence; the heat-wave line composes its own phrasing.
        standalone: `${cap(quality)} ${when}.`,
      }
    })()

    const hasAqiHazard = insights.some(it => it.dedupeKey === 'aqi')

    const HOT = 90, SEVERE_HEAT = 100, FREEZE_HI = 32
    const heat = leadingRun(i => highs[i] != null && highs[i] >= HOT)
    const cold = leadingRun(i => highs[i] != null && highs[i] <= FREEZE_HI)
    const heatPeak = heat ? Math.max(...highs.slice(heat.start, heat.end + 1)) : null
    const isHeatWave = heat && (heat.len >= 3 || (heat.len >= 2 && heatPeak >= SEVERE_HEAT))

    const trend = (() => {
      const base = patternHour >= 20 && nDays > 4 ? 1 : 0
      const span = Math.min(3, nDays - 1 - base)
      if (span < 2) return null
      const a0 = dayAvg(base), a1 = dayAvg(base + span)
      if (a0 == null || a1 == null) return null
      const diff = a1 - a0
      if (Math.abs(diff) < 8) return null
      for (let i = base + 1; i <= base + span; i++) {
        const step = dayAvg(i) - dayAvg(i - 1)
        if (diff > 0 && step < -2) return null
        if (diff < 0 && step >  2) return null
      }
      return { dir: diff > 0 ? 'warming' : 'cooling', span }
    })()

    if (isHeatWave) {
      const hi = toDisplay(heatPeak)
      const level = heatPeak >= SEVERE_HEAT || smoke?.heavy ? 'warning' : 'notice'
      const text = smoke && !hasAqiHazard
        ? `Heat wave and ${smoke.quality} ${smoke.when}.`
        : heat.start === 0
          ? `Heat wave ${throughPhrase(heat.end)}; highs near ${hi}${degU}.`
          : `Heat wave building; highs near ${hi}${degU} ${throughPhrase(heat.end)}.`
      insights.push({ level, dedupeKey: 'heat', text })
      tempPatternActive = true
      heatWaveActive = true
    } else if (cold && cold.len >= 3) {
      insights.push({
        level: 'notice',
        dedupeKey: 'temp-pattern',
        text: cold.start === 0
          ? `Cold spell; highs stay below freezing ${throughPhrase(cold.end)}.`
          : `Cold snap on the way; highs below freezing ${throughPhrase(cold.end)}.`,
      })
      tempPatternActive = true
    } else if (trend) {
      const overN = trend.span >= 3 ? `over the next ${trend.span} days` : 'over the next couple of days'
      insights.push({
        level: 'neutral',
        dedupeKey: 'temp-pattern',
        text: trend.dir === 'cooling'
          ? vary('trend-cool', [`Cooling expected ${overN}.`, `A cooling trend ${overN}.`, `Temperatures ease down ${overN}.`])
          : vary('trend-warm', [`Warming up ${overN}.`, `A warming trend ${overN}.`, `Temperatures climb ${overN}.`]),
      })
      tempPatternActive = true
    }

    // Smoke on its own when no heat line folded it in and no hazard line owns it.
    if (smoke && !heatWaveActive && !hasAqiHazard) {
      insights.push({
        level: smoke.heavy ? 'warning' : 'notice',
        dedupeKey: 'aqi',
        text: smoke.standalone,
      })
    }
  }

  const hrNow = parseInt(currentHourStr, 10)
  const isDayNow = current?.is_day !== 0
  // Temperatures arrive in °F; shown in the user's unit.
  const fmtTemp = (f) => `${Math.round(unit === 'C' ? (f - 32) * 5 / 9 : f)}°${unit}`
  const weekday = (i) => new Date(`${daily.time[i]}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' })
  const slotsAhead = (n) => Array.from({ length: Math.min(n, codes.length) }, (_, i) => i)
  const clockAt = (i) => fmtClock(parseInt(hourly.time[start + i].slice(11, 13), 10))

  // Look-ahead slots still inside today, the current hour included.
  const todaySlots = []
  for (let i = 0; i < codes.length && hourly.time?.[start + i]?.startsWith(todayStr); i++) todaySlots.push(i)

  // The dark hours ahead, now included, off the hourly is_day flag.
  const darkSlots = []
  for (let i = 0; i < codes.length && hourly.is_day?.[start + i] === 0; i++) darkSlots.push(i)

  const skyOf = (slots) => {
    let sun = 0, over = 0
    for (const i of slots) {
      const c = codes[i]
      if (c == null) continue
      if (c <= 1) sun++
      else if (c >= 3) over++
    }
    const n = slots.length
    if (!n) return null
    if (sun / n >= 0.6) return 'clear'
    if (over / n >= 0.6) return 'overcast'
    return 'mixed'
  }

  // Peak sustained wind and peak gust over the next 12 hours (hourly is mph).
  let windPeak = 0, windPeakIdx = 0, gustPeak = 0, gustPeakIdx = 0
  for (let i = 0; i < Math.min(12, codes.length); i++) {
    const s = hourly.wind_speed_10m?.[start + i] ?? 0
    if (s > windPeak) { windPeak = s; windPeakIdx = i }
    const g = hourly.wind_gusts_10m?.[start + i] ?? 0
    if (g > gustPeak) { gustPeak = g; gustPeakIdx = i }
  }

  const tonight = (() => {
    let low = null, clear = 0, n = 0, windMax = 0
    for (let i = 1; i < codes.length; i++) {
      const t = hourly.time?.[start + i]
      if (!t) break
      const h = parseInt(t.slice(11, 13), 10)
      if (!t.startsWith(todayStr) && h > 8) break // past tomorrow morning
      if (t.startsWith(todayStr) && h < 19) continue
      const temp = hourly.temperature_2m?.[start + i]
      if (temp != null) low = low == null ? temp : Math.min(low, temp)
      if (codes[i] <= 1) clear++
      windMax = Math.max(windMax, hourly.wind_speed_10m?.[start + i] ?? 0)
      n++
    }
    return n ? { low, clearShare: clear / n, windMax } : null
  })()

  // Where today's UV peaks, if that is still ahead.
  let uvPeakIdx = -1, uvPeakVal = 0
  for (const i of todaySlots) {
    const v = hourly.uv_index?.[start + i]
    if (v != null && v > uvPeakVal) { uvPeakVal = v; uvPeakIdx = i }
  }

  // Extreme heat today (thresholds in °F).
  const heatLine = () => {
    const hi = daily?.temperature_2m_max?.[0]
    if (heatWaveActive || hrNow >= 18 || hi == null || hi < 95) return null
    const t = fmtTemp(hi)
    return hi >= 100
      ? { level: 'warning', dedupeKey: 'heat-day', icon: Thermometer, text: vary('heat-danger', [
          `Dangerous heat today, with a high near ${t}.`,
          `Dangerous heat today, reaching ${t}. Limit time outdoors.`,
          `Extreme heat today near ${t}; stay hydrated and seek shade.`,
        ]) }
      : { level: 'notice', dedupeKey: 'heat-day', icon: Thermometer, text: vary('heat-hot', [
          `Very hot today, with a high near ${t}.`,
          `A scorcher today, climbing to ${t}.`,
          `Very hot today at ${t}; drink plenty of water.`,
        ]) }
  }

  const freezeLine = () => {
    if (hrNow < 15 || (current?.temperature_2m ?? 0) <= 32 || tonight?.low == null) return null
    const low = fmtTemp(tonight.low)
    if (tonight.low <= 32) return { level: 'notice', dedupeKey: 'freeze', icon: Snowflake, text: vary('freeze', [
      `Dropping below freezing tonight, down to ${low}.`,
      `A freeze is likely tonight, with a low near ${low}.`,
      `Temperatures fall below freezing tonight, near ${low}.`,
    ]) }
    if (tonight.low <= 36 && tonight.clearShare >= 0.6 && tonight.windMax < 8) return { level: 'notice', dedupeKey: 'freeze', icon: Snowflake, text: vary('frost', [
      `Patchy frost possible tonight as it dips to ${low}.`,
      'Clear and cold tonight, with frost possible by morning.',
      `A chilly ${low} tonight; watch for frost on windshields.`,
    ]) }
    return null
  }

  const feelsLine = () => {
    const t = current?.temperature_2m, f = current?.apparent_temperature
    if (t == null || f == null) return null
    if (t <= 50 && t - f >= 7) return { level: 'notice', dedupeKey: 'feels', icon: Thermometer, text: vary('wind-chill', [
      `Wind chill makes it feel like ${fmtTemp(f)}.`,
      `Feels more like ${fmtTemp(f)} in the wind.`,
      `It's ${fmtTemp(t)}, but the wind makes it feel like ${fmtTemp(f)}.`,
    ]) }
    if (f >= 85 && f - t >= 5) return { level: 'notice', dedupeKey: 'feels', icon: Thermometer, text: vary('heat-index', [
      `Humidity makes it feel like ${fmtTemp(f)}.`,
      `Feels like ${fmtTemp(f)} with the humidity.`,
      `It's ${fmtTemp(t)}, but it feels closer to ${fmtTemp(f)}.`,
    ]) }
    return null
  }

  const windLine = () => {
    if (windPeak >= 24) {
      const when = timeDesc(windPeakIdx, currentMinute, hourly.time, start, timezone)
      const speed = formatWind(Math.round(windPeak / 5) * 5, units)
      return windPeak >= 35
        ? { level: 'warning', dedupeKey: 'wind', icon: WindTurbine, text: vary('wind-strong', [
            `Very windy ${when}, with winds up to ${speed}.`,
            `Strong winds ${when}, up to ${speed}.`,
          ]) }
        : { level: 'notice', dedupeKey: 'wind', icon: WindTurbine, text: vary('wind', [
            `Windy ${when}, with winds reaching ${speed}.`,
            `Breezy to windy ${when}, up to ${speed}.`,
          ]) }
    }
    if (gustPeak >= 35) {
      const when = timeDesc(gustPeakIdx, currentMinute, hourly.time, start, timezone)
      const gust = formatWind(Math.round(gustPeak / 5) * 5, units)
      return { level: 'notice', dedupeKey: 'wind', icon: WindTurbine, text: vary('gusts', [
        `Gusty ${when}, with gusts up to ${gust}.`,
        `Wind gusts near ${gust} ${when}.`,
      ]) }
    }
    return null
  }

  // Sun safety while it's still actionable (morning and midday).
  const uvLine = () => {
    const uv = daily?.uv_index_max?.[0]
    if (hrNow >= 15 || uv == null || uv < 8) return null
    const peak = uvPeakIdx > 0 ? `, strongest around ${clockAt(uvPeakIdx)}` : ''
    return uv >= 11
      ? { level: 'notice', dedupeKey: 'uv', icon: Sun, text: vary('uv-extreme', [
          `Extreme UV levels today${peak}.`,
          'Extreme UV today; limit time in the midday sun.',
          `Extreme UV today${peak}. Cover up and wear sunscreen.`,
        ]) }
      : { level: 'notice', dedupeKey: 'uv', icon: Sun, text: vary('uv-high', [
          `Very high UV today${peak}.`,
          'Very high UV today; wear sunscreen and a hat.',
          `Strong sun today${peak}. Sunscreen recommended.`,
        ]) }
  }

  const swingLine = () => {
    const t = current?.temperature_2m, hi = daily?.temperature_2m_max?.[0]
    if (t == null) return null
    if (hrNow >= 5 && hrNow < 11 && hi != null && hi - t >= 18) return { level: 'neutral', dedupeKey: 'swing', icon: Thermometer, text: vary('warm-up', [
      `A ${tempWord(t).toLowerCase()} ${fmtTemp(t)} now, warming to ${fmtTemp(hi)} this afternoon.`,
      `${tempWord(t)} start, but warming to ${fmtTemp(hi)} later. Dress in layers.`,
      `A big warm-up today, from ${fmtTemp(t)} now to ${fmtTemp(hi)} this afternoon.`,
    ]) }
    if (hrNow >= 16 && hrNow < 21 && tonight?.low != null && t - tonight.low >= 22) return { level: 'neutral', dedupeKey: 'swing', icon: Thermometer, text: vary('cool-down', [
      `Cooling off quickly tonight, down to ${fmtTemp(tonight.low)}.`,
      `Temperatures drop to ${fmtTemp(tonight.low)} tonight, so bring a layer.`,
    ]) }
    return null
  }

  const humidLine = () => {
    const dew = current?.dew_point_2m, t = current?.temperature_2m
    if (dew == null || t == null || t < 70 || dew < 65) return null
    const when = isDayNow ? 'today' : 'tonight'
    return dew >= 70
      ? { level: 'notice', dedupeKey: 'humid', icon: Droplets, text: vary('humid-high', [
          `Oppressively humid ${when}.`,
          `Very muggy ${when}, with tropical humidity.`,
          `Thick, steamy air ${when}.`,
        ]) }
      : { level: 'neutral', dedupeKey: 'humid', icon: Droplets, text: vary('humid', [
          `Sticky and humid ${when}.`,
          `A muggy one ${when}.`,
          `Humid air hangs around ${when}.`,
        ]) }
  }

  // Comfortable, dry, light wind and some sun: the day worth pointing out.
  const pleasantLine = () => {
    const hi = daily?.temperature_2m_max?.[0], dew = current?.dew_point_2m
    if (!isDayNow || hrNow >= 17 || hi == null || hi < 65 || hi > 82) return null
    if ((dew != null && dew >= 60) || windPeak >= 15) return null
    const sky = skyOf(todaySlots)
    if (sky !== 'clear' && sky !== 'mixed') return null
    const t = fmtTemp(hi)
    return { level: 'good', dedupeKey: 'calm', icon: sky === 'clear' ? Sun : CloudSun, text: vary(`pleasant-${sky}`, sky === 'clear'
      ? [
          `A beautiful day, sunny and ${t}.`,
          `Sunny and comfortable, topping out near ${t}. A great day to get outside.`,
          `Near-perfect weather today: sunny, dry and ${t}.`,
        ]
      : [
          `A pleasant day, with some sun and a high of ${t}.`,
          `Comfortable and dry with a mix of sun and clouds, near ${t}.`,
          `Mild and easy today, around ${t} with some sun.`,
        ]) }
  }

  // The few hours before sunset, when the sky out west is clear or broken.
  const sunsetLine = () => {
    const ss = daily?.sunset?.[0]
    if (!ss || !isDayNow) return null
    const ssMin = parseInt(ss.slice(11, 13), 10) * 60 + parseInt(ss.slice(14, 16), 10)
    const nowMin = hrNow * 60 + currentMinute
    if (nowMin < ssMin - 180 || nowMin >= ssMin) return null
    const ssHour = Math.floor(ssMin / 60)
    const around = todaySlots.filter(i => {
      const h = parseInt(hourly.time[start + i].slice(11, 13), 10)
      return h >= ssHour - 1 && h <= ssHour
    })
    const sky = skyOf(around)
    if (sky !== 'clear' && sky !== 'mixed') return null
    const at = fmtClockMinutes(ss)
    return { level: 'good', dedupeKey: 'calm', icon: Sunset, text: vary(`sunset-${sky}`, sky === 'clear'
      ? [
          `Clear skies for sunset at ${at}.`,
          `Sunset at ${at}, with clear skies to enjoy it.`,
          `A clear evening ahead; the sun sets at ${at}.`,
        ]
      : [
          `A few clouds could make for a colorful sunset at ${at}.`,
          `Sunset at ${at}, with some clouds to catch the color.`,
        ]) }
  }

  // A clear night, with what the moon is doing to the stars.
  const nightSkyLine = () => {
    if (isDayNow || darkSlots.length < 2 || skyOf(darkSlots.slice(0, 8)) !== 'clear') return null
    const moon = getMoonInfo()
    const when = hrNow < 5 ? 'overnight' : 'tonight'
    const options = moon.illumination >= 0.9
      ? [
          `Clear skies ${when} under a ${moon.name === 'Full Moon' ? 'full' : 'bright'} moon.`,
          `A clear night, lit by a ${moon.name === 'Full Moon' ? 'full' : 'nearly full'} moon.`,
        ]
      : moon.illumination <= 0.15
        ? [
            `Clear and dark ${when}, ideal for stargazing.`,
            `Clear skies and little moonlight ${when}; a good night for stars.`,
          ]
        : [
            `Clear skies ${when}.`,
            `A clear, quiet night ahead.`,
            `Clear ${when}, with a ${moon.name.toLowerCase().replace(/ moon$/, '')} moon.`,
          ]
    return { level: 'good', dedupeKey: 'calm', icon: Moon, text: vary(`night-${options.length}-${moon.illumination >= 0.9 ? 'bright' : 'dim'}`, options) }
  }

  const dryStretchLine = () => {
    const probs = daily?.precipitation_probability_max, dcodes = daily?.weather_code
    const n = daily?.time?.length ?? 0
    if (!probs || !dcodes || n < 5) return null
    const wetAt = (i) => probs[i] != null ? probs[i] >= 35 : precipTier(dcodes[i]) > 0
    let first = -1
    for (let i = 1; i < n; i++) if (wetAt(i)) { first = i; break }
    const icon = lucideForCode(codes[0], !isDayNow)
    if (first === -1) return { level: 'good', dedupeKey: 'calm', icon, text: vary('dry-all', [
      `No rain in the forecast for the next ${n - 1} days.`,
      `Dry weather holds through ${n - 1 >= 7 ? 'next ' : ''}${weekday(n - 1)}.`,
      'A long dry stretch, with no rain in sight.',
    ]) }
    if (first < 4) return null
    // A week out shares today's weekday name, so it gets a "next".
    const dayRef = (i) => (i >= 7 ? `next ${weekday(i)}` : weekday(i))
    const kind = SNOW_CODES.has(dcodes[first]) ? 'snow' : 'rain'
    return { level: 'good', dedupeKey: 'calm', icon, text: vary('dry-until', [
      `Dry weather holds through ${dayRef(first - 1)}.`,
      `Staying dry until ${dayRef(first)}, when ${kind} returns.`,
      `No ${kind} expected until ${dayRef(first)}.`,
    ]) }
  }

  const skyLine = () => {
    if (!isDayNow) {
      const sky = skyOf(darkSlots.length >= 2 ? darkSlots.slice(0, 8) : slotsAhead(8)) ?? 'mixed'
      const when = hrNow < 5 ? 'overnight' : 'tonight'
      return {
        level: sky === 'overcast' ? 'neutral' : 'good',
        dedupeKey: 'calm',
        icon: sky === 'clear' ? Moon : sky === 'overcast' ? Cloud : CloudMoon,
        text: vary(`sky-night-${sky}`, sky === 'clear'
          ? [`Clear skies ${when}.`, 'A clear, quiet night ahead.', `Clear and dry ${when}.`]
          : sky === 'overcast'
            ? [`Cloudy and dry ${when}.`, `Overcast ${when}, but staying dry.`, `Gray skies ${when}, with nothing falling.`]
            : [`Partly cloudy ${when}, staying dry.`, `Some clouds ${when}, but dry.`, `A few clouds drifting by ${when}.`]),
      }
    }
    const sky = skyOf(hrNow < 17 && todaySlots.length >= 3 ? todaySlots : slotsAhead(6)) ?? 'mixed'
    const when = hrNow < 11 ? 'today' : hrNow < 17 ? 'this afternoon' : 'this evening'
    return {
      level: sky === 'overcast' ? 'neutral' : 'good',
      dedupeKey: 'calm',
      icon: sky === 'clear' ? Sun : sky === 'overcast' ? Cloud : CloudSun,
      text: vary(`sky-day-${sky}-${when}`, sky === 'clear'
        ? [
            `Sunny and dry ${when}.`,
            `Plenty of sunshine ${when}.`,
            `Bright and sunny ${when}, with no rain in sight.`,
            ...(when === 'today' ? ['Clear skies all day, a great day to be outside.'] : []),
          ]
        : sky === 'overcast'
          ? [`Overcast but dry ${when}.`, `Gray skies ${when}, staying dry.`, `Cloudy ${when}, with no rain expected.`]
          : [`A mix of sun and clouds ${when}.`, `Partly cloudy and dry ${when}.`, `Sun and clouds ${when}, staying dry.`]),
    }
  }

  if (insights.length === 0) {
    const dry = dryStretchLine()
    insights.push(
      heatLine() ?? freezeLine() ?? feelsLine() ?? windLine() ?? uvLine()
        ?? swingLine() ?? humidLine() ?? pleasantLine() ?? sunsetLine() ?? nightSkyLine()
        ?? (dry && hashStr(`${todayStr}|dry`) % 2 === 0 ? dry : skyLine())
    )
  }

  if (daily?.temperature_2m_max?.[0] != null) {
    const currentHour = parseInt(currentHourStr, 10)
    const eveningMode = currentHour >= 20
    const baseIdx = eveningMode && daily.temperature_2m_max.length > 1 ? 1 : 0
    const dayLabel = baseIdx === 1 ? 'Tomorrow' : 'Today'

    const avgAt = (i) => (daily.temperature_2m_max[i] + daily.temperature_2m_min[i]) / 2
    const baseAvg = avgAt(baseIdx)

    const compareCount = Math.min(4, (daily.temperature_2m_max.length ?? 0) - 1 - baseIdx)
    let diffWeek = null
    if (compareCount >= 2) {
      let sum = 0
      for (let i = baseIdx + 1; i <= baseIdx + compareCount; i++) {
        sum += avgAt(i)
      }
      diffWeek = baseAvg - sum / compareCount
    }

    let comparison = ''
    if (diffWeek !== null && diffWeek > 8)
      comparison = 'notably warmer than the rest of the week'
    else if (diffWeek !== null && diffWeek > 3)
      comparison = 'warmer than the rest of the week'
    else if (diffWeek !== null && diffWeek < -8)
      comparison = 'notably cooler than the rest of the week'
    else if (diffWeek !== null && diffWeek < -3)
      comparison = 'cooler than the rest of the week'

    const tempText = comparison
      ? vary('week-compare', [`${dayLabel} will be ${comparison}.`, `${dayLabel} looks ${comparison}.`])
      : null

    // Suppressed when a multi-day pattern line above already states the direction.
    if (tempText && !tempPatternActive) {
      const mergedLen = (insights[0]?.text.length ?? 0) + tempText.length
      if (insights.length === 1 && insights[0].level !== 'severe' && insights[0].dedupeKey !== 'aqi' && mergedLen <= 100) {
        const base = insights[0].text.replace(/\.$/, '')
        insights[0] = { ...insights[0], text: `${base}. ${tempText}` }
      } else {
        insights.push({ level: 'neutral', text: tempText })
      }
    }

    // skipTomorrow: the Briefing card is showing tomorrow, so these would say it twice.
    if (!skipTomorrow && !tempPatternActive && daily.temperature_2m_max?.[1] != null) {
      const dF = daily.temperature_2m_max[1] - daily.temperature_2m_max[0]
      const deg = Math.round(unit === 'C' ? dF * 5 / 9 : dF)
      if (Math.abs(deg) >= (unit === 'C' ? 4 : 7)) {
        const n = Math.abs(deg), dir = deg > 0 ? 'warmer' : 'cooler'
        insights.push({
          level: 'neutral',
          text: vary(`tomorrow-${dir}`, [
            `${n} degrees ${dir} tomorrow than today.`,
            `Tomorrow runs about ${n} degrees ${dir} than today.`,
          ]),
        })
      }
    }

    if (!skipTomorrow && baseIdx === 1 && daily?.weather_code?.[1] != null) {
      const tomorrowArc = (() => {
        const dateStr = daily.time?.[1]
        if (!dateStr || !hourly?.time || !hourly.weather_code) return null

        const periods = [
          { lo: 5,  hi: 11, label: 'tomorrow morning'   },
          { lo: 12, hi: 17, label: 'tomorrow afternoon' },
          { lo: 18, hi: 23, label: 'tomorrow evening'   },
        ].map(p => {
          const list = []
          for (let j = 0; j < hourly.time.length; j++) {
            const t = hourly.time[j]
            if (!t.startsWith(dateStr)) continue
            const h = parseInt(t.slice(11, 13), 10)
            if (h >= p.lo && h <= p.hi) list.push(hourly.weather_code[j])
          }
          if (!list.length) return null
          return { ...p, cat: worstOf(list), repCode: worstCodeOf(list) }
        }).filter(Boolean)

        const events = periods.filter(p => RANK[p.cat] <= RANK.fog)
        if (!events.length || events.some(e => e.cat === 'severe')) return null

        const phrase = (e) => e.cat === 'fog' ? 'foggy conditions'
          : e.cat === 'light' && !SNOW_CODES.has(e.repCode) ? 'a shower'
          : precipPhrase(e.cat, e.repCode)
        const worst = events.reduce((a, e) => RANK[e.cat] < RANK[a.cat] ? e : a)
        const level = worst.cat === 'ice' || worst.cat === 'heavy' ? 'warning'
          : worst.cat === 'moderate' ? 'info' : 'notice'

        // First occurrence of each distinct condition, in day order.
        const distinct = []
        for (const e of events) if (!distinct.some(d => d.cat === e.cat)) distinct.push(e)

        let text
        if (distinct.length >= 2) {
          text = `${cap(phrase(distinct[0]))} ${distinct[0].label} with ${phrase(distinct[1])} later in the day.`
        } else if (events.length === periods.length && periods.length > 1) {
          text = `${cap(phrase(events[0]))} for much of tomorrow.`
        } else if (events.length === 2) {
          const part = events[1].label.replace('tomorrow ', '')
          const adjacent = periods.indexOf(events[1]) - periods.indexOf(events[0]) === 1
          text = adjacent
            ? `${cap(phrase(events[0]))} ${events[0].label}, continuing into the ${part}.`
            : `${cap(phrase(events[0]))} ${events[0].label}, returning in the ${part}.`
        } else {
          text = `${cap(phrase(events[0]))} ${events[0].label}.`
        }
        return { level, dedupeKey: `${worst.cat}:${dateStr}`, text }
      })()

      const tCode = daily.weather_code[1]
      const tCat = classify(tCode)
      const tProb = daily.precipitation_probability_max?.[1]
      const isSnow = SNOW_CODES.has(tCode)
      const isThunder = [95, 96, 99].includes(tCode)
      // Same tier + same date (tomorrow) as an hourly headline collapses to one.
      const tKey = (tier) => `${tier}:${daily.time?.[1]}`

      if (tomorrowArc) {
        insights.push(tomorrowArc)
      } else if (tCat === 'severe') {
        insights.push({
          level: 'severe',
          dedupeKey: tKey('severe'),
          text: hasActiveAlert
            ? (isThunder
                ? (tProb != null ? `${tProb}% chance of thunderstorms tomorrow.` : `Thunderstorms forecast tomorrow.`)
                : (tProb != null ? `${tProb}% chance of severe weather tomorrow.` : `Severe weather tomorrow.`))
            : (isThunder
                ? (tProb != null ? `${tProb}% chance of possible thunderstorms tomorrow.` : `Possible thunderstorms tomorrow.`)
                : (tProb != null ? `${tProb}% chance of possible severe weather tomorrow.` : `Possible severe weather tomorrow.`)),
        })
      } else if (tCat === 'ice') {
        insights.push({
          level: 'warning',
          dedupeKey: tKey('ice'),
          text: tProb != null
            ? `${tProb}% chance of freezing rain tomorrow.`
            : `Freezing rain tomorrow.`,
        })
      } else if (tCat === 'heavy') {
        insights.push({
          level: 'warning',
          dedupeKey: tKey('heavy'),
          text: isSnow
            ? (tProb != null ? `${tProb}% chance of heavy snow tomorrow.` : `Heavy snow tomorrow.`)
            : (tProb != null ? `${tProb}% chance of heavy rain tomorrow.` : `Heavy rain tomorrow.`),
        })
      } else if (tCat === 'moderate') {
        insights.push({
          level: 'info',
          dedupeKey: tKey('moderate'),
          text: isSnow
            ? (tProb != null ? `${tProb}% chance of moderate snow tomorrow.` : `Moderate snow tomorrow.`)
            : (tProb != null ? `${tProb}% chance of rain tomorrow.` : `Rain expected tomorrow.`),
        })
      } else if (tCat === 'light') {
        insights.push({
          level: 'notice',
          dedupeKey: tKey('light'),
          text: isSnow
            ? (tProb != null ? `${tProb}% chance of light snow tomorrow.` : `Light snow possible tomorrow.`)
            : (tProb != null ? `${tProb}% chance of light rain tomorrow.` : `Light rain possible tomorrow.`),
        })
      } else if (tCat === 'fog') {
        insights.push({
          level: 'notice',
          dedupeKey: tKey('fog'),
          text: `Foggy conditions expected tomorrow.`,
        })
      }
    }
  }

  for (const line of [windLine(), freezeLine(), uvLine(), heatLine()]) {
    if (line && insights.length < 4) insights.push(line)
  }

  if (daily?.time?.length > 2 && daily.weather_code) {
    const dayName = (i) =>
      new Date(`${daily.time[i]}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' })

    const EVENT_RANK = { severe: 3, ice: 2, heavy: 2, moderate: 1 }
    let evDay = -1, evRank = 0
    for (let i = 2; i < Math.min(4, daily.time.length); i++) {
      const rank = EVENT_RANK[classify(daily.weather_code[i])] ?? 0
      if (rank === 0) continue
      const raw = daily.precipitation_probability_max?.[i]
      if (raw != null && raw < 30) continue // too unlikely to plan around
      if (rank > evRank) { evRank = rank; evDay = i }
    }

    if (evDay !== -1 && insights.length < 4) {
      const code = daily.weather_code[evDay]
      const p = daily.precipitation_probability_max?.[evDay]
      const day = dayName(evDay)
      const isSnow = SNOW_CODES.has(code)
      const isThunder = [95, 96, 99].includes(code)

      if (evRank === 3) {
        insights.push({
          level: 'info',
          text: isThunder
            ? (p != null ? `${p}% chance of thunderstorms ${day}.` : `Thunderstorms possible ${day}.`)
            : (p != null ? `${p}% chance of violent showers ${day}.` : `Violent showers possible ${day}.`),
        })
      } else if (evRank === 2) {
        const isIce = ICE_CODES.has(code)
        insights.push({
          level: 'info',
          text: isIce
            ? (p != null ? `${p}% chance of freezing rain ${day}.` : `Freezing rain possible ${day}.`)
            : isSnow
              ? (p != null ? `${p}% chance of heavy snow ${day}.` : `Heavy snow possible ${day}.`)
              : (p != null ? `${p}% chance of heavy rain ${day}.` : `Heavy rain possible ${day}.`),
        })
      } else {
        insights.push({
          level: 'notice',
          text: isSnow
            ? (p != null ? `${p}% chance of snow ${day}.` : `Snow possible ${day}.`)
            : (p != null ? `${p}% chance of rain ${day}.` : `Rain expected ${day}.`),
        })
      }
    }

    if (!tempPatternActive && daily.temperature_2m_max?.[0] != null && daily.temperature_2m_min?.[0] != null && insights.length < 4) {
      const dayAvg = (i) => (daily.temperature_2m_max[i] + daily.temperature_2m_min[i]) / 2
      const todayAvg = dayAvg(0)
      let swingDay = -1, swingDiff = 0
      // Match the event horizon: only look 3 days out, not across the whole week.
      for (let i = 2; i < Math.min(4, daily.temperature_2m_max.length); i++) {
        const diff = dayAvg(i) - todayAvg // °F
        if (Math.abs(diff) >= 10 && Math.abs(diff) > Math.abs(swingDiff)) {
          swingDay = i
          swingDiff = diff
        }
      }
      if (swingDay !== -1) {
        const much = Math.abs(swingDiff) >= 15
        const dir = swingDiff > 0 ? 'warmer' : 'cooler'
        const day = dayName(swingDay)
        insights.push({
          level: 'neutral',
          text: vary(`swing-${dir}`, [
            `Turning ${much ? 'much ' : ''}${dir} by ${day}.`,
            `${much ? `Much ${dir}` : cap(dir)} air ${swingDiff > 0 ? 'arrives' : 'moves in'} by ${day}.`,
          ]),
        })
      }
    }
  }

  const seenKeys = new Set()
  const deduped = insights.filter(it => {
    if (!it.dedupeKey) return true
    if (seenKeys.has(it.dedupeKey)) return false
    seenKeys.add(it.dedupeKey)
    return true
  })

  const lead =
    deduped.find(i => i.level === 'severe') ??
    deduped.find(i => i.level === 'warning') ??
    deduped[0]
  const visible = lead ? [lead] : []

  // Today's chance of precipitation: the daily figure, or the hourly forecast for
  // the rest of today when that runs higher, so a line never undersells rain the
  // insight above it calls for.
  const todayChance = (() => {
    let p = daily?.precipitation_probability_max?.[0]
    for (let i = 0; i < codes.length && slotDateStr(i) === todayStr; i++) {
      const h = probAt(i)
      if (h != null && (p == null || h > p)) p = h
    }
    return p
  })()

  // The code of precipitation falling now, or likely within the next few hours.
  const wetCodeSoon = (() => {
    for (let i = 0; i < Math.min(WET_SOON_HOURS, codes.length); i++) {
      if (precipTier(codes[i]) === 0) continue
      if (i === 0 ? precipNow : (probAt(i) ?? 0) >= WET_SOON_POP) return codes[i]
    }
    return null
  })()

  const detailLine = (() => {
    const currentHour = parseInt(currentHourStr, 10)
    const showLow = current?.is_day === 0 || currentHour >= 20

    // Temperature: today's high by day; the coming overnight low after dark.
    let tempF
    if (showLow) {
      for (let i = 0; i < codes.length; i++) {
        const t = hourly.time?.[start + i]
        if (!t) break
        const h = parseInt(t.slice(11, 13), 10)
        if (!t.startsWith(todayStr) && h > 9) break // stop past tomorrow morning
        const tp = hourly.temperature_2m?.[start + i]
        if (tp != null) tempF = tempF == null ? tp : Math.min(tempF, tp)
      }
    } else {
      tempF = daily?.temperature_2m_max?.[0]
    }
    if (tempF == null) return null

    const toDisplay = (f) => Math.round(unit === 'C' ? (f - 32) * 5 / 9 : f)
    const degUnit = `°${unit}`
    const tempPhrase = `${showLow ? 'Low' : 'High'} near ${toDisplay(tempF)}${degUnit}`

    let windPhrase = ''
    let wlo = Infinity, whi = 0, sx = 0, sy = 0, n = 0
    for (let i = 0; i < Math.min(12, codes.length); i++) {
      const s = hourly.wind_speed_10m?.[start + i]
      if (s == null) continue
      wlo = Math.min(wlo, s); whi = Math.max(whi, s)
      const d = hourly.wind_direction_10m?.[start + i]
      if (d != null) { sx += Math.cos(d * Math.PI / 180); sy += Math.sin(d * Math.PI / 180); n++ }
    }
    if (whi >= 1) {
      if (whi < 8) {
        windPhrase = ' Winds light and variable.'
      } else {
        const dir = n ? compassDir(Math.atan2(sy, sx) * 180 / Math.PI) : null
        const lo5 = Math.max(5, Math.round(wlo / 5) * 5)
        const hi5 = Math.round(whi / 5) * 5
        const loD = unitValue('wind', lo5, units), hiD = unitValue('wind', hi5, units)
        const range = `${hi5 <= lo5 ? `${hiD}` : `${loD} to ${hiD}`} ${unitSuffix('wind', units)}`
        windPhrase = dir ? ` Winds ${dir} at ${range}.` : ` Winds at ${range}.`
      }
    }

    let precipPhraseTxt = ''
    const p = todayChance
    if (p != null) {
      const dCode = daily?.weather_code?.[0]
      if (p >= 20) {
        const kind = dCode != null && SNOW_CODES.has(dCode) ? 'snow' : 'rain'
        precipPhraseTxt = ` Chance of ${kind} ${p}%.`
      }
    }

    return `${tempWord(tempF)}. ${tempPhrase}.${windPhrase}${precipPhraseTxt}`
  })()

  const clothingLine = (() => {
    const feels = current?.apparent_temperature ?? current?.temperature_2m
    if (feels == null) return null

    // The same bands as the Briefing card's outfit (utils/briefing.js).
    const outfit = outfitFor(feels)
    let advice = outfit.text, Accessory = null
    const Icon = OUTFIT_ICONS[outfit.item]

    // Falling now or due soon decides it, and says which kind; otherwise today's chance.
    const wetCode = wetCodeSoon ?? (todayChance != null && todayChance >= 40 ? daily?.weather_code?.[0] ?? -1 : null)
    if (wetCode != null) {
      if (SNOW_CODES.has(wetCode)) { advice += ', wear boots';       Accessory = Boot }
      else                         { advice += ', bring an umbrella'; Accessory = RainUmbrella }
    }
    return { text: advice, Icon, Accessory, feels }
  })()

  const conditions = (() => {
    if (current?.temperature_2m == null) return null
    return { Icon: lucideForCode(codes[0], current.is_day === 0), temp: current.temperature_2m }
  })()

  // Day/night bias for insight icons that swap sun for moon after dark.
  const isDay = current?.is_day !== 0

  return (
    <div className="card card--insight">
      {showInsight && <div className="section-label">WEATHER INSIGHT</div>}
      {showInsight && <div className="overview-list">
        {visible.map((item, i) => {
          const isLiveAlert = hasActiveAlert && item.level === 'severe' && item.immediate
          const Icon = item.icon ?? iconForInsight(item.text, isDay)
          return (
            <div key={i} className={`overview-item overview-${item.level}`}>
              {isLiveAlert
                ? <span className="overview-dot-slot"><span className="overview-dot overview-dot--alert" /></span>
                : <Icon size={18} className="overview-item-icon" style={{ color: insightColor(item) }} aria-hidden="true" />}
              <span className="overview-text">{item.text}</span>
            </div>
          )
        })}
      </div>}
      {showConditions && detailLine && (
        <div className="overview-detail">
          <div className="overview-detail-label">CURRENT CONDITIONS</div>
          <div className="overview-detail-row">
            {conditions && (
              <conditions.Icon
                size={18}
                className="overview-detail-icon"
                style={colorCode ? { color: tempInk(conditions.temp) } : undefined}
                aria-hidden="true"
              />
            )}
            <span>{detailLine}</span>
          </div>
        </div>
      )}
      {showClothing && clothingLine && (
        <div className="overview-detail">
          <div className="overview-detail-label">CLOTHING</div>
          <div className="overview-detail-row">
            <span className="overview-detail-icons">
              <clothingLine.Icon
                size={18}
                className="overview-detail-icon"
                style={colorCode ? { color: tempInk(clothingLine.feels) } : undefined}
                aria-hidden="true"
              />
              {clothingLine.Accessory && (
                <clothingLine.Accessory
                  size={18}
                  className="overview-detail-icon overview-detail-icon--accessory"
                  aria-hidden="true"
                />
              )}
            </span>
            <span>{clothingLine.text}</span>
          </div>
        </div>
      )}
    </div>
  )
})
