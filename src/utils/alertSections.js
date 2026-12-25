// The Weather Service writes its alerts in labeled parts ("* WHAT...", "IMPACT..."). This sorts
// them for the alert page. What the page already shows (when, where) is left to the full message.
import { alertParagraphs } from './alertText'

const LABEL = /^(?:\*\s*)?([A-Z][A-Z /]{2,40}?)\s*\.\.\.\s*/
const KINDS = [
  ['expect', /^(WHAT|HAZARDS?)$/],
  ['impacts', /^IMPACTS?$/],
  ['more', /^ADDITIONAL DETAILS$/],
  ['known', /^(WHERE|WHEN|SOURCE)$/],
]
// How a warning opens: its name, its counties and its end, which the page has at the top.
const OPENING = /\bhas issued an?\b|^\*\s*[A-Z][\w ]* (?:Warning|Advisory|Watch) for\b|^\*\s*Until \d/i
const STORM_NOW = /^(?:\*\s*)?At \d{3,4} [AP]M\b/

/** { expect, impacts, more }, each a list of paragraphs, or null when the text isn't in parts. */
export function alertSections(description) {
  const out = { expect: [], impacts: [], more: [] }
  let labeled = false
  for (const para of alertParagraphs(description)) {
    const m = LABEL.exec(para)
    const kind = m && KINDS.find(([, re]) => re.test(m[1]))?.[0]
    if (kind) {
      labeled = true
      const text = para.slice(m[0].length)
      if (kind !== 'known' && text) out[kind].push(text.charAt(0).toUpperCase() + text.slice(1))
    } else if (!OPENING.test(para)) {
      const text = para.replace(/^\*\s*/, '')
      if (STORM_NOW.test(para)) out.expect.push(text)
      else out.more.push(text)
    }
  }
  return labeled && (out.expect.length || out.impacts.length) ? out : null
}
