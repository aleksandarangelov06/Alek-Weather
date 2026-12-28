// How the loading icon becomes the forecast's own, in the current card: it flies there, or
// that one pops in where it sits, from half size with a small overshoot. Used by the launch
// screen (useBootScreen.js) and by LoadingScreen, which share one layout.

import { launchClock } from './bootStage'
import { SWAP_MS, sharesCloud } from './iconSwap'

const POP_MS = 450
const POP_DELAY_MS = 60     // a beat into the launch screen's fade, so the pop is seen
const POP_EASE = 'cubic-bezier(0.34, 1.56, 0.64, 1)' // overshoots a touch, then settles
const GHOST_MS = 200
const YIELD_MS = 120
const GHOST_EASE = 'cubic-bezier(0.4, 0, 1, 1)'
const HERO_ICON = '.current-card .current-icon > svg'
const HEADER_ICONS = '.header-now-icon' // its copies, which take over once the page scrolls (useHeaderDock.js)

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
const FLY_EASE = 'cubic-bezier(0.3, 0, 0.15, 1)'
const BEND_MIN_MS = 300
const BEND_EASE = 'cubic-bezier(0.3, 0, 0.3, 1)'
const ARRIVE_EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
const TURN_MS = 140 // the old icon's share of SWAP_MS, when it has to go before the new one comes

const WORDS_MS = 120
const LAUNCH_HOLD_MS = 200 // a browser's launch screen is mostly gone before its icon sets off
const LAUNCH_ICON = 136, LAUNCH_BLOCK = 242 // the icon, and the icon with the text under it (.loading-cycle)

let launchClearing = null // while the APK's launch screen fades: a promise of it having gone

// The falling drops and turning rays inside an icon, so a copy can carry on mid-motion.
const motions = (el) => el.getAnimations?.({ subtree: true }).filter((a) => a.animationName) ?? []
const motionTimes = (el) => motions(el).map((a) => a.currentTime)
function resumeMotion(el, times) {
  const list = motions(el)
  if (list.length === times.length) list.forEach((a, i) => { a.currentTime = times[i] })
}

/** Puts an icon's motion where the native launch screen's is, so one fades into the other in step. */
export function joinLaunchMotion(el) {
  const clock = el ? launchClock() : null
  if (clock === null) return false
  for (const a of motions(el)) a.currentTime = clock
  return true
}

// A copy of the icon `el`, for `settle` to put where `rect` is. Same classes as the loading
// screen, so the line glyphs keep its colours over the sky.
function makeGhost(el, rect) {
  const ghost = document.createElement('div')
  ghost.className = 'loading-cycle loading-ghost'
  ghost.setAttribute('aria-hidden', 'true')
  Object.assign(ghost.style, { left: '0px', top: '0px', width: `${rect.width}px`, height: `${rect.height}px` })
  const live = document.createElement('div')
  live.className = 'loading-cycle-ghost-icon'
  live.appendChild(el.cloneNode(true))
  ghost.appendChild(live)
  return { ghost, live }
}

// Puts the copy in the page, over `rect` on the screen. It's part of the page, so it scrolls
// with it and its place in the current card stays where it was headed.
function settle(ghost, parent, rect) {
  if (ghost.parentElement !== parent) parent.appendChild(ghost)
  Object.assign(ghost.style, { left: '0px', top: '0px' })
  const at = ghost.getBoundingClientRect()
  ghost.style.left = `${rect.left - at.left}px`
  ghost.style.top = `${rect.top - at.top}px`
}

/**
 * LoadingScreen is going. With `fly`, its icon is the forecast's own, so it travels to its
 * place in the current card and becomes the one there. Otherwise, or with nowhere to go, it
 * fades where it was while the forecast's icon pops in. A copy does the moving: the original
 * leaves with the screen. Call while that's still in the page (a layout effect's cleanup).
 */
export function handOffLoadingIcon(el, { fly = false } = {}) {
  // Still under the launch screen, whose own icon is about to fly there: one is enough.
  if (document.documentElement.dataset.boot === 'cover') return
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
    settle(ghost, parent, rect)
    resumeMotion(live, times)
    // The launch screen's icon may still be fading over this one: it waits in place for that.
    if (fly && !reducedMotion() && flyToHero(ghost, rect, { gone: launchClearing })) return
    fadeOut(ghost).finished.catch(() => {}).finally(() => ghost.remove())
  })
}

