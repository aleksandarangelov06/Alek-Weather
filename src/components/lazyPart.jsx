import { lazy, Suspense, useState } from 'react'
import { ChunkBoundary, RetryButton } from './ChunkBoundary'

const parts = []

/**
 * A component the first screen can do without, kept out of the startup code so the app
 * opens sooner (see startupParts.js). It loads the first time it renders, or earlier
 * through preloadParts(), which App calls once the boot screen is gone. Once in, it
 * renders straight away with no Suspense step.
 *
 * @param load   () => import('./Module')
 * @param name   the module's export to render
 * @param placeholder a min-height in px to hold while it loads (a card in the stack), or
 *   0 for nothing (an overlay, which opens after it's in anyway)
 */
export function lazyPart(load, name, { placeholder = 0, label = 'This part' } = {}) {
  let promise = null
  let Loaded = null
  const preload = () => {
    promise ??= load()
      .then((m) => (Loaded = m[name]))
      .catch((e) => { promise = null; throw e })
    return promise
  }
  const makeImpl = () => lazy(() => preload().then((C) => ({ default: C })))
  let Impl = makeImpl()
  // A lazy component remembers a rejection forever, so a retry needs a new one.
  const fresh = () => { Impl = makeImpl() }
  parts.push(preload)

  const hold = placeholder ? <div className="card lazy-part-hold" style={{ minHeight: placeholder }} aria-hidden="true" /> : null
  const failed = (retry, attempts) => (
    <div className="chunk-error" role="alert">
      <p className="chunk-error-text">{label} couldn't load.</p>
      <RetryButton retry={retry} attempts={attempts} />
    </div>
  )

  function Part(props) {
    const [Ready] = useState(() => Loaded)
    if (Ready) return <Ready {...props} />
    return (
      <ChunkBoundary fallback={failed} onRetry={fresh}>
        <Suspense fallback={hold}>
          <Impl {...props} />
        </Suspense>
      </ChunkBoundary>
    )
  }
  Part.displayName = `Lazy(${name})`
  return Part
}

/** Fetches every lazy part ahead of need, so none waits when first opened. */
export function preloadParts() {
  for (const preload of parts) preload().catch(() => { /* retried when it renders */ })
}
