import { useEffect, useRef, useState } from 'react'
import { POUR } from '../../utils/spring'
import { clock, dayWord, holdUnits, waitWords } from '../../utils/stormBrief'
import { glassWords, hasGlass } from '../../utils/stormGlass'
import { intensity, SEEN } from '../../utils/stormScene'
import { spanStatus } from '../../utils/stormSpan'
import { naiveMinutes } from '../web/webData'
import { StormGlass } from './StormGlass'
import './StormSoFar.css'

// False until it has come into view, so it fills where it can be seen: on the phone it starts
// below the first screen.
function useSeen() {
  const ref = useRef(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      setSeen(true)
      io.disconnect()
    }, { threshold: 0.6 })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [])
  return [ref, seen]
}

const when = (iso) => `${dayWord(iso, 'short')} ${clock(iso)}`

/**
 * Where a storm under way stands now: a glass of what's down, and its time as a bar that loads
 * from its start to its end. `span` is the storm's (utils/stormSpan.js), so the times match the
 * Timing card's. `rate` is how much of its rain or snow is falling now, in inches an hour.
 */
export function StormSoFar({ brief: b, span, nowIso, units, rate, animate }) {
  const [ref, seen] = useSeen()
  const { past } = spanStatus(span, nowIso)
  const shown = seen || !animate
  const glass = hasGlass(b)
  // With no end in the forecast there's nothing to be a share of.
  const point = span.open ? `${waitWords(naiveMinutes(nowIso) - naiveMinutes(span.from))} in`
    : past >= 1 ? 'Winding down'
    : `${Math.round(past * 100)}% through${b.onset ? '' : ' the warning'}`
  const falling = rate >= SEEN[b.kind === 'snow' ? 'snow' : 'rain']
  const words = holdUnits(point)
  return (
    <div ref={ref} className="sc-sofar" data-kind={b.kind} style={{ '--pour': `${POUR.ms}ms ${POUR.easing}` }}>
      {glass && <StormGlass kind={b.kind} full={shown ? b.fallen / b.total : 0} hard={falling ? intensity(b.kind, rate) : 0} animate={animate} />}
      <div className="sc-sofar-words">
        <h3>{glass ? holdUnits(glassWords(b, b.fallen, units)) : words}</h3>
        {glass && <p>{words}</p>}
        <div
          className={`sc-sofar-bar${animate ? ' is-moving' : ''}`}
          role="progressbar"
          aria-label="How far along the storm is"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={span.open ? undefined : Math.round(past * 100)}
          aria-valuetext={point}
        >
          {/* Never less than a sliver, so it reads as begun. */}
          <i style={{ '--past': shown ? Math.max(0.03, past) : 0 }} />
        </div>
        <div className="sc-sofar-ends">
          <span>{when(span.from)}</span>
          <span>{span.open ? 'No end yet' : when(span.to)}</span>
        </div>
      </div>
    </div>
  )
}