/** LoadingScreen is going: its words fade out where they were, as the forecast comes in. Call as above. */
export function handOffLoadingWords(screen) {
  if (document.documentElement.dataset.boot === 'cover') return
  const parent = screen?.parentElement
  if (!parent || typeof screen.animate !== 'function') return
  const ghosts = [...screen.querySelectorAll('.loading-cycle-text, .loading-cycle-studio')].map((el) => {
    const rect = el.getBoundingClientRect()
    const { ghost } = makeGhost(el, rect)
    ghost.classList.add('loading-ghost--words')
    return [ghost, rect]
  })
  queueMicrotask(() => {
    if (screen.isConnected || !parent.isConnected) return // still loading after all
    for (const [ghost, rect] of ghosts) {
      settle(ghost, parent, rect)
      ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: WORDS_MS, easing: 'ease-out', fill: 'forwards' })
        .finished.catch(() => {}).finally(() => ghost.remove())
    }
  })
}

/**
 * The launch screen `boot` is lifting. The forecast's icon starts where the launch screen's
 * was, under it, then travels to its place in the current card, once `gone` (a promise) says
 * the launch screen has cleared, or shortly when there's none. Resolves when it has landed:
 * at once with no forecast on screen, when the page just comes in.
 */
export async function flyLaunchIcon(boot, gone = null) {
  launchClearing = gone
  gone?.then(() => { launchClearing = null })
  const icon = document.querySelector(HERO_ICON)
  const parent = icon?.closest('.main-content')
  if (!parent || typeof icon.animate !== 'function' || reducedMotion()) return
  const page = boot.getBoundingClientRect()
  const from = {
    left: page.left + (page.width - LAUNCH_ICON) / 2,
    top: page.top + (page.height - LAUNCH_BLOCK) / 2,
    width: LAUNCH_ICON,
    height: LAUNCH_ICON,
  }
  const { ghost, live } = makeGhost(icon, from)
  settle(ghost, parent, from)
  if (!joinLaunchMotion(live)) resumeMotion(live, motionTimes(icon))
  const flight = flyToHero(ghost, from, gone ? { gone } : { delay: LAUNCH_HOLD_MS })
  if (flight) return flight
  ghost.remove()
  popHeroIcon()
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

/**
 * Holds every other icon still, and whatever else on the page moves without end, so the one
 * that's flying gets every frame. Returns what sets them going again.
 */
function calmPage(ghost) {
  const others = (document.getAnimations?.() ?? []).filter((a) => a.playState === 'running'
    && a.animationName && a.effect?.getTiming().iterations === Infinity && !ghost.contains(a.effect.target))
  others.forEach((a) => a.pause())
  return () => others.forEach((a) => { if (a.playState === 'paused') a.play() })
}

const iconId = (svg) => /weather-icon(?:-line)?--(\w+)/.exec(svg.getAttribute('class') ?? '')?.[1]

// Resolves when it has landed; null when the forecast's icon isn't on screen to fly to.
function flyToHero(ghost, from, { delay = 0, gone = null } = {}) {
  const icon = document.querySelector(HERO_ICON)
  const to = icon?.getBoundingClientRect()
  if (!to?.width || to.bottom <= 0 || to.top >= window.innerHeight) return null
  const page = icon.closest('.weather-left, .weather-right')
  // What the ghost is placed in, to tell how far the page has scrolled since it set off.
  const groundAt = () => (ghost.offsetParent ?? document.documentElement).getBoundingClientRect()
  let ground0 = groundAt()
  // The page is still sliding in: aim for where the icon comes to rest, not where it is now.
  const aim = (rect) => {
    const slide = page ? new DOMMatrix(getComputedStyle(page).transform) : new DOMMatrix()
    const now = groundAt()
    return {
      x: rect.left - slide.m41 + rect.width / 2 - (from.left + from.width / 2) - (now.left - ground0.left),
      y: rect.top - slide.m42 + rect.height / 2 - (from.top + from.height / 2) - (now.top - ground0.top),
    }
  }
  const path = ({ x, y }) => [{ transform: 'none' }, { transform: `translate(${x}px, ${y}px) scale(${to.width / from.width})` }]
  let goal = aim(to)

  // Its box, not the icon: that can be swapped for another while this one is in the air.
  // Not by opacity: the header's scroll effect (useHeaderDock.js) sets that on the same box, again
  // as the page settles, and the newer animation wins. The icon showed under the one flying in.
  const copies = [...document.querySelectorAll(HEADER_ICONS)]
  const hidden = [icon.parentElement, ...copies].map((el) => (
    el.animate([{ visibility: 'hidden' }, { visibility: 'hidden' }], { duration: delay + FLY_MS, fill: 'forwards' })))
  const flight = ghost.animate(
    path(goal),
    { duration: FLY_MS, delay, easing: FLY_EASE, fill: 'both' },
  )
  // An alert arriving meanwhile pushes the forecast down: bend toward the icon's new place.
  let bend = null
  let start = goal // where the flight itself is headed
  let waiting = !!gone
  const follow = () => {
    if (waiting) return
    const rect = document.querySelector(HERO_ICON)?.getBoundingClientRect()
    if (!rect?.width) return
    const now = aim(rect)
    if (Math.hypot(now.x - goal.x, now.y - goal.y) <= 0.5) return
    const flown = (flight.currentTime ?? 0) - delay
    goal = now
    if (flown <= 0) { // not off yet
      start = goal
      flight.effect.setKeyframes(path(goal))
      return
    }
    // `translate` adds to the flight's own transform, unscaled.
    bend = ghost.animate(
      [{ translate: `${goal.x - start.x}px ${goal.y - start.y}px` }],
      { duration: Math.max(BEND_MIN_MS, FLY_MS - flown), easing: BEND_EASE, fill: 'forwards' },
    )
  }
  const watch = page && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(follow) : null
  watch?.observe(page)
  const resume = calmPage(ghost)
  // Scrolled far enough that the header's copy has taken over from the card's icon: there's
  // nothing to land on, so this one gives way to that copy.
  let frame = 0
  let done
  const look = () => {
    frame = 0
    if (waiting) return
    const box = document.querySelector(HERO_ICON)?.parentElement
    if (box && getComputedStyle(box).opacity === '0') done(true)
  }
  const onScroll = () => { if (!frame) frame = requestAnimationFrame(look) }
  const giveWay = new Promise((resolve) => {
    done = resolve
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    flight.finished.catch(() => {}).then(() => bend?.finished).catch(() => {}).then(() => {
      document.removeEventListener('scroll', onScroll, { capture: true })
      look()
      done(false)
    })
  })
  // Until the launch screen has gone, its icon is over this one and doesn't scroll: this one
  // stays right under it, whatever the page does, and joins the page as it sets off.
  if (gone) {
    flight.pause()
    ghost.style.position = 'fixed'
    settle(ghost, ghost.parentElement, from)
    gone.then(() => {
      ghost.style.position = ''
      settle(ghost, ghost.parentElement, from)
      ground0 = groundAt()
      waiting = false
      follow()
      onScroll()
      flight.play()
    })
  }
  return giveWay.then((gaveWay) => {
    watch?.disconnect()
    resume()
    const leaving = gaveWay ? yieldTo(ghost, copies) : land(ghost, document.querySelector(HERO_ICON))
    hidden.forEach((a) => a.cancel())
    if (leaving) leaving.finished.catch(() => {}).finally(() => ghost.remove())
    else ghost.remove()
  })
}

// The flown icon fades out as the header's copy fades in.
function yieldTo(ghost, copies) {
  for (const el of copies) {
    el.firstElementChild?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: GHOST_MS, easing: 'ease-out' })
  }
  return ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: YIELD_MS, easing: 'ease-out', fill: 'forwards' })
}

