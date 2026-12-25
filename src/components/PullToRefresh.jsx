import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { haptic } from '../utils/haptics'
import './PullToRefresh.css'

// Pull the forecast down from the top of the page to refresh it, in the phone styles. The page
// follows the finger, a ring under the header fills, and letting go of a full ring refreshes:
// the ring spins until the new reading is in, then ticks.

const MAX_PX = 120       // the furthest the page goes, however long the pull
const EASE_PX = 160      // how soon it starts to resist
const READY_PX = 64      // far enough to refresh on letting go
const HOLD_PX = 60       // where it waits while refreshing
const BUSY_MIN_MS = 600  // a very quick refresh still shows
const DONE_MS = 550
const FAILED_MS = 1800
const SETTLE_MS = 320

const reach = (dy) => MAX_PX * (1 - Math.exp(-Math.max(0, dy) / EASE_PX))
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// What a pull can't start on: anything with a drag of its own, or lying over the page.
const NOT_FROM = '[aria-modal="true"], .leaflet-container, .radar-expanded, input, textarea, select'
const PAGE_PARTS = '.app-header, .app-grid'

function canPullFrom(target) {
  if (!(target instanceof Element) || target.closest(NOT_FROM)) return false
  // The left of two columns can scroll by itself: a pull there scrolls it back up first.
  if (target.closest('.weather-left')?.scrollTop > 0) return false
  // The sheets and pages over the forecast are the app's other children.
  const app = target.closest('.app')
  const part = target.closest('.app > *')
  return !!app && (!part || part.matches(PAGE_PARTS))
}

const atTop = () => window.scrollY <= 0 && !document.documentElement.classList.contains('scroll-lock')

/**
 * Goes in the header. `contentRef` is what moves down; `onRefresh` resolves true once the new
 * reading is up, false if it failed, and undefined if another load took over.
 */
export function PullToRefresh({ enabled, contentRef, onRefresh }) {
  const [phase, setPhase] = useState('idle')  // idle | pull | busy | done | failed
  const busy = useRef(false)
  const alive = useRef(true)
  const rootRef = useRef(null)
  const settleTimer = useRef(0)

  // Moves the page and the ring to `px`: with the finger, or easing there on its own.
  const place = (px, { ease = false } = {}) => {
    clearTimeout(settleTimer.current)
    const page = contentRef.current
    const ring = rootRef.current
    const share = Math.min(1, px / READY_PX)
    if (page) {
      page.style.transition = ease ? `transform ${SETTLE_MS}ms cubic-bezier(0.2, 0, 0, 1)` : 'none'
      page.style.transform = `translateY(${px}px)`
      // Nothing is left on the page at rest: a transform would hold its fixed parts in place.
      if (px === 0) {
        settleTimer.current = setTimeout(() => {
          page.style.transition = ''
          page.style.transform = ''
        }, ease ? SETTLE_MS : 0)
      }
    }
    if (ring) {
      ring.classList.toggle('ptr--ease', ease)
      ring.style.setProperty('--ptr-y', `${px / 2}px`)
      ring.style.setProperty('--ptr-share', share.toFixed(3))
    }
  }

  const refresh = useEffectEvent(async () => {
    busy.current = true
    setPhase('busy')
    place(HOLD_PX, { ease: true })
    const [ok] = await Promise.all([
      Promise.resolve(onRefresh()).catch(() => false),
      wait(BUSY_MIN_MS),
    ])
    if (alive.current && ok !== undefined) {
      setPhase(ok ? 'done' : 'failed')
      await wait(ok ? DONE_MS : FAILED_MS)
    }
    if (!alive.current) return
    place(0, { ease: true })
    // The tick or the words fade with the disc, before the ring takes their place again.
    await wait(SETTLE_MS)
    busy.current = false
    if (alive.current) setPhase('idle')
  })

  const release = useEffectEvent((px) => {
    if (px >= READY_PX) { refresh(); return }
    place(0, { ease: true })
    setPhase('idle')
  })
  const move = useEffectEvent((px) => place(px))

  useEffect(() => {
    alive.current = true
    const page = contentRef.current
    return () => {
      alive.current = false
      clearTimeout(settleTimer.current)
      if (page) { page.style.transition = ''; page.style.transform = '' }
    }
  }, [contentRef])

  useEffect(() => {
    if (!enabled) return
    let start = null      // where the finger went down, until it is clear which way it goes
    let pulling = false
    let px = 0
    let ready = false

    const onStart = (e) => {
      // A second finger: a pinch, not a pull.
      if (e.touches.length > 1) { cancel(); return }
      start = null
      if (busy.current || !atTop() || !canPullFrom(e.target)) return
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    }
    const onMove = (e) => {
      if (!start) return
      // A card has the finger (useCardArrange).
      if (e.defaultPrevented && !pulling) { start = null; return }
      const t = e.touches[0]
      const dy = t.clientY - start.y
      if (!pulling) {
        const dx = t.clientX - start.x
        if (dx === 0 && dy === 0) return
        // Sideways, up, or already scrolling: the browser's.
        if (dy <= Math.abs(dx) || !atTop() || !e.cancelable) { start = null; return }
        pulling = true
        ready = false
        start.y = t.clientY  // from here, so the page doesn't jump by the first few pixels
        setPhase('pull')
      }
      if (e.cancelable) e.preventDefault()
      px = reach(t.clientY - start.y)
      if ((px >= READY_PX) !== ready) {
        ready = !ready
        if (ready) haptic('tap')
      }
      move(px)
    }
    const finish = (at) => {
      start = null
      if (!pulling) return
      pulling = false
      release(at)
      px = 0
    }
    const onEnd = (e) => { if (!e.touches.length) finish(px) }
    const cancel = () => finish(0)

    document.addEventListener('touchstart', onStart, { passive: true })
    // Not passive: a pull has to keep the browser's own overscroll or reload from starting.
    document.addEventListener('touchmove', onMove, { passive: false })
    document.addEventListener('touchend', onEnd, { passive: true })
    document.addEventListener('touchcancel', cancel, { passive: true })
    return () => {
      document.removeEventListener('touchstart', onStart)
      document.removeEventListener('touchmove', onMove)
      document.removeEventListener('touchend', onEnd)
      document.removeEventListener('touchcancel', cancel)
      cancel()
    }
  }, [enabled])

  return (
    <div ref={rootRef} className={`ptr ptr--${phase}`}>
      {/* Wears the header buttons' own surface. */}
      <span className="header-icon-btn ptr-disc" aria-hidden="true">
        {phase === 'failed' ? <span className="ptr-text">Couldn't refresh</span>
          : phase === 'done' ? <Check className="ptr-check" size={20} />
          : (
            <svg className="ptr-ring" viewBox="0 0 24 24" width="20" height="20">
              <circle cx="12" cy="12" r="9" pathLength="100" />
              <g className="ptr-arrow"><path d="M17.8 11.4h6.4L21 15.6z" /></g>
            </svg>
          )}
      </span>
      <span className="ptr-status" role="status">
        {phase === 'busy' ? 'Refreshing' : phase === 'done' ? 'Forecast updated' : phase === 'failed' ? "Couldn't refresh" : ''}
      </span>
    </div>
  )
}
