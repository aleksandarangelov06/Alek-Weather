import { useRef } from 'react'

// Taps further apart than this start the count again.
const TAP_GAP_MS = 600
// How big each tap in a row pops it.
const POP = [1.1, 1.17, 1.26]

// A quick squash, a pop past full size and a small settle. A new tap starts it over.
function pop(el, size) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  el.getAnimations?.().forEach((a) => a.cancel())
  el.animate?.([
    { transform: 'scale(1)', easing: 'ease-out' },
    { transform: 'scale(0.92)', offset: 0.16, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
    { transform: `scale(${size})`, offset: 0.46, easing: 'ease-in-out' },
    { transform: 'scale(0.97)', offset: 0.74, easing: 'ease-in-out' },
    { transform: 'scale(1)' },
  ], { duration: 420 })
}

/** The Alek Studios mark. It pops when tapped, and three quick taps open the testing mode (utils/testMode.js). */
export function StudioMark({ className, onSecret }) {
  const taps = useRef({ n: 0, at: 0 })
  const tap = (e) => {
    const now = Date.now()
    const n = now - taps.current.at < TAP_GAP_MS ? taps.current.n + 1 : 1
    taps.current = { n: n === 3 ? 0 : n, at: now }
    pop(e.currentTarget, POP[n - 1])
    if (n === 3) onSecret?.()
  }
  return <span className={`studio-mark ${className}`} onClick={tap}>Alek Studios&#8482;</span>
}