// The forecast's icon takes over from the one that flew in, exactly where that is. Returns the
// flown one's fade when the weather has changed meanwhile, and it's a different icon.
function land(ghost, icon) {
  if (!icon) return null
  const flown = ghost.querySelector('svg')
  const [a, b] = [flown.getBoundingClientRect(), icon.getBoundingClientRect()]
  const x = a.left + a.width / 2 - (b.left + b.width / 2)
  const y = a.top + a.height / 2 - (b.top + b.height / 2)
  // Something above it may have changed the page's height meanwhile: glide the rest, don't jump.
  const glide = Math.hypot(x, y) > 0.5
  if (glide) {
    icon.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(0.2, 0, 0, 1)' })
  }
  // One it was changing from, out of sight in its box until now, would show as a second icon.
  const leaving = icon.parentElement.querySelector('.icon-leaving')
  if (leaving) leaving.style.visibility = 'hidden'
  const [from, to] = [iconId(flown), iconId(icon)]
  if (from === to) {
    resumeMotion(icon, motionTimes(flown))
    return null
  }
  // The same cloud stays put while the old drops fade off the new ones, in step where they match.
  if (sharesCloud(from, to)) {
    resumeMotion(icon, motionTimes(flown))
    return flown.animate([{ opacity: 1 }, { opacity: 0 }], { duration: SWAP_MS, easing: 'ease-in-out', fill: 'forwards' })
  }
  // Two different shapes take turns: one over the other looks like the icon doubled.
  icon.animate([{ opacity: 0, scale: 0.86 }, { opacity: 1, scale: 1 }],
    { duration: SWAP_MS - TURN_MS, delay: TURN_MS, easing: ARRIVE_EASE, fill: 'backwards' })
  return flown.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.86 }], { duration: TURN_MS, easing: GHOST_EASE, fill: 'forwards' })
}
