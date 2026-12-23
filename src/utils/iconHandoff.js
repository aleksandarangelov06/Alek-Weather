// How the loading icon becomes the forecast's own, in the current card: it flies there, or
// that one pops in where it sits, from half size with a small overshoot. Used by the launch
// screen (useBootScreen.js) and by LoadingScreen, which share one layout.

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

const FLY_MS = 600 // a little longer than the page takes to come in, so it lands on something still
const SWAP_MS = 160
const FLY_EASE = 'cubic-bezier(0.3, 0, 0.15, 1)'

const LAUNCH_HOLD_MS = 140 // the launch screen is mostly gone before its icon sets off
const LAUNCH_ICON = 136, LAUNCH_BLOCK = 242 // the icon, and the icon with the text under it (.loading-cycle)

// The falling drops and turning rays inside an icon, so a copy can carry on mid-motion.
const motions = (el) => el.getAnimations?.({ subtree: true }).filter((a) => a.animationName) ?? []
const motionTimes = (el) => motions(el).map((a) => a.currentTime)
function resumeMotion(el, times) {
  const list = motions(el)
  if (list.length === times.length) list.forEach((a, i) => { a.currentTime = times[i] })
}

// A copy of the icon `el`, fixed where `rect` is. Same classes as the loading screen, so the
// line glyphs keep its colours over the sky.
function makeGhost(el, rect) {
  const ghost = document.createElement('div')
  ghost.className = 'loading-cycle loading-ghost'
  ghost.setAttribute('aria-hidden', 'true')
  Object.assign(ghost.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` })
  const live = document.createElement('div')
  live.className = 'loading-cycle-ghost-icon'
  live.appendChild(el.cloneNode(true))
  ghost.appendChild(live)
  return { ghost, live }
}

/**
 * LoadingScreen is going. With `fly`, its icon is the forecast's own, so it travels to its
 * place in the current card and becomes the one there. Otherwise, or with nowhere to go, it
 * fades where it was while the forecast's icon pops in. A copy does the moving: the original
 * leaves with the screen. Call while that's still in the page (a layout effect's cleanup).
 */
export function handOffLoadingIcon(el, { fly = false } = {}) {
  const screen = el?.closest('.loading-cycle')
  const parent = screen?.parentElement
  if (!parent || typeof el.animate !== 'function') return
  const rect = el.getBoundingClientRect()
  if (!rect.width) return

  const times = motionTimes(el)
  const { ghost, live } = makeGhost(el, rect)

  // After the commit, once the forecast is in the page.
  queueMicrotask(() => {
    if (screen.isConnected || !parent.isConnected) return // still loading after all
    parent.appendChild(ghost)
    resumeMotion(live, times)
    // A transformed ancestor would move a fixed box: put it back where the icon was.
    const at = ghost.getBoundingClientRect()
    if (Math.abs(at.left - rect.left) > 0.5 || Math.abs(at.top - rect.top) > 0.5) {
      ghost.style.left = `${rect.left * 2 - at.left}px`
      ghost.style.top = `${rect.top * 2 - at.top}px`
    }
    if (fly && !reducedMotion() && flyToHero(ghost, rect)) return
    fadeOut(ghost).finished.catch(() => {}).finally(() => ghost.remove())
  })
}

/**
 * The launch screen `boot` is lifting. The forecast's icon starts where the launch screen's
 * was, under it, then travels to its place in the current card. Returns how long that takes
 * in ms: 0 with no forecast on screen, when the page just comes in.
 */
export function flyLaunchIcon(boot) {
  const icon = document.querySelector(HERO_ICON)
  const parent = icon?.closest('.main-content')
  if (!parent || typeof icon.animate !== 'function' || reducedMotion()) return 0
  const page = boot.getBoundingClientRect()
  const from = {
    left: page.left + (page.width - LAUNCH_ICON) / 2,
    top: page.top + (page.height - LAUNCH_BLOCK) / 2,
    width: LAUNCH_ICON,
    height: LAUNCH_ICON,
  }
  const { ghost, live } = makeGhost(icon, from)
  parent.appendChild(ghost)
  resumeMotion(live, motionTimes(icon))
  if (flyToHero(ghost, from, LAUNCH_HOLD_MS)) return LAUNCH_HOLD_MS + FLY_MS
  ghost.remove()
  popHeroIcon()
  return 0
}

function fadeOut(ghost) {
  popHeroIcon()
  return ghost.animate(
    [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: reducedMotion() ? 'none' : 'scale(0.9)' },
    ],
    { duration: GHOST_MS, easing: GHOST_EASE, fill: 'forwards' },
  )
}

// False when the forecast's icon isn't on screen to fly to.
function flyToHero(ghost, from, delay = 0) {
  const icon = document.querySelector(HERO_ICON)
  const to = icon?.getBoundingClientRect()
  if (!to?.width || to.bottom <= 0 || to.top >= window.innerHeight) return false
  // The page is still sliding in: aim for where the icon comes to rest, not where it is now.
  const page = icon.closest('.weather-left, .weather-right')
  const slide = page ? new DOMMatrix(getComputedStyle(page).transform) : new DOMMatrix()
  const x = to.left - slide.m41 + to.width / 2 - (from.left + from.width / 2)
  const y = to.top - slide.m42 + to.height / 2 - (from.top + from.height / 2)

  const hidden = icon.animate([{ opacity: 0 }, { opacity: 0 }], { duration: delay + FLY_MS, fill: 'forwards' })
  const flight = ghost.animate(
    [{ transform: 'none' }, { transform: `translate(${x}px, ${y}px) scale(${to.width / from.width})` }],
    { duration: FLY_MS, delay, easing: FLY_EASE, fill: 'both' },
  )
  flight.finished.then(() => land(ghost, icon), () => {}).finally(() => { hidden.cancel(); ghost.remove() })
  return true
}

// The forecast's icon takes over from the one that flew in, exactly where that is.
function land(ghost, icon) {
  if (!icon.isConnected) return
  const flown = ghost.querySelector('svg')
  const [a, b] = [flown.getBoundingClientRect(), icon.getBoundingClientRect()]
  const x = a.left + a.width / 2 - (b.left + b.width / 2)
  const y = a.top + a.height / 2 - (b.top + b.height / 2)
  // Something above it may have changed the page's height meanwhile: glide the rest, don't jump.
  if (Math.hypot(x, y) > 0.5) {
    icon.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(0.2, 0, 0, 1)' })
  }
  // The radar or a station can change what the first word on the weather was.
  if (flown.getAttribute('class') === icon.getAttribute('class')) resumeMotion(icon, motionTimes(flown))
  else icon.animate([{ opacity: 0 }, { opacity: 1 }], { duration: SWAP_MS })
}
