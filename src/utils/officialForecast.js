// The amounts an official alert puts in words, as numbers. Inches and mph.
//   "Total snow accumulations between 3 and 7 inches, with localized totals up to around 10 inches"
//   -> { snow: { lo: 3, hi: 7, local: 10 } }

const WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
}
const NUM = `(\\d+(?:\\.\\d+)?|${Object.keys(WORDS).join('|')})`
const UNIT = '(inch(?:es)?|in\\b|cm\\b|centimet(?:er|re)s?)'
const RANGE = new RegExp(`\\b${NUM}\\s*(?:to|and|-|–)\\s*${NUM}\\s*${UNIT}(?!\\s*per hour)`, 'i')
const SINGLE = new RegExp(`(up to|around|near|about|exceeding|over|at least|(?:more|greater) than)?\\s*(?:around |about )?\\b${NUM}\\s*${UNIT}(?!\\s*per hour)`, 'i')
const LOCAL = new RegExp(`\\b(?:local|isolated|highest)[^.;]*?\\b${NUM}(?:\\s*to\\s*${NUM})?\\s*${UNIT}`, 'i')
const GUST = /\bgust\w*\b(?:(?!\bfor the\b)[^.;])*?(\d+)(?:\s*(?:to|-|–)\s*(\d+))?\s*(mph|km\/h)(?:\s+to\s+(\d+)\s*(?:mph|km\/h))?/i
const FRACTION = { tenth: 0.1, quarter: 0.25, half: 0.5 }

const number = (s) => WORDS[s.toLowerCase()] ?? parseFloat(s)
const inches = (s, unit) => (/^c/i.test(unit) ? number(s) / 2.54 : number(s))

function readRange(text) {
  const range = text.match(RANGE)
  const single = text.match(SINGLE)
  if (range && (!single || range.index <= single.index + single[0].length)) {
    const lo = inches(range[1], range[3])
    const hi = inches(range[2], range[3])
    if (hi >= lo) return { lo, hi }
  }
  if (!single) return null
  const v = inches(single[2], single[3])
  const how = (single[1] ?? '').toLowerCase()
  if (/exceeding|over|least|than/.test(how)) return { lo: v, hi: null }
  if (how === 'up to') return { lo: null, hi: v }
  return { lo: v, hi: v }
}

// The text after `name`, to the end of its sentence, or to the next kind of amount.
function after(text, name) {
  const m = text.match(name)
  if (!m) return null
  const rest = text.slice(m.index + m[0].length)
  const end = rest.search(/[.;](?:\s|$)/)
  return (end < 0 ? rest : rest.slice(0, end)).split(/\b(?:ice|sleet) accumulation/i)[0]
}

export function readAmounts(description) {
  const all = (description ?? '').replace(/[ \t]*\n(?!\s*\n)[ \t]*/g, ' ')
  // The WHAT paragraph carries the numbers; WHERE and IMPACTS can hold others.
  const text = all.match(/WHAT\.\.\.([\s\S]*?)(?:\n\s*\n|$)/)?.[1] ?? all
  const out = {}

  const snowText = after(text, /\b(?:snow(?:fall)?|total|additional) (?:accumulations?|amounts?|totals?)\b/i)
  const snow = snowText && readRange(snowText)
  if (snow) {
    const more = text.match(LOCAL)
    const local = more ? inches(more[2] ?? more[1], more[3]) : null
    out.snow = { ...snow, local: local > (snow.hi ?? snow.lo) ? local : null, additional: /\badditional\b/i.test(text) }
  }

  const rainText = after(text, /\brain(?:fall)?(?: amounts?| totals?| accumulations?)?\b/i)
  const rain = !snow && rainText && readRange(rainText)
  if (rain) out.rain = { ...rain, local: null, additional: /\badditional\b/i.test(text) }

  const iceText = text.match(/\bice accumulations?([^.;]*)/i)?.[1]
  if (iceText) {
    const words = iceText.match(/\b(?:(one|two|three)[- ])?(?:an? )?(tenth|quarter|half)/i)
    const digits = iceText.match(/(\d*\.\d+)\s*(?:of an )?inch/i)
    const v = digits ? parseFloat(digits[1]) : words ? FRACTION[words[2].toLowerCase()] * (WORDS[words[1]?.toLowerCase()] ?? 1) : null
    if (v) out.ice = { lo: null, hi: +v.toFixed(2) }
  }

  const gust = text.match(GUST)
  if (gust) out.gust = Math.max(...[gust[1], gust[2], gust[4]].filter(Boolean).map(Number)) * (/km/i.test(gust[3]) ? 0.621371 : 1)
  return out
}

/** The first alert that puts a number on `what` ('snow', 'rain', 'ice' or 'gust'), and who says so. */
export function officialAmount(alerts, what) {
  for (const a of alerts) {
    const value = readAmounts(a.properties?.description)[what]
    if (value != null) return { value, alert: a }
  }
  return null
}
