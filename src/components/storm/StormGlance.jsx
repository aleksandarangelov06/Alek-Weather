import { useId } from 'react'
import { stormLevel } from '../../utils/stormRisk'
import { phaseAt, spanStatus, SPAN_NAMES, stormSpan } from '../../utils/stormSpan'
import { clock, dayWord, holdUnits, spanWords, whenWords } from '../../utils/stormBrief'
import { useMeasure } from '../web/chartUtils'
import { curve } from './plot'
import { PlotLabels } from './PlotLabels'

const TOP = 6 // of 100, left clear over the worst of it

const at = (iso) => Date.parse(`${iso}:00Z`)

// The storm's outline, and inside it the part each kind reaches up to: two at once share the height by how much of each there is.
function layers({ levels, open }, kinds) {
  const n = levels.length
  return kinds.map((kind, k) => {
    const under = new Set(kinds.slice(k)) // the first kind lies on top of the rest
    const y = levels.map((h) => 100 - (100 - TOP) * h.height * h.kinds.reduce((s, v) => s + (under.has(v) ? h.parts[v] : 0), 0))
    const line = curve([[0, 100], ...y.map((v, i) => [((i + 0.5) / n) * 100, v]), [100, open ? y[n - 1] : 100]])
    return { kind, d: `${line}V100H0Z` }
  })
}

// The storm as one swell, drawn as the graph is: what falls, how hard, and how much of it is over.
function StormSwell({ span, phase, past, nowIso }) {
  const id = useId()
  const [ref, width] = useMeasure()
  const { from, to, open, mixes, levels, phases } = span
  const share = (iso) => Math.min(1, Math.max(0, (at(iso) - at(from)) / (at(to) - at(from))))
  const kinds = Object.keys(SPAN_NAMES).filter((k) => mixes.some((m) => m.kinds.includes(k)))
  const worst = phases.find((p) => p.worst)
  // Where it is comes first, then the worst of it.
  const names = [phase, worst, ...phases].filter((p, k, all) => p?.name && all.indexOf(p) === k)
    .map((p) => ({ key: p.name, text: p.name, x: (share(p.from) + share(p.to)) / 2 }))
  const edges = [...new Set([from, to, worst?.from, worst?.to, ...mixes.map((m) => m.from)].filter(Boolean))]
    .map((iso) => ({ key: iso, text: open && iso === to ? 'No end yet' : `${dayWord(iso, 'short')} ${clock(iso)}`, x: share(iso) }))
  const said = [
    open ? `From ${whenWords(from, nowIso)}, no end yet` : spanWords(span, nowIso),
    ...phases.filter((p) => p.name).map((p) => `${p.name} ${clock(p.from)} to ${clock(p.to)}`),
    ...mixes.filter((m) => m.kinds.length).map((m) => `${m.kinds.map((k) => SPAN_NAMES[k]).join(' and ')} from ${clock(m.from)}`),
  ].join('. ')
  return (
    <div className="sc-swell" role="img" aria-label={said}>
      <div ref={ref}>
        {names.length > 0 && <PlotLabels className="sc-phases" labels={names} width={width} on={phase?.name} />}
        <div className="sc-plot sc-plot--still">
          {levels.length > 0 ? (
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {layers(span, kinds).map(({ kind, d }) => (
                <g key={kind} data-kind={kind}>
                  <linearGradient id={`${id}${kind}`} x1="0" y1="100" x2="0" y2="0" gradientUnits="userSpaceOnUse">
                    <stop offset="0" stopColor="var(--foot)" />
                    <stop offset="0.9" stopColor="var(--kind)" />
                  </linearGradient>
                  <path d={d} fill={`url(#${id}${kind})`} />
                </g>
              ))}
            </svg>
          ) : <i className="sc-swell-flat" />}
          {phases.slice(1).map((p) => <i key={p.from} className="sc-swell-turn" style={{ left: `${share(p.from) * 100}%` }} />)}
          {past > 0 && <i className="sc-past" style={{ width: `${past * 100}%` }} />}
          {past > 0 && past < 1 && <i className="sc-head" style={{ left: `${past * 100}%` }} />}
        </div>
        <PlotLabels className="sc-times" labels={edges} width={width} />
      </div>
      {kinds.length > 1 && <ul>{kinds.map((k) => <li key={k} data-kind={k}>{SPAN_NAMES[k]}</li>)}</ul>}
    </div>
  )
}

const PHASE_NOW = { Building: 'Still building', Heaviest: 'At its heaviest now', Strongest: 'At its strongest now', Easing: 'Easing now' }

/** The storm at a glance: how long until it starts or ends, how bad it gets, and how far along it is. */
export function StormGlance({ brief, nowIso, children }) {
  const span = stormSpan(brief)
  const status = span && spanStatus(span, nowIso)
  const phase = span && phaseAt(span, nowIso)
  return (
    <>
      {/* Under a warning there are two clocks, so it says which one this is. */}
      {status && <h3>{holdUnits(brief.phase === 'act' ? status.said.replace(/^Ends/, brief.onset ? 'Storm ends' : 'Warning ends') : status.said)}</h3>}
      <p>{phase && `${PHASE_NOW[phase.name]}. `}{stormLevel(brief.severity).label} risk, {Math.round(brief.severity)} out of 100.</p>
      {children}
      {span && <StormSwell span={span} phase={phase} past={status.past} nowIso={nowIso} />}
    </>
  )
}
