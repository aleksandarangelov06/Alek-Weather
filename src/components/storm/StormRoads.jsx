import { useMeasure } from '../web/chartUtils'
import { clock, dayWord, spanWords } from '../../utils/stormBrief'
import { TRAVEL_WORDS, travelWord } from '../../utils/stormTravel'
import { PlotLabels } from './PlotLabels'

/**
 * Travel through the storm: a flat step for each stretch, taller the harder it is, with the
 * hours it changes underneath and a key to the colors.
 */
export function StormRoads({ rows, nowIso }) {
  const [ref, width] = useMeasure()
  const total = rows.reduce((s, r) => s + r.hours, 0)
  const start = Date.parse(`${rows[0].from}:00Z`)
  const x = (iso) => (Date.parse(`${iso}:00Z`) - start) / 3600000 / total

  // The ends, then the worst changes.
  const edges = [
    { iso: rows[0].from, rank: 8 },
    { iso: rows.at(-1).to, rank: 9 },
    ...rows.slice(1).map((r, k) => ({ iso: r.from, rank: 10 + Math.max(r.level, rows[k].level) })),
  ].sort((a, b) => b.rank - a.rank)
    .map(({ iso }) => ({ key: iso, text: `${dayWord(iso, 'short')} ${clock(iso)}`, x: x(iso) }))

  // Worst first.
  const levels = [...new Set(rows.map((r) => r.level))].sort((a, b) => b - a)

  return (
    <div className="sc-roads" role="img" aria-label={rows.map((r) => `${travelWord(r.level)} from ${spanWords(r, nowIso)}`).join('. ')}>
      <div className="sc-roads-steps" ref={ref}>
        {rows.map((r) => <i key={r.from} data-level={r.level} style={{ flexGrow: r.hours }} />)}
      </div>
      <PlotLabels className="sc-times" labels={edges} width={width} />
      <ul>{levels.map((level) => <li key={level} data-level={level}>{TRAVEL_WORDS[level]}</li>)}</ul>
    </div>
  )
}
