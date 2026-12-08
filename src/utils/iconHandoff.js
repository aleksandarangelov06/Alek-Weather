// The forecast's own icon pops in where it sits in the current card as the loading glyph
// goes: from half size with a small overshoot, quick enough to read as one beat. Used by
// the launch screen (App.jsx) and by LoadingScreen.

const POP_MS = 450
const POP_DELAY_MS = 60     // a beat into the launch screen's fade, so the pop is seen
const POP_EASE = 'cubic-bezier(0.34, 1.56, 0.64, 1)' // overshoots a touch, then settles
const GHOST_MS = 200
const GHOST_EASE = 'cubic-bezier(0.4, 0, 1, 1)'
const HERO_ICON = '.current-card .current-icon > svg'

function reducedMotion() {
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

/**
 * Pops the current card's icon in, in place. Returns whether it did: not with reduced
 * motion, or with no forecast icon on screen.
 */
export function popHeroIcon() {
  if (reducedMotion()) return false
  const icon = document.querySelector(HERO_ICON)
  if (!icon || typeof icon.animate !== 'function') return false
  const at = icon.getBoundingClientRect()
  if (!at.width || !at.height || at.bottom <= 0 || at.top >= window.innerHeight) return false
  icon.animate(
    [
      { transformOrigin: '50% 50%', transform: 'scale(0.5)', opacity: 0 },
      { transformOrigin: '50% 50%', transform: 'none', opacity: 1 },
    ],
    { duration: POP_MS, delay: POP_DELAY_MS, easing: POP_EASE, fill: 'backwards' },
  )
  return true
}

/**
 * LoadingScreen is going: keeps its cycling stage on screen a moment longer, fading where
 * it was, while the forecast's icon pops in. Call while the stage is still in the page
 * (a layout effect's cleanup), so it never leaves the screen.
 */
export function handOffLoadingStage(stage) {
  const host = stage?.parentElement
  const screen = host?.closest('.loading-cycle')
  const parent = screen?.parentElement
  if (!parent) return false
  const rect = stage.getBoundingClientRect()
  if (!rect.width || typeof stage.animate !== 'function') return false

  // Same classes as the loading screen, so the line glyphs keep its colours over the sky.
  const ghost = document.createElement('div')
  ghost.className = 'loading-cycle loading-ghost'
  ghost.setAttribute('aria-hidden', 'true')
  Object.assign(ghost.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` })
  parent.appendChild(ghost)
  ghost.appendChild(stage)
  // A transformed ancestor would move a fixed box: put it back where the stage was.
  const at = stage.getBoundingClientRect()
  if (Math.abs(at.left - rect.left) > 0.5 || Math.abs(at.top - rect.top) > 0.5) {
    ghost.style.left = `${rect.left * 2 - at.left}px`
    ghost.style.top = `${rect.top * 2 - at.top}px`
  }

  // After the commit, once the forecast is in the page.
  queueMicrotask(() => {
    popHeroIcon()
    const still = reducedMotion()
    const fade = ghost.animate(
      [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: still ? 'none' : 'scale(0.9)' },
      ],
      { duration: GHOST_MS, easing: GHOST_EASE, fill: 'forwards' },
    )
    fade.finished.catch(() => {}).finally(() => ghost.remove())
  })
  return true
}
