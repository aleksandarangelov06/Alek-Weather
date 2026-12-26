import { lazy, Suspense, useState } from 'react'
import { Check } from 'lucide-react'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { haptic } from '../../utils/haptics'
import { STORM_BACKGROUNDS, setStormBackground, useStormBackground } from '../../utils/stormBackground'
import { ChunkBoundary } from '../ChunkBoundary'

// Settings > Storm Center: the scene behind it, drawn live.

const makeSky = () => lazy(() => import('../storm/StormSky').then((m) => ({ default: m.StormSky })))
let StormSky = makeSky()
const freshSky = () => { StormSky = makeSky() }

// A rainy afternoon, with every part stormScene.js gives.
const RAIN = {
  day: 1, cloud: 0.95, dark: 0.45, rain: 0.5, snow: 0, thunder: 0, loom: 0, farThunder: 0, fog: 0.12,
  ground: 0, roof: 0, trees: 0, pile: 0, blown: 0, slush: 0, funnel: 0, touch: 0, gust: 18, wind: 10,
}
const LYING = { rain: 0, ground: 1, roof: 1, trees: 1 }
// The weather the preview can be seen in. Only looked at, never saved.
const EVENTS = [
  { id: 'rain', label: 'Rain', scene: RAIN },
  { id: 'thunder', label: 'Thunderstorm', scene: { ...RAIN, cloud: 1, dark: 1, rain: 0.85, thunder: 1, fog: 0.2, gust: 45, wind: 25 } },
  { id: 'snow', label: 'Snow', scene: { ...RAIN, ...LYING, dark: 0.35, snow: 0.6, pile: 0.35, fog: 0.18 } },
  { id: 'blizzard', label: 'Blizzard', scene: { ...RAIN, ...LYING, cloud: 1, dark: 0.6, snow: 1, pile: 0.8, blown: 1, fog: 0.55, gust: 54, wind: 36 } },
  { id: 'wind', label: 'High Winds', scene: { ...RAIN, dark: 0.5, rain: 0, fog: 0, gust: 66, wind: 42 } },
  { id: 'tornado', label: 'Tornado', scene: { ...RAIN, cloud: 1, dark: 1, rain: 0.4, thunder: 1, fog: 0.22, funnel: 1, touch: 1, gust: 85, wind: 50 } },
  { id: 'hurricane', label: 'Hurricane', scene: { ...RAIN, cloud: 1, dark: 1, rain: 1, fog: 0.4, gust: 100, wind: 74 } },
]

const OPTIONS = [{ id: 'auto', label: 'Auto', desc: 'Matches the place you’re viewing.' }, ...STORM_BACKGROUNDS]

/** The picker with its preview. `wide`: laid out as on a computer. */
export function StormBackground({ location, animations, wide = false }) {
  const chosen = useStormBackground()
  const [event, setEvent] = useState(EVENTS[0])
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
  const choose = (id) => {
    if (id === chosen) return
    setStormBackground(id)
    haptic('tap')
  }
  const preview = (
    <>
      <div className={`storm-preview${wide ? ' storm-preview--wide' : ''}`} aria-hidden="true">
        <ChunkBoundary fallback={() => null} onRetry={freshSky}>
          <Suspense fallback={null}>
            <StormSky scene={event.scene} animate={animations && !reduced} wide={wide} lat={location?.latitude} lon={location?.longitude} />
          </Suspense>
        </ChunkBoundary>
      </div>
      <div className="storm-events" role="group" aria-label="Weather in the preview">
        {EVENTS.map((e) => (
          <button key={e.id} type="button" aria-pressed={e === event} onClick={(tap) => { setEvent(e); haptic('tap'); tap.currentTarget.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest', inline: 'center' }) }}>{e.label}</button>
        ))}
      </div>
    </>
  )
  const list = (
    <div role="radiogroup" aria-label="Background" className="storm-options">
      {OPTIONS.map(({ id, label, desc }) => (
        <button key={id} type="button" role="radio" aria-checked={id === chosen} className="source-row source-row--plain" onClick={() => choose(id)}>
          <span className="source-check" aria-hidden="true">{id === chosen && <Check size={14} strokeWidth={3} />}</span>
          <span className="source-name">
            {label}
            {desc && <span className="notify-type-desc">{desc}</span>}
          </span>
        </button>
      ))}
    </div>
  )
  // On a computer the list sits beside the scene, so each pick is seen as it's made.
  if (wide) return <div className="storm-stage"><div className="storm-stage-view">{preview}</div>{list}</div>
  return <>{preview}{list}</>
}
