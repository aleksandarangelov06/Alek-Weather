import { useMeasure } from '../web/chartUtils'
import { clock, dayWord, spanWords } from '../../utils/stormBrief'
import { TRAVEL_WORDS } from '../../utils/stormTravel'

const GAP = 10 // px between two times
const LETTER = 7.4 // px, near enough

// The hour at each edge of a stretch, worst stretches first, leaving out any with no room.
// One that would run into its neighbor hangs to the outside of its own stretch instead.
function edgeTimes(rows, x, width) {
  const edges = [{ at: 0, iso: rows[0].from, rank: 0 }]
  rows.forEach((r, k) => {
    const next = rows[k + 1]
    edges.push({ at: x(r.to), iso: r.to, rank: next ? Math.max(r.level, next.level) + 1 : 0, out: next && next.level > r.level ? -1 : 1 })
  })
  const taken = []
  for (const e of edges.sort((a, b) => b.rank - a.rank)) {
    const w = clock(e.iso).length * LETTER
    const spots = e.at === 0 ? [0] : e.at >= width - 1 ? [width - w] : [e.at - w / 2, e.out < 0 ? e.at - w : e.at]
    const left = spots.find((s) => s >= 0 && s + w <= width && taken.every((t) => s + w + GAP <= t.left || s >= t.left + t.w + GAP))
    if (left != null) taken.push({ iso: e.iso, left, w })
  }
  return taken
}

/**
 * Getting around through the storm: a step up for each worse stretch, under its day, with
 * the hour it changes, and a key to the colors.
 */
export function StormRoads({ rows, nowIso }) {
  const [ref, width] = useMeasure()
  const total = rows.reduce((s, r) => s + r.hours, 0)
  const start = Date.parse(`${rows[0].from}:00Z`)
  const x = (iso) => ((Date.parse(`${iso}:00Z`) - start) / 3600000 / total) * width

  const days = []
  for (let h = 0; h < total; h++) {
    const iso = new Date(start + h * 3600000).toISOString().slice(0, 16)
    const last = days[days.length - 1]
    if (last?.iso.slice(0, 10) === iso.slice(0, 10)) last.hours++
    else days.push({ iso, hours: 1 })
  }
  const dayName = (d) => {
    const w = (d.hours / total) * width
    return w >= 84 ? dayWord(d.iso) : w >= 32 ? dayWord(d.iso, 'short') : ''
  }

  return (
    <div className="sc-roads" ref={ref}>
      <div className="sc-roads-days" aria-hidden="true">
        {days.map((d) => <span key={d.iso} style={{ flexGrow: d.hours }}>{dayName(d)}</span>)}
      </div>
      <div
        className="sc-roads-steps"
        role="img"
        aria-label={rows.map((r) => `${TRAVEL_WORDS[r.level]} from ${spanWords(r, nowIso)}`).join('. ')}
      >
        {rows.map((r) => <i key={r.from} className={`sc-level--${r.level}`} style={{ flexGrow: r.hours }} />)}
      </div>
      <div className="sc-roads-hours" aria-hidden="true">
        {width > 0 && edgeTimes(rows, x, width).map((t) => <span key={t.iso} style={{ left: t.left, width: t.w }}>{clock(t.iso)}</span>)}
      </div>
      <ul className="sc-key" aria-label="What the colors mean">
        {[...new Set(rows.map((r) => r.level))].sort().map((level) => (
          <li key={level}><i className={`sc-level--${level}`} />{TRAVEL_WORDS[level]}</li>
        ))}
      </ul>
    </div>
  )
}
