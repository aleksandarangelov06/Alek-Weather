import { lazy, Suspense } from 'react'
import { loadSettingsPage } from './settingsChunk'
import { ChunkBoundary, RetryButton } from './ChunkBoundary'

const makeImpl = () => lazy(() => loadSettingsPage().then(m => ({ default: m.SettingsPage })))
let SettingsPageImpl = makeImpl()
// A lazy component remembers a rejection forever, so a retry needs a new one.
const freshImpl = () => { SettingsPageImpl = makeImpl() }

export function SettingsPage(props) {
  const close = props.onDismiss ?? props.onBack
  const fallback = (retry, attempts) => (
    <div className="chunk-error chunk-error--page" role="alert">
      <p className="chunk-error-text">Settings couldn't load.</p>
      <div className="chunk-error-actions">
        <RetryButton retry={retry} attempts={attempts} />
        {close && <button type="button" className="chunk-error-btn chunk-error-btn--secondary" onClick={close}>Close</button>}
      </div>
    </div>
  )
  return (
    <ChunkBoundary fallback={fallback} onRetry={freshImpl}>
      <Suspense fallback={null}>
        <SettingsPageImpl {...props} />
      </Suspense>
    </ChunkBoundary>
  )
}
