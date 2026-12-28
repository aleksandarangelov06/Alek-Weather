import { createElement, lazy, Suspense, useState } from 'react'
import { loadAlertMap, loadedAlertMap } from './alertMapChunk'
import { ChunkBoundary, RetryButton } from './ChunkBoundary'

const makeImpl = () => lazy(() => loadAlertMap().then(m => ({ default: m.AlertAreaMap })))
let AlertAreaMapImpl = makeImpl()
// A lazy component remembers a rejection forever, so a retry needs a new one.
const freshImpl = () => { AlertAreaMapImpl = makeImpl() }

function AlertMapSkeleton({ children }) {
  return (
    <div className={`alert-map-overlay${children ? '' : ' alert-map-overlay--loading'}`} aria-hidden={children ? undefined : 'true'}>
      <div className="alert-map" />
      {children ?? <div className="alert-map-glass alert-map-plate"><p>Loading map…</p></div>}
    </div>
  )
}

export function AlertAreaMap(props) {
  const [here] = useState(() => ({ Map: loadedAlertMap() }))
  if (here.Map) return createElement(here.Map, props)
  const fallback = (retry, attempts) => (
    <AlertMapSkeleton>
      <div className="chunk-error chunk-error--overlay" role="alert">
        <p className="chunk-error-text">The map couldn't load.</p>
        <div className="chunk-error-actions">
          <RetryButton retry={retry} attempts={attempts} />
          <button type="button" className="chunk-error-btn" onClick={props.onClose}>Close</button>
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
