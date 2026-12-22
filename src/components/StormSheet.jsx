import { lazy, Suspense, useEffect, useState } from 'react'
import { ChevronRight, CloudRain, Snowflake, TriangleAlert, Zap } from 'lucide-react'
import { loadStormCenter, preloadStormCenter } from './stormCenterChunk'
import { ChunkBoundary, RetryButton } from './ChunkBoundary'
import { StormBar } from './storm/StormBar'
import { StormIntro } from './storm/StormIntro'
import { stormIntroDue } from './storm/stormIntroOnce'
import { StormMark } from './storm/StormMark'
import { stormUrgency } from '../utils/stormCenter'
import './StormSheet.css'

const makeImpl = () => lazy(() => loadStormCenter().then((m) => ({ default: m.StormCenterPage })))
let StormCenterImpl = makeImpl()
// A lazy component remembers a rejection forever, so a retry needs a new one.
const freshImpl = () => { StormCenterImpl = makeImpl() }

const KIND_ICON = { extreme: TriangleAlert, storm: Zap, rain: CloudRain, snow: Snowflake }

const URGENCY_WORDS = { ahead: 'storm ahead', steady: 'snow storm under way', glow: 'storm nearby', pulse: 'storm now', flash: 'dangerous storm now' }

const stormWords = (event) =>
  `Storm Center: ${event.label}, ${URGENCY_WORDS[stormUrgency(event)]}, ${event.level.label.toLowerCase()} risk`

/** The phone's storm line, under the place and date. Only there while a storm is on or near. */
export function StormLine({ event, tint, onOpen }) {
  const Icon = KIND_ICON[event.kind] ?? Zap
  return (
    <button
      type="button"
      className="storm-line"
      style={{ '--sc-tint': tint ?? event.level.color }}
      onPointerDown={preloadStormCenter}
      onClick={onOpen}
      aria-label={stormWords(event)}
    >
      <Icon size={15} strokeWidth={2.2} className="storm-line-icon" aria-hidden="true" />
      <span className="storm-line-text">{event.label}</span>
      <ChevronRight size={15} className="storm-line-chevron" aria-hidden="true" />
    </button>
  )
}

/** The same way in once the page has scrolled: a round button beside the header's reading.
    Always the Storm Center's own mark, in the storm's color: a snowflake or rain cloud would repeat the weather icon next to it. */
export function StormDockButton({ event, tint, still = false, onOpen }) {
  const color = tint ?? event.level.color
  return (
    <button
      type="button"
      className="header-now-tail"
      style={{ '--sc-tint': color }}
      onPointerDown={preloadStormCenter}
      onClick={onOpen}
      aria-label={stormWords(event)}
    >
      <StormMark color={color} still={still} />
    </button>
  )
}

// The bar is clear over the sky and closes once the page slides under it; its crawl takes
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

export function StormSheet({ tint, onClose, ...pageProps }) {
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
        <button type="button" className="chunk-error-btn chunk-error-btn--secondary" onClick={onClose}>Close</button>
      </div>
    </div>
  )
  return (
    <div className="sc-sheet" role="dialog" aria-modal="true" aria-label="Storm Center">
      <StormBar tint={tint} still={!pageProps.weatherAnimations} crawlRef={setCrawlSlot} onClose={onClose} />
      <div className="sc-sheet-scroll" onScroll={trackBar}>
        <ChunkBoundary fallback={fallback} onRetry={freshImpl}>
          <Suspense fallback={null}>
            <StormCenterImpl {...pageProps} crawlSlot={crawlSlot} onShown={markShown} mobile active />
          </Suspense>
        </ChunkBoundary>
      </div>
      {intro && <StormIntro tint={tint} label={pageProps.stormLabel} ready={shown} onDone={() => setIntro(false)} />}
    </div>
  )
}
