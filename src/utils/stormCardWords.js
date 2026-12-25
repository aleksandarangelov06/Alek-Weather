// What the phone's storm card says: when the storm is at its worst and when it lets up, the
// two things the alerts above it don't. It has no title, so each line names the storm. Times are the Storm Center's own (stormSpan.js).
import { briefHead, holdUnits, isWindKind, stormName, whenWords } from './stormBrief'
import { soonWords } from './stormSentence'

const HOUR_MS = 3600000
const ms = (iso) => Date.parse(`${iso}:00Z`)

const LONG_HOURS = 6 // a worst stretch longer than this says little, so its hardest hour is named

const lowerFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1)
const plusHours = (iso, n) => new Date(ms(iso) + n * HOUR_MS).toISOString().slice(0, 16)
const hoursIn = ({ from, to }) => Math.round((ms(to) - ms(from)) / HOUR_MS)
const worstName = (kind) => (isWindKind(kind) ? 'Strongest' : kind === 'thunder' ? 'Worst' : 'Heaviest')

// "3 AM" when it's hours away: "3 AM today" says nothing more. Midnight keeps its name.
const startWords = (iso, nowIso) => (iso.slice(11, 16) === '00:00' ? whenWords : soonWords)(iso, nowIso)

// The hardest hour. Amounts are stamped at the end of the hour they fell in, gusts at their own.
function peakHour(b) {
  const from = isWindKind(b.kind) ? b.peak.time : plusHours(b.peak.time, -1)
  return { from, to: plusHours(from, 1) }
}

// One time for a short peak, both ends for a longer one.
function worstWords(b, span, nowIso) {
  const hours = hoursIn(span)
  const name = worstName(b.kind)
  if (hours > 2) return `${name} ${soonWords(span.from, nowIso)} to ${soonWords(span.to, nowIso)}`
  return `${name} around ${soonWords(plusHours(span.from, Math.floor(hours / 2)), nowIso)}`
}

/** { say, more } for a brief and its span (which can be null). `more` can be empty. */
export function stormCardWords(b, span, nowIso) {
  const words = (say, more = '') => ({ say: holdUnits(say), more: holdUnits(more) })
  const act = b.phase === 'act'
  const [name, plural] = stormName(b)

  if (!b.onset) {
    // An alert is out, but the forecast has no storm in it to time.
    if (act) return words('Dangerous storm now')
    const likely = /watch/i.test(b.event) ? 'possible' : 'expected'
    const when = b.alertFrom > nowIso ? `from ${soonWords(b.alertFrom, nowIso)}` : `until ${soonWords(b.alertTo, nowIso)}`
    return words(`${name} ${likely} ${when}`)
  }

  const stretch = span?.phases.find((p) => p.worst)
  const long = !!stretch && hoursIn(stretch) > LONG_HOURS
  const worst = long ? peakHour(b) : stretch
  const over = !span ? '' : span.open ? 'No clear end yet' : span.to > nowIso ? `Over by ${soonWords(span.to, nowIso)}` : ''
  if (b.phase === 'ahead') return words(briefHead(b, nowIso, startWords).join(' '), worst ? worstWords(b, worst, nowIso) : over)

  if (worst && nowIso < worst.to) {
    // After the one hardest hour of many there can be more to come, so that isn't its easing.
    const eases = !long && worst.to < span.to ? `Easing by ${soonWords(worst.to, nowIso)}` : over
    return words(`${name} ${nowIso < worst.from ? lowerFirst(worstWords(b, worst, nowIso)) : `at ${plural ? 'their' : 'its'} ${worstName(b.kind).toLowerCase()} now`}`, eases)
  }
  // Never "easing" under a warning for right here.
  if (act) return words('Dangerous storm now', over)
  if (long && nowIso < stretch.to) return words(briefHead(b, nowIso).join(' '), over)
  if (worst) return over ? words(`${name} easing now`, over) : words(`${name} winding down`)
  return words(briefHead(b, nowIso).join(' '))
}
