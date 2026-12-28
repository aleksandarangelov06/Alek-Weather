import { Activity, lazy, Suspense, useEffect, useRef, useState } from 'react'
import { loadStormCenter, preloadStormCenter } from './stormCenterChunk'
import { ChunkBoundary, RetryButton } from './ChunkBoundary'
import { StormBar } from './storm/StormBar'
import { StormIntro } from './storm/StormIntro'
import { stormIntroDue } from './storm/stormIntroOnce'
import { StormSign } from './storm/StormSign'
import { STORM_BOLT } from './stormBolt'
import { useGrow, useLanded } from '../hooks/useGrow'
import { stormUrgency } from '../utils/stormCenter'
import './StormSheet.css'

const makeImpl = () => lazy(() => loadStormCenter().then((m) => ({ default: m.StormCenterPage })))
let StormCenterImpl = makeImpl()
// A lazy component remembers a rejection forever, so a retry needs a new one.
const freshImpl = () => { StormCenterImpl = makeImpl() }

const URGENCY_WORDS = { ahead: 'storm ahead', steady: 'snow storm under way', glow: 'storm nearby', pulse: 'storm now', flash: 'dangerous storm now' }

const stormWords = (event) =>
  `Storm Center: ${event.label}, ${URGENCY_WORDS[stormUrgency(event)]}, ${event.level.label.toLowerCase()} risk`

/** The storm card's stand-in once the page has scrolled: the end segment of the header's reading pill.
    Just the storm's sign, in its color: the whole mark is too busy this small. */
export function StormDockButton({ event, tint, onOpen }) {
  return (
    <button
      type="button"
      className="header-now-tail"
      style={{ '--sc-tint': tint ?? event.level.color }}
      onPointerDown={preloadStormCenter}
      onClick={onOpen}
      aria-label={stormWords(event)}
    >
      {!event.sign || event.sign === 'thunder' ? (
        // The mark's own bolt is thin and sharp for its 10px: here it's the weather icon's.
        <svg className="header-now-sign" viewBox="8.95 13.55 14 14" fill="currentColor" aria-hidden="true">
          <path d={STORM_BOLT} />
        </svg>
      ) : <StormSign kind={event.sign} className="header-now-sign" />}
    </button>
  )
}

// The bar is clear over the sky and mists over once the page slides under it; its crawl takes
// over from the headline when that has gone under too.
function trackBar(e) {
  const scroll = e.currentTarget
  const sheet = scroll.parentElement
  const head = scroll.querySelector('.sc-hero h2')?.getBoundingClientRect()
  const under = !!head && head.bottom <= sheet.querySelector('.sc-sheet-bar').getBoundingClientRect().bottom + 8
  sheet.toggleAttribute('data-scrolled', scroll.scrollTop > 8)
  sheet.toggleAttribute('data-crawl', under)
}

// Tells the opening there's something under it to show, when that's the error.
function Shown({ onShown }) {
  useEffect(() => { onShown() }, [onShown])
  return null
}

export function StormSheet({ tint, closing = false, onClose, ...pageProps }) {
  const ref = useRef(null)
  useGrow(ref, closing)
  const landed = useLanded(ref)
  const [crawlSlot, setCrawlSlot] = useState(null)
  const [intro, setIntro] = useState(() => stormIntroDue({ animate: pageProps.weatherAnimations }))
  const [shown, setShown] = useState(false)
  const [markShown] = useState(() => () => setShown(true))
  const fallback = (retry, attempts) => (
    <div className="chunk-error chunk-error--page sc-sheet-error" role="alert">
      <Shown onShown={markShown} />
      <p className="chunk-error-text">The Storm Center couldn&apos;t load.</p>
      <div className="chunk-error-actions">
        <RetryButton retry={retry} attempts={attempts} />
        <button type="button" className="chunk-error-btn" onClick={onClose}>Close</button>
      </div>
    </div>
  )
  return (
    <div ref={ref} className={`sc-sheet${closing ? ' closing' : ''}`} role="dialog" aria-modal="true" aria-label="Storm Center">
      <StormBar place={pageProps.location.name} updated={pageProps.lastUpdated} crawlRef={setCrawlSlot} onClose={onClose} />
      <div className="sc-sheet-scroll" onScroll={trackBar}>
        <ChunkBoundary fallback={fallback} onRetry={freshImpl}>
          <Suspense fallback={null}>
            {/* Made in small steps as the sheet opens, and shown once it has landed. */}
            <Activity mode={landed ? 'visible' : 'hidden'}>
              <StormCenterImpl {...pageProps} crawlSlot={crawlSlot} onShown={markShown} mobile active />
            </Activity>
          </Suspense>
        </ChunkBoundary>
      </div>
      {intro && <StormIntro tint={tint} sign={pageProps.stormSign} label={pageProps.stormLabel} ready={shown} onDone={() => setIntro(false)} />}
    </div>
  )
}
