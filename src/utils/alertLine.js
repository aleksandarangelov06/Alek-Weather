// What an alert says to expect, in one short line for its row: "Gusts up to 50 mph",
// "Minor flooding on the Connecticut River". Read from the Weather Service's own words, and
// null whenever they don't put it plainly: a row with no line is better than a wrong one.
import { readAmounts } from './officialForecast'
import { roughAmount, formatPrecip, formatWind } from './units'
import { toTemp } from './weatherCodes'

const KNOT_MPH = 1.15078
const NAMED = /(?:^|[\s.])(?:for|during) the (?:first |second )?([a-z][a-z ]*?(?:warning|watch|advisory|statement))\b[^,.]{0,30},/gi

/** The alert's own paragraph on what's coming, on one line. Null when it has none. */
function whatIsComing(description, event) {
  const m = /(?:WHAT|HAZARD)\.\.\.([\s\S]*?)(?:\n\s*\n|$)/.exec(description ?? '')
  if (!m) return null
  const text = m[1].replace(/\s+/g, ' ').trim()
  // One text can cover several alerts ("For the Freeze Watch, ..."): only this one's part counts.
  const parts = [...text.matchAll(NAMED)]
  if (!parts.length) return text
  const mine = parts.filter((p) => p[1].toLowerCase() === event.toLowerCase())
  if (mine.length !== 1) return null
  const next = parts[parts.indexOf(mine[0]) + 1]
  return text.slice(mine[0].index + mine[0][0].length, next?.index).trim()
}

const paramNumber = (props, key) => {
  const v = parseFloat(/\d*\.?\d+/.exec(props.parameters?.[key]?.[0] ?? '')?.[0])
  return v > 0 ? v : null
}

function gustLine(text, props, units) {
  const knots = /\bgust\w*\b[^.;]*?(\d+)(?:\s*(?:to|-)\s*(\d+))?\s*(?:kt|kts|knots?)\b/i.exec(text)
  const mph = paramNumber(props, 'maxWindGust') ?? readAmounts(`WHAT...${text}`).gust
    ?? (knots && Number(knots[2] ?? knots[1]) * KNOT_MPH)
  return mph ? `Gusts up to ${formatWind(mph, units)}` : null
}

/** The largest hail an alert expects, in inches; null when it gives none worth naming. */
export function hailInches(props) {
  const hail = paramNumber(props, 'maxHailSize')
  return hail >= 0.75 ? hail : null
}

export const hailSize = (inches, units) => (units?.precip === 'mm' ? `${(inches * 2.54).toFixed(1)} cm` : `${inches} in`)

function stormLine(text, props, units) {
  const hail = hailInches(props)
  const gust = gustLine(text, props, units)
  if (!hail) return gust
  const size = hailSize(hail, units)
  return gust ? `${gust}, hail up to ${size}` : `Hail up to ${size}`
}

// Whole inches, or centimeters: what a snow forecast is good to.
function snowRange({ lo, hi }, units, capped) {
  const metric = units?.precip === 'mm'
  const n = (v) => (metric ? Math.round(v * 2.54) : Math.round(v * 10) / 10)
  const unit = metric ? 'cm' : 'in'
  if (hi == null) return `Over ${n(lo)} ${unit}`
  if (lo == null || capped) return `Up to ${n(hi)} ${unit}`
  return n(lo) === n(hi) ? `About ${n(hi)} ${unit}` : `${n(lo)} to ${n(hi)} ${unit}`
}

function winterLine(text, props, units) {
  const { snow, ice } = readAmounts(`WHAT...${text}`)
  if (snow) {
    const capped = /\b(?:under|less than|below)\s+(?:about |around )?(?:\d|one|two|three)/i.test(text)
    return `${snowRange(snow, units, capped)} ${snow.additional ? 'more snow' : 'of snow'}`
  }
  if (ice) return `Up to ${roughAmount(formatPrecip(ice.hi, units))} of ice`
  return gustLine(text, props, units)
}

function coldLine(text, unit) {
  const m = /(wind chills?|temperatures?)[^.;]*?\bas low as (\d+)( below)?\b/i.exec(text)
  if (!m) return null
  const t = toTemp(Number(m[2]) * (m[3] ? -1 : 1), unit)
  return `${/chill/i.test(m[1]) ? 'Feels as cold as' : 'As cold as'} ${t}°`
}

function heatLine(text, unit) {
  const index = /heat index[^.;]*?\b(?:up to|as high as|to|near|around) (\d{2,3})\b/i.exec(text)
  if (index) return `Feels as hot as ${toTemp(Number(index[1]), unit)}°`
  const temp = /temperatures?[^.;]*?\b(?:up to|as high as) (\d{2,3})\b/i.exec(text)
  return temp ? `As hot as ${toTemp(Number(temp[1]), unit)}°` : null
}

