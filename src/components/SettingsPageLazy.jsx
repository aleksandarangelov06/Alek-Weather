import { lazy, Suspense, useState } from 'react'
import { loadedSettingsPage, loadSettingsPage } from './settingsChunk'
import { ChunkBoundary, RetryButton } from './ChunkBoundary'

const makeImpl = () => lazy(() => loadSettingsPage().then(m => ({ default: m.SettingsPage })))
let SettingsPageImpl = makeImpl()
// A lazy component remembers a rejection forever, so a retry needs a new one.
const freshImpl = () => { SettingsPageImpl = makeImpl() }

export function SettingsPage(props) {
  // Already in: no empty first step, which showed as a flash before the page grew in.
  const [Ready] = useState(loadedSettingsPage)
  const close = props.onDismiss ?? props.onBack
  const fallback = (retry, attempts) => (
    <div className="chunk-error chunk-error--page" role="alert">
      <p className="chunk-error-text">Settings couldn't load.</p>
      <div className="chunk-error-actions">
        <RetryButton retry={retry} attempts={attempts} />
        {close && <button type="button" className="chunk-error-btn" onClick={close}>Close</button>}
      </div>
    </div>
  )
  if (Ready) return <Ready {...props} />
  return (
    <ChunkBoundary fallback={fallback} onRetry={freshImpl}>
      <Suspense fallback={null}>
        <SettingsPageImpl {...props} />
      </Suspense>
    </ChunkBoundary>
  )
}
