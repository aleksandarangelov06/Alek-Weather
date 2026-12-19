import { memo } from 'react'

const BAR_MAX = 72
const BAR_MIN = 4

/**
 * The phone's precipitation tile: when rain starts, peaks and eases over the next two
 * hours, in a sentence and a bar per 15 minutes. `info` comes from utils/rainSoon.
 */
export const RainSoon = memo(function RainSoon({ info }) {
  if (!info) return null
  const { bars, sentence, snow } = info
  return (
    <section className={`card rain-soon${snow ? ' rain-soon--snow' : ''}`} aria-label={snow ? 'Snow soon' : 'Rain soon'}>
      <p className="rain-soon-text">{sentence}</p>
      <div className="rain-soon-bars" role="img" aria-label={`${snow ? 'Snow' : 'Rain'} over the next two hours, in 15-minute steps`}>
        {bars.map(b => (
          <span
            key={b.time}
            className={`rain-soon-bar rain-soon-bar--${b.level}`}
            style={{ height: `${b.level === 'dry' ? BAR_MIN : Math.max(BAR_MIN + 2, Math.round(b.v * BAR_MAX))}px` }}
          />
        ))}
      </div>
      <div className="rain-soon-times" aria-hidden="true">
        {bars.map(b => <span key={b.time}>{b.label}</span>)}
      </div>
    </section>
  )
})