const COUNT = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }
function feet(words) {
  const s = words.toLowerCase().trim()
  if (/^\d/.test(s)) return parseFloat(s)
  if (/^(?:one[ -])?half/.test(s)) return 0.5
  const whole = COUNT[s.split(/[ -]/)[0]]
  return whole && whole + (/half/.test(s) ? 0.5 : 0)
}
const FEET = '(\\d+(?:\\.\\d+)?|(?:one|two|three|four|five|six)(?: and (?:a |one )?half| half)?)'
const DEPTH = new RegExp(`${FEET}(?: to ${FEET})? (?:feet|foot|ft) of (?:saltwater )?inundation`, 'i')
const SURF = new RegExp(`(?:waves|surf)\\b[^.;]*?${FEET} to ${FEET}(?: feet| foot| ft)?\\b`, 'i')
const height = (ft, units) => (units?.precip === 'mm' ? (ft * 0.3048).toFixed(1) : String(ft))

function coastLine(text, units) {
  const m = DEPTH.exec(text)
  const [lo, hi] = m ? [feet(m[1]), m[2] && feet(m[2])] : []
  if (!lo) return floodWords(text)
  return `Water up to ${height(hi || lo, units)} ${units?.precip === 'mm' ? 'm' : 'ft'} deep`
}

function surfLine(text, units) {
  const m = SURF.exec(text)
  const unit = units?.precip === 'mm' ? 'm' : 'ft'
  if (m) return `Waves ${height(feet(m[1]), units)} to ${height(feet(m[2]), units)} ${unit}`
  return /dangerous rip currents/i.test(text) ? 'Dangerous rip currents' : null
}

/** "Minor flooding", with what's behind it where that is said. */
function floodWords(text) {
  const size = /\b(minor|moderate|major|record|catastrophic|nuisance)\b[^.;]*?\bflooding\b/i.exec(text)?.[1]
  // The worst it is or will get: "Minor flooding is occurring and major flooding is forecast."
  const worst = ['catastrophic', 'record', 'major', 'moderate'].find((w) => new RegExp(`\\b${w} flooding`, 'i').test(text)) ?? size?.toLowerCase()
  const flash = /flash flooding/i.test(text) ? 'flash flooding' : 'flooding'
  const words = /life.threatening flash/i.test(text) ? 'life-threatening flash flooding' : [worst, flash].filter(Boolean).join(' ')
  if (!/flooding/i.test(text)) return null
  const cause = worst || /life/.test(words) ? null
    : /melting snow|snowmelt/i.test(text) ? (/rain/i.test(text) ? 'rain and melting snow' : 'melting snow')
    : /thunderstorm/i.test(text) ? 'thunderstorms'
    : /rain/i.test(text) ? 'heavy rain'
    : /dam release/i.test(text) ? 'a dam release' : null
  // Only what the alert's name says already.
  if (words === 'flooding' && !cause) return null
  // A watch's flooding only might happen.
  const line = `${/\bpossible\b/i.test(text) ? 'possible ' : ''}${words}${cause ? ` from ${cause}` : ''}`
  return line.charAt(0).toUpperCase() + line.slice(1)
}

const RIVER = /WHERE\.\.\.\s*((?:[A-Z][\w.'-]*\s+){1,4}(?:River|Creek|Brook|Bayou))\s+(?:at|near|above|below)\b/

function floodLine(text, description, units) {
  const words = floodWords(text)
  if (!words) return null
  const river = RIVER.exec(description)?.[1].replace(/\s+/g, ' ')
  if (river) return `${words.replace(/ from .*/, '')} on ${/River$/.test(river) ? 'the ' : ''}${river}`
  const fell = /between ([\d.]+) and ([\d.]+) inches of rain\s+ha(?:ve|s)\s+fallen/i.exec(description)
  if (!fell || /possible/i.test(words)) return words
  const metric = units?.precip === 'mm'
  const n = (v) => (metric ? Math.round(Number(v) * 25.4) : Number(v))
  return `${n(fell[1])} to ${n(fell[2])} ${metric ? 'mm' : 'in'} of rain so far`
}

/** The line for `props` (an alert's properties), in the units chosen; null for none. */
export function alertLine(props, unit, units) {
  const event = (props?.event ?? '').trim()
  const text = whatIsComing(props?.description, event)
  if (!text) return null
  if (/coastal flood|lakeshore flood|storm surge/i.test(event)) return coastLine(text, units)
  if (/flood/i.test(event)) return floodLine(text, props.description, units)
  if (/surf|rip current|beach/i.test(event)) return surfLine(text, units)
  if (/thunderstorm|special weather/i.test(event)) return stormLine(text, props, units)
  if (/winter|snow|blizzard|ice storm|freezing rain/i.test(event)) return winterLine(text, props, units)
  if (/freeze|frost|cold|chill/i.test(event)) return coldLine(text, unit)
  if (/heat/i.test(event)) return heatLine(text, unit)
  if (/wind|gale|storm|hurricane|small craft|seas|red flag|dust/i.test(event)) return gustLine(text, props, units)
  return null
}
