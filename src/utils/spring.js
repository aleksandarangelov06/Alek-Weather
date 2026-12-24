// The app's springs: a move that passes its mark a little and settles, like something with
// weight. Each is a CSS easing and the time it takes, for transitions and element.animate.

const REST = 0.003 // near enough to still
const POINTS = 40

/**
 * How far a spring let go at 0 has come towards 1 after `t` seconds.
 * @param period  seconds a full swing would take: shorter is stiffer
 * @param damping under 1: lower bounces more
 */
export function springAt(t, { period, damping }) {
  const w = (2 * Math.PI) / period
  const wd = w * Math.sqrt(1 - damping * damping)
  return 1 - Math.exp(-damping * w * t) * (Math.cos(wd * t) + ((damping * w) / wd) * Math.sin(wd * t))
}

/** { ms, easing } for a spring. `fallback` is for a WebView too old for linear(). */
export function spring({ period, damping, fallback }) {
  const secs = (Math.log(1 / REST) * period) / (2 * Math.PI * damping)
  const ms = Math.round(secs * 1000)
  const curve = `linear(${Array.from({ length: POINTS + 1 }, (_, i) =>
    (i === POINTS ? 1 : springAt((i / POINTS) * secs, { period, damping })).toFixed(4)).join(', ')})`
  const known = typeof CSS !== 'undefined' && !!CSS.supports?.('transition-timing-function', curve)
  return { ms, easing: known ? curve : fallback }
}

/** Things under a finger: quick, with a clear bounce. */
export const SNAP = spring({ period: 0.3, damping: 0.38, fallback: 'cubic-bezier(0.34, 1.56, 0.64, 1)' })

/** Something poured: slower and heavier, past its mark once and back. */
export const POUR = spring({ period: 0.7, damping: 0.55, fallback: 'cubic-bezier(0.3, 1.3, 0.6, 1)' })
