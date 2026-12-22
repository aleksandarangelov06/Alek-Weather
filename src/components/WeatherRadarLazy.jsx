import { lazy, memo, Suspense, useState } from 'react'
import { loadWeatherRadar, loadedWeatherRadar } from './radarChunk'
import { RadarSweep } from './RadarSweep'
import { RadarBackdrop } from './RadarBackdrop'
import { RadarLoadingCard } from './RadarLoadingCard'
import { DesktopLoader } from './DesktopLoader'
import { ChunkBoundary, RetryButton } from './ChunkBoundary'

const makeImpl = () => lazy(() => loadWeatherRadar().then(C => ({ default: C })))
let WeatherRadarImpl = makeImpl()
// A lazy component remembers a rejection forever, so a retry needs a new one.
const freshImpl = () => { WeatherRadarImpl = makeImpl() }

function RadarSkeleton({ fill, children }) {
  return (
    <div className={`card radar-card${fill ? ' radar-fill' : ''}`} aria-hidden={children ? undefined : 'true'}>
      {!fill && (
        <div className="radar-header">
          <span className="section-label" style={{ margin: 0 }}>RADAR</span>
        </div>
      )}
      <div className="radar-map-wrap">
        <div className="radar-map" />
        {children ?? (fill && document.documentElement.dataset.shell === 'desktop' ? <DesktopLoader label="Loading the radar" /> : (
          <>
            <RadarBackdrop />
            <RadarSweep />
          </>
        ))}
      </div>
    </div>
  )
}

export const WeatherRadar = memo(function WeatherRadar(props) {
  const [Loaded] = useState(loadedWeatherRadar)
  // The same box as the skeleton, so a failure doesn't move the stack either.
  const fallback = (retry, attempts) => (
    <RadarSkeleton fill={props.fill}>
      <div className="chunk-error chunk-error--overlay" role="alert">
        <p className="chunk-error-text">The radar couldn't load.</p>
        <RetryButton retry={retry} attempts={attempts} />
      </div>
    </RadarSkeleton>
  )
  return (
    <ChunkBoundary fallback={fallback} onRetry={freshImpl}>
      {Loaded ? <Loaded {...props} /> : (
        <Suspense fallback={props.fill ? <RadarSkeleton fill /> : <RadarLoadingCard {...props} />}>
          <WeatherRadarImpl {...props} />
        </Suspense>
      )}
    </ChunkBoundary>
  )
})
