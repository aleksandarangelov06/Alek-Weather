import { holdUnits } from '../../utils/stormBrief'
import './StormExtras.css'

/** A guess in four steps, `words` naming them, and what's behind it. */
export function RiskMeter({ label, words, level, why }) {
  return (
    <div className="sc-risk" data-level={level}>
      <p className="sc-risk-word">{words[level]}</p>
      <div className="sc-risk-bar" role="img" aria-label={`${label}: ${words[level]}`}>
        {words.map((w, k) => <i key={w} className={k <= level ? 'on' : undefined} />)}
      </div>
      <p>{holdUnits(why)}</p>
    </div>
  )
}
