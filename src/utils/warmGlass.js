// The first blur and soft shadow of the radar's controls freeze the screen for about 0.2 s, once
// per start of the app. This gets it over with early: the same glass is drawn once over the
// forecast, too faint to see, while nobody is touching the screen.

const AFTER_MS = 1500  // from when the radar card is ready
const STILL_MS = 700   // without a touch or a scroll
const DRAWN_MS = 120
const TOUCHES = ['pointerdown', 'pointermove', 'touchmove', 'scroll']

/** Calls `onDone` once it's drawn. Returns what calls it off. */
export function warmGlass(onDone) {
  let last = 0
  let timer = 0
  let frame = 0
  let glass = null
  const onTouch = () => { last = performance.now() }
  const opts = { passive: true, capture: true }
  const stop = () => {
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    glass?.remove()
    for (const type of TOUCHES) window.removeEventListener(type, onTouch, opts)
  }
  const tryNow = () => {
    // Nor with a page open: it may be on its way in or out.
    const busy = document.hidden || performance.now() - last < STILL_MS
      || !!history.state?.overlay || !!document.querySelector('.splash-bg')
    const app = document.querySelector('.app')
    if (busy || !app) { timer = setTimeout(tryNow, STILL_MS); return }
    glass = document.createElement('div')
    glass.className = 'radar-warm-glass'
    glass.setAttribute('aria-hidden', 'true')
    glass.append(document.createElement('i'), document.createElement('i'))
    app.append(glass)
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        timer = setTimeout(() => { stop(); onDone() }, DRAWN_MS)
      })
    })
  }
  for (const type of TOUCHES) window.addEventListener(type, onTouch, opts)
  timer = setTimeout(tryNow, AFTER_MS)
  return stop
}
