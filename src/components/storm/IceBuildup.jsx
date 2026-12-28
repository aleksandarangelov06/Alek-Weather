import { useMeasure } from '../web/chartUtils'
import { clock, dayWord, holdUnits } from '../../utils/stormBrief'
import { formatPrecip } from '../../utils/units'
import { ICE_MARKS, iceMeans } from '../../utils/iceBuildup'
import { PlotLabels } from './PlotLabels'
import './StormExtras.css'

const HEIGHT = 120
const TOP = 20 // room for the highest line's name

/** Ice building up through the storm, against the amounts that do damage. `ice` is from iceBuildup. */
export function IceBuildup({ ice, units, nowIso }) {
  const [ref, width] = useMeasure()
  // The lines it reaches, and the next one to come.
  const reached = ICE_MARKS.filter((m) => m.at <= ice.total).length
  const marks = ICE_MARKS.slice(0, reached + 1)
  const top = Math.max(ice.total, marks.at(-1).at)
  const ms = (iso) => Date.parse(`${iso}:00Z`)
  const share = (iso) => (ms(iso) - ms(ice.from)) / (ms(ice.to) - ms(ice.from))
  const y = (v) => TOP + (HEIGHT - TOP) * (1 - v / top)
  // A line's name stays off the curve: over the line's left end while the ice is still under it,
  // or below its right end when the ice is past it early.
  const early = (m) => share(ice.points.find((p) => p.ice >= m.at)?.time ?? ice.to) < 0.5
  const line = ice.points.map((p) => `${(share(p.time) * width).toFixed(1)} ${y(p.ice).toFixed(1)}`).join('L')
  const live = nowIso > ice.from && nowIso < ice.to
  const at = share(nowIso)
  const ends = [ice.from, ice.to].map((iso, k) => ({ key: iso, text: `${dayWord(iso, 'short')} ${clock(iso)}`, x: k }))
  return (
    <div className="sc-ice">
      <p>{holdUnits(iceMeans(ice.total))}{live && holdUnits(` About ${formatPrecip(ice.now, units)} is on already.`)}</p>
      <div className="sc-ice-plot" ref={ref}>
        <svg width={width} height={HEIGHT} role="img" aria-label={`Ice builds to about ${formatPrecip(ice.total, units)} by ${dayWord(ice.to)} ${clock(ice.to)}`}>
          <path className="sc-ice-fill" d={`M${line}L${width} ${HEIGHT}L0 ${HEIGHT}Z`} />
          <path className="sc-ice-line" d={`M${line}`} />
          {marks.map((m) => <line key={m.at} className="sc-ice-mark" x1="0" x2={width} y1={y(m.at)} y2={y(m.at)} />)}
          {live && <circle className="sc-ice-now" cx={at * width} cy={y(ice.now)} r="5" />}
        </svg>
        {marks.map((m) => <span key={m.at} className={early(m) ? 'early' : undefined} style={{ top: y(m.at) }}>{m.label}, {formatPrecip(m.at, units)}</span>)}
      </div>
      <PlotLabels className="sc-times" labels={ends} width={width} />
    </div>
  )
}
