import { useEffect, useEffectEvent, useState } from 'react'
import { Rings } from './StormMark'
import { StormSign } from './StormSign'
import { stormIntroPlayed } from './stormIntroOnce'
import './StormIntro.css'

// Long enough to read the title.
const MIN_MS = 1700
// The page is shown by now whether or not its sky is ready.
const MAX_MS = 7000
// The way out (StormIntro.css).
const OUT_MS = 400

/**
 * The Storm Center's full-screen opening, over the page while it loads: its mark, with the beam
 * going round and the storm's `sign` moving, and its name. It fades once the page is `ready`; a tap goes straight there.
 */
export function StormIntro({ tint, sign, label, ready, onDone }) {
  const [shown, setShown] = useState(false) // for its shortest time, or tapped past
  const [late, setLate] = useState(false)
  const leaving = late || (shown && ready)
  const done = useEffectEvent(onDone)

  useEffect(() => {
    stormIntroPlayed()
    const min = setTimeout(() => setShown(true), MIN_MS)
    const max = setTimeout(() => setLate(true), MAX_MS)
    return () => { clearTimeout(min); clearTimeout(max) }
  }, [])
  useEffect(() => {
    if (!leaving) return
    const t = setTimeout(() => done(), OUT_MS)
    return () => clearTimeout(t)
  }, [leaving])

  return (
    <div
      className={`storm-intro${leaving ? ' is-leaving' : ''}`}
      style={tint ? { '--tint': tint } : undefined}
      onClick={() => setShown(true)}
      role="status"
      aria-label="Opening the Storm Center"
    >
      <div className="si-mark" aria-hidden="true">
        <Rings />
        <span className="si-lit"><i /></span>
        <StormSign kind={sign} className="si-sign" />
      </div>
      <div className="si-words" aria-hidden="true">
        <b>Storm Center</b>
        {label && <span>{label}</span>}
      </div>
    </div>
  )
}
