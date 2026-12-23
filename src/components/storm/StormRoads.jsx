import { useId } from 'react'
import { useMeasure } from '../web/chartUtils'
import { clock, dayWord, spanWords } from '../../utils/stormBrief'
import { TRAVEL_WORDS, travelWord } from '../../utils/stormTravel'
import { curve } from './plot'
import { PlotLabels } from './PlotLabels'
import { PlotLines, PlotScale } from './PlotScale'

const RAMP = 7 // of 100, how far either side of its hour a change is eased over

const height = (level) => ((level + 0.5) / TRAVEL_WORDS.length) * 100

/**
 * Travel through the storm, drawn as the graph is: the higher the harder, with the
 * levels named beside it and the hours it changes underneath.
 */
export function StormRoads({ rows, nowIso }) {
  const id = useId()
  const [ref, width] = useMeasure()
  const total = rows.reduce((s, r) => s + r.hours, 0)
  const start = Date.parse(`${rows[0].from}:00Z`)
  const x = (iso) => (Date.parse(`${iso}:00Z`) - start) / 3600000 / total

  // Level through each stretch, and halfway to the next one on the hour it changes.
  const points = rows.flatMap((r, k) => {
    const [a, z] = [x(r.from) * 100, x(r.to) * 100]
    const ease = Math.min(RAMP, (z - a) / 2.2)
    const y = 100 - height(r.level)
    return [[k ? a + ease : 0, y, r.level], [k < rows.length - 1 ? z - ease : 100, y, r.level]]
  })
  // The ends, then the worst changes.
  const edges = [
    { iso: rows[0].from, rank: 8 },
    { iso: rows.at(-1).to, rank: 9 },
    ...rows.slice(1).map((r, k) => ({ iso: r.from, rank: 10 + Math.max(r.level, rows[k].level) })),
  ].sort((a, b) => b.rank - a.rank)
    .map(({ iso }) => ({ key: iso, text: `${dayWord(iso, 'short')} ${clock(iso)}`, x: x(iso) }))

  return (
    <div className="sc-roads" role="img" aria-label={rows.map((r) => `${travelWord(r.level)} from ${spanWords(r, nowIso)}`).join('. ')}>
      <PlotScale names={TRAVEL_WORDS} reached={(level) => rows.some((r) => r.level === level)}>
        <div className="sc-plot sc-plot--still" ref={ref}>
          <PlotLines names={TRAVEL_WORDS} />
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <linearGradient id={id} x1="0" x2="100" gradientUnits="userSpaceOnUse">
              {points.map(([at, , level]) => <stop key={at} offset={at / 100} stopColor={`var(--level-${level})`} />)}
            </linearGradient>
            <path d={`${curve(points)}V100H0Z`} fill={`url(#${id})`} />
          </svg>
        </div>
        <PlotLabels className="sc-times" labels={edges} width={width} />
      </PlotScale>
    </div>
  )
}
