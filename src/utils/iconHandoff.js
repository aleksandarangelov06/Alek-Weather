// The loading glyph hands off to the forecast's own icon: the icon starts where the
// glyph is, at its size, and glides up into its place in the current card while the
// glyph fades out around it. Used by the launch screen and by LoadingScreen.

const FLY_MS = 700
const FLY_EASE = 'cubic-bezier(0.2, 0, 0, 1)'
const GHOST_MS = 280
const GHOST_EASE = 'cubic-bezier(0.4, 0, 1, 1)'
const HERO_ICON = '.current-card .current-icon > svg'

// A slide's glyph sits 5% in from the stage's edges (index.html's .boot-slide, and
// BootArt.GLYPH_INSET_DP natively).
const GLYPH_INSET = 0.05
// The APK's native screen (BootOverlay): a 160dp stage, centred with the name below it,
// which puts the stage's centre this far above the screen's.
const NATIVE_STAGE = 160
const NATIVE_STAGE_ABOVE = 26

function reducedMotion() {
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

function glyphOf(stage) {
  const pad = stage.width * GLYPH_INSET
  return { left: stage.left + pad, top: stage.top + pad, width: stage.width - 2 * pad, height: stage.height - 2 * pad }
}

/** Where the launch screen's glyph is, in viewport pixels; null when there isn't one. */
export function bootGlyphRect() {
  if (document.documentElement.hasAttribute('data-native-boot')) {
    const half = NATIVE_STAGE / 2
    const cx = window.innerWidth / 2
    const cy = window.innerHeight / 2 - NATIVE_STAGE_ABOVE
    return glyphOf({ left: cx - half, top: cy - half, width: NATIVE_STAGE, height: NATIVE_STAGE })
  }
  const stage = document.querySelector('#boot .boot-stage')?.getBoundingClientRect()
  return stage?.width ? glyphOf(stage) : null
}

/**
 * Flies the current card's icon in from [from] (a viewport rect). Returns whether it did:
 * not with reduced motion, no forecast on screen, or nothing to move.
 */
export function flyHeroIcon(from) {
  if (!from || reducedMotion()) return false
  const icon = document.querySelector(HERO_ICON)
  if (!icon || typeof icon.animate !== 'function') return false
  const to = icon.getBoundingClientRect()
  if (!to.width || !to.height || to.bottom <= 0 || to.top >= window.innerHeight) return false
  const scale = Math.min(from.width / to.width, from.height / to.height)
  const dx = from.left + from.width / 2 - (to.left + to.width / 2)
  const dy = from.top + from.height / 2 - (to.top + to.height / 2)
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(scale - 1) < 0.02) return false
  icon.animate(
    [
      { transformOrigin: '50% 50%', transform: `translate(${dx}px, ${dy}px) scale(${scale})` },
      { transformOrigin: '50% 50%', transform: 'none' },
    ],
    { duration: FLY_MS, easing: FLY_EASE },
  )
  return true
}

/**
 * LoadingScreen is going: keeps its cycling stage on screen a moment longer, fading where
 * it was, while the forecast's icon flies out of it. Call while the stage is still in the
 * page (a layout effect's cleanup), so it never leaves the screen.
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
    flyHeroIcon(glyphOf(rect))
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
