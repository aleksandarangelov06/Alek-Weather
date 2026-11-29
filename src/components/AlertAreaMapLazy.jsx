import { lazy, Suspense } from 'react'
import { ChunkBoundary, RetryButton } from './ChunkBoundary'

const makeImpl = () => lazy(() => import('./AlertAreaMap').then(m => ({ default: m.AlertAreaMap })))
let AlertAreaMapImpl = makeImpl()
// A lazy component remembers a rejection forever, so a retry needs a new one.
const freshImpl = () => { AlertAreaMapImpl = makeImpl() }

function AlertMapSkeleton({ children }) {
  return (
    <div className="alert-map-overlay" aria-hidden={children ? undefined : 'true'}>
      <header className="alert-map-bar" />
      <div className="alert-map-wrap">
        <div className="alert-map" />
        {children ?? <p className="alert-map-note">Loading map…</p>}
      </div>
    </div>
  )
}

export function AlertAreaMap(props) {
  const fallback = (retry, attempts) => (
    <AlertMapSkeleton>
      <div className="chunk-error chunk-error--overlay" role="alert">
        <p className="chunk-error-text">The map couldn't load.</p>
        <div className="chunk-error-actions">
          <RetryButton retry={retry} attempts={attempts} />
          <button type="button" className="chunk-error-btn chunk-error-btn--secondary" onClick={props.onClose}>Close</button>
        </div>
      </div>
    </AlertMapSkeleton>
  )
  return (
    <ChunkBoundary fallback={fallback} onRetry={freshImpl}>
      <Suspense fallback={<AlertMapSkeleton />}>
        <AlertAreaMapImpl {...props} />
      </Suspense>
    </ChunkBoundary>
  )
}
