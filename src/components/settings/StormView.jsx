import { lazy, Suspense } from 'react'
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
const SAMPLE = {
  day: 1, cloud: 0.9, dark: 0.35, rain: 0.5, snow: 0, thunder: 0, loom: 0, farThunder: 0, fog: 0.1,
  ground: 0, roof: 0, trees: 0, pile: 0, blown: 0, slush: 0, funnel: 0, touch: 0, gust: 18, wind: 10,
}

const OPTIONS = [{ id: 'auto', label: 'Auto', desc: 'Matches the place you’re viewing.' }, ...STORM_BACKGROUNDS]

/** The picker with its preview. `wide`: laid out as on a computer. */
export function StormBackground({ location, animations, wide = false }) {
  const chosen = useStormBackground()
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
  const choose = (id) => {
    if (id === chosen) return
    setStormBackground(id)
    haptic('tap')
  }
  return (
    <>
      <div className={`storm-preview${wide ? ' storm-preview--wide' : ''}`} aria-hidden="true">
        <ChunkBoundary fallback={() => null} onRetry={freshSky}>
          <Suspense fallback={null}>
            <StormSky scene={SAMPLE} animate={animations && !reduced} wide={wide} lat={location?.latitude} lon={location?.longitude} />
          </Suspense>
        </ChunkBoundary>
      </div>
      <div role="radiogroup" aria-label="Background">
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
    </>
  )
}
