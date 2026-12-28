// Every page grows out of the card or button it was opened from and shrinks back into it (phone styles).
// The page is scaled and clipped to the card's box, and springs from there to the whole screen.
// Opened any other way, as from a notification, it keeps the plain fade.

import { syncCovered } from './coverForecast'
import { spring } from './spring'

const OPENERS = [
  '.daily-col', '.daily-row', '.detail-expand-tile', '.detail-row',
  '.rain-soon', '.brief-chip--open', '.alert-row', '.alert-pill', '.storm-card',
  '.app-header .header-icon-btn', '.settings-btn', '.header-now-tail', '.start-search', '.empty-state',
  '.settings-row', '.ss-locate', '.location-error-search', '.alert-map-btn', '.alert-page-map',
].join(',')

const TAP_FRESH_MS = 900
// Firm: it lands with next to no bounce.
const GROW = spring({ period: 0.42, damping: 0.86, fallback: 'cubic-bezier(0.2, 0.9, 0.2, 1)' })
// Slower than it grows and gentle to set off, so the eye can follow it back to its card.
const SHRINK = { duration: 480, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' }
// A map then fades into its small picture. A card's copy is swapped for the real one in a single
// frame instead: with both showing, the words are drawn twice, go bold, and seem to flash.
const HANDOFF_MS = 70
const CLOSE_MS = SHRINK.duration + HANDOFF_MS
// The longest a move waits for the phone to have drawn its first frame.
const WAIT_MS = 120
/** How long a closed page stays up for: all of that, and a moment for it to start. */
export const PAGE_OUT_MS = CLOSE_MS + WAIT_MS + 80
const FULL = { transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(0px 0px 0px 0px round 0px)' }

let tapped = null           // the card last tapped: { el, at }
const pages = new WeakMap() // page -> { card, anims, extras, under }
let movingUntil = 0

/** Whether a page is on its way in or out, for the sky to go easy on the phone meanwhile. */
export const isPageMoving = () => performance.now() < movingUntil

const STEADY_MS = 22

/** Whether frames, at these times, have come steadily enough for a move to start. */
export function isSteady(times) {
  const [a, b, c] = times.slice(-3)
  if (times.at(-1) - times[0] >= WAIT_MS) return true
  return times.length >= 3 && b - a < STEADY_MS && c - b < STEADY_MS
}

/**
 * Starts a page's animations once its first frame is on the screen. Drawing that takes a moment,
 * which would otherwise come out of the start of the move, so it waits for frames to come steadily.
 */
function setOff(page, anims, ms) {
  movingUntil = performance.now() + ms + WAIT_MS + 100
  anims.forEach((a) => a.pause())
  const times = []
  const next = (now) => {
    if (pages.get(page)?.anims !== anims) return
    times.push(now)
    if (isSteady(times)) anims.forEach((a) => a.play())
    else requestAnimationFrame(next)
  }
  requestAnimationFrame(next)
}

/** Notes which card each tap is on, before the tap opens anything. */
export function watchOpeners() {
  // For the pages inside Settings, which slide (19-phone-shell.css).
  document.documentElement.style.setProperty('--page-spring', GROW.easing)
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.(OPENERS)
    tapped = el ? { el, at: performance.now() } : null
  }, true)
}

/** The card `page` is about to open from, if it was tapped just now. */
export const openerOf = (page) => (tapped && performance.now() - tapped.at < TAP_FRESH_MS && canMove()
  && onScreen(tapped.el) && !page.contains(tapped.el) ? tapped.el : null)

/** The transform (about the page's middle) and clip that put a `width` by `height` page in `box`. */
export function cardFrame(box, { width, height }, radius = 0) {
  const s = box.width / width
  const x = box.left - (width / 2) * (1 - s)
  const y = box.top - (height / 2) * (1 - s)
  return {
    transform: `translate(${x}px, ${y}px) scale(${s})`,
    clipPath: `inset(0px 0px ${Math.max(0, height - box.height / s)}px 0px round ${radius / s}px)`,
  }
}

const canMove = () => document.documentElement.dataset.shell === 'mobile'
  && !window.matchMedia('(prefers-reduced-motion: reduce)').matches

function onScreen(el) {
  if (!el?.isConnected) return false
  const box = el.getBoundingClientRect()
  return box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < window.innerHeight
    && box.right > 0 && box.left < window.innerWidth
}

const CLEAR = /^(transparent|rgba\(0, 0, 0, 0\))$/

// In pixels: a round button's is a share of its size.
function radiusOf(card, box) {
  const css = getComputedStyle(card).borderTopLeftRadius
  const px = (parseFloat(css) || 0) * (css.includes('%') ? box.width / 100 : 1)
  return Math.min(px, box.width / 2, box.height / 2)
}

function lookOf(card, page) {
  const cs = getComputedStyle(card)
  const box = card.getBoundingClientRect()
  const own = cs.backgroundColor
  const around = CLEAR.test(own) ? card.closest('.card') : null
  return {
    ...cardFrame(box, { width: page.offsetWidth, height: page.offsetHeight },
      radiusOf(card, box)),
    backgroundColor: around ? getComputedStyle(around).backgroundColor : own,
  }
}

/**
 * The card's color over the sky: its fill and tint, and those of what it sits in, as one. Clear
 * for a card with none, like a day's row. Drawn on a pixel, which takes any kind of CSS color.
 */
function fillOf(card, app) {
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const fills = []
  for (let el = card; el; el = el === app ? null : el.parentElement) {
    const { backgroundColor, backgroundImage } = getComputedStyle(el)
    // Tints are laid on as a gradient of one color.
    fills.unshift(backgroundColor, backgroundImage.match(/^linear-gradient\(((?:rgba?|color)\([^)]*\))/)?.[1])
  }
  for (const color of fills) {
    if (!color) continue
    ctx.fillStyle = color
    ctx.fillRect(0, 0, 1, 1)
  }
  const [red, green, blue, alpha] = ctx.getImageData(0, 0, 1, 1).data
  return `rgb(${red} ${green} ${blue} / ${(alpha / 255).toFixed(3)})`
}

/** The sky as it is this moment, to cover the forecast with. */
function skyCopy() {
  const patch = document.createElement('div')
  patch.setAttribute('data-sky-patch', '')
  patch.setAttribute('aria-hidden', 'true')
  patch.style.backgroundColor = getComputedStyle(document.body).backgroundColor
  for (const layer of document.querySelectorAll('.sky-layer:not(.sky-layer--leaving), .calm-wash')) {
    const copy = layer.cloneNode(true)
    const from = layer.querySelectorAll('canvas')
    copy.querySelectorAll('canvas').forEach((c, i) => {
      try { c.getContext('2d')?.drawImage(from[i], 0, 0) } catch { /* the sky without its weather */ }
    })
    patch.append(copy)
  }
  return patch
}

/** A copy of `layer`, to go inside a page. */
function patchOf(layer) {
  const patch = document.createElement('div')
  patch.setAttribute('data-sky-patch', '')
  patch.setAttribute('aria-hidden', 'true')
  const copy = layer.cloneNode(true)
  copy.style.animation = 'none'
  // On its own in there, it would hide itself for want of its page (15-controls-platform.css).
  copy.style.visibility = 'visible'
  patch.append(copy)
  return patch
}

function sheetOf(color) {
  const sheet = document.createElement('div')
  sheet.setAttribute('data-sky-patch', '')
  sheet.setAttribute('aria-hidden', 'true')
  sheet.style.backgroundColor = color
  return sheet
}

/**
 * Lays these inside the page and under its words, in place of its own color. In there they can't
 * trail the page by a frame, as something moving beside it does on a phone. Colors change by
 * fading one sheet into another: animating a color draws the whole page again every frame.
 */
function layUnder(page, surface, height) {
  for (const el of surface) {
    el.style.zIndex = '-1'
    // Down to what shows, on a page that scrolls.
    el.style.top = `${page.scrollTop}px`
    el.style.height = `${height}px`
  }
  page.prepend(...surface)
  // At once: Settings fades any change of its color, and would let the forecast flash through.
  page.style.transition = 'none'
  page.style.setProperty('background-color', 'transparent', 'important')
}

/** Undoes that, at once too: its color is worked out before it can fade again. */
function giveColorBack(page) {
  if (!page.style.backgroundColor) return
  page.style.removeProperty('background-color')
  void getComputedStyle(page).backgroundColor
  page.style.transition = ''
}

const STILL_STEPS = 32

/** Holds something inside the page still on the screen while the page goes from `a` to `b`. */
export function stillFrames(a, b) {
  return Array.from({ length: STILL_STEPS + 1 }, (_, i) => {
    const at = (key) => a[key] + (b[key] - a[key]) * (i / STILL_STEPS)
    const s = at('s')
    return { transform: `translate(${-at('left') / s}px, ${-at('top') / s}px) scale(${1 / s})` }
  })
}

const sizeOf = (page) => ({ width: page.offsetWidth, height: page.offsetHeight })

function clipOfCard(card, page) {
  const box = card.getBoundingClientRect()
  const { width, height } = sizeOf(page)
  const s = box.width / width
  return { left: box.left, top: box.top, s, h: Math.min(height, box.height / s), r: radiusOf(card, box) / s }
}

/**
 * The card's words and icons, to ride on the page as it shrinks: a copy over the page, in empty
 * copies of everything the card sits in, so that the same styles reach it.
 */
function ghostOf(card, page, box) {
  const app = card.closest('.app')
  const ghost = card.cloneNode(true)
  const set = {
    position: 'fixed', 'z-index': `${(parseInt(getComputedStyle(page).zIndex, 10) || 0) + 1}`, 'box-sizing': 'border-box', margin: '0',
    left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`,
    'max-width': 'none', 'transform-origin': '0 0',
    // Already in `box`: the header's buttons stand 11px over once the page is scrolled.
    translate: 'none', scale: 'none', rotate: 'none',
    // The page is its surface.
    background: 'none', 'border-color': 'transparent', 'box-shadow': 'none', 'backdrop-filter': 'none',
    'will-change': 'transform, opacity',
  }
  for (const [name, value] of Object.entries(set)) ghost.style.setProperty(name, value, 'important')
  let root = ghost
  for (let el = card.parentElement; el !== app; el = el.parentElement) {
    const around = el.cloneNode(false)
    around.removeAttribute('id')
    around.style.setProperty('display', 'contents', 'important')
    around.append(root)
    root = around
  }
  root.setAttribute('data-card-ghost', '')
  root.setAttribute('aria-hidden', 'true')
  root.inert = true
  app.append(root)
  return ghost
}

// For the forecast to be there already, with no fade of its own.
function markShrinking(on, page) {
  page.toggleAttribute('data-shrinks', on)
  syncCovered()
}

function stop(page) {
  const { anims = [], extras = [], under } = pages.get(page) ?? {}
  anims.forEach((a) => a.cancel())
  extras.forEach((el) => el.remove())
  if (under) under.style.visibility = ''
  page.style.willChange = ''
  unbox(page)
  giveColorBack(page)
  page.style.removeProperty('opacity')
}

function forget(page) {
  stop(page)
  pages.delete(page)
  delete page.dataset.grows
  page.classList.remove('is-grown')
}

// Settings has a sky of its own under it, which goes with it.
const underOf = (page) => {
  const el = page.previousElementSibling
  return el?.matches('.settings-sky') ? el : null
}

// Two animations: a clip is drawn by the page's own thread, and one that also moves the page
// would take the move with it, off the smooth path the words on it need.
const moveAndClip = (page, from, to, timing) => {
  const clips = [{ clipPath: from.clipPath }, { clipPath: to.clipPath }]
  const height = page.offsetHeight
  if (isBoxed(page)) box(page)
  return [
    page.animate([{ transform: from.transform }, { transform: to.transform }], timing),
    page.animate(isBoxed(page) ? clips.map((f) => boxFrame(f.clipPath, height)) : clips, timing),
  ]
}

// A round clip is drawn as a mask the size of the screen, again every frame, which froze phones
// for a moment. These pages are cut to size instead: as tall as what shows of them, with round
// corners of their own. It looks the same, and their words are held at their full height meanwhile.
const isBoxed = (page) => page.matches('.detail-page, .settings-page, .search-overlay--main, .explore, .sc-sheet, .alert-map-overlay')
const wordsOf = (page) => page.querySelectorAll(
  ':scope > :is(.detail-page-scroll, .ss, .sc-sheet-scroll, .storm-intro, .alert-map), .sc-backdrop')
// What's laid from the page's foot, and would ride up on its edge.
const footOf = (page) => page.querySelector(':scope > .alert-map-plate')

function box(page) {
  // All measured before any is set.
  const words = [...wordsOf(page)].map((el) => [el, el.offsetHeight])
  const foot = footOf(page)
  const footEnd = foot && foot.offsetTop + foot.offsetHeight
  // It's scaled about the middle of the whole page, however much of it shows.
  // Important, or a back swipe's own ([data-pb]) wins, and it lands well above its card.
  page.style.setProperty('transform-origin', `${page.offsetWidth / 2}px ${page.offsetHeight / 2}px`, 'important')
  // Settings scrolls by itself, and `clip` would send it back to its top.
  page.style.overflow = page.matches('.settings-page') ? 'hidden' : 'clip'
  for (const [el, high] of words) {
    el.style.flex = 'none'
    el.style.height = `${high}px`
  }
  // By its own foot still: it can lose a line on the way.
  if (foot) Object.assign(foot.style, { top: `${footEnd}px`, bottom: 'auto', translate: '0 -100%' })
}

function unbox(page) {
  if (!isBoxed(page)) return
  page.style.transformOrigin = page.style.overflow = ''
  for (const el of wordsOf(page)) el.style.flex = el.style.height = ''
  const foot = footOf(page)
  if (foot) foot.style.top = foot.style.bottom = foot.style.translate = ''
}

/** The height and corners that show the same of a `height` tall page as an inset() from cardFrame. */
export function boxFrame(clipPath, height) {
  const [cuts, corner = '0px'] = clipPath.replace(/^inset\(|\)$/g, '').split(' round ')
  const sides = cuts.split(' ').map(parseFloat)
  return { height: `${height - (sides[2] ?? sides[0])}px`, borderRadius: corner }
}

// These fade their own content in, by their styles.
const FADES_ITSELF = '.detail-page, .settings-page, .search-overlay'

/** The card `page` grew out of. */
export const cardOf = (page) => pages.get(page)?.card

/** Whether closing `page` will shrink it into its card. */
export function canShrink(page) {
  const card = pages.get(page)?.card
  if (!canMove() || !onScreen(card)) return false
  const app = card.closest('.app')
  // Not into something that's leaving too: the start screen, or a page closing with this one.
  return !!app && !app.matches('.app--splash-exit') && !card.closest('.closing')
    // A start screen without a sky has a ground skyBehind doesn't copy.
    && !(document.querySelector('.splash-bg') && !document.querySelector('.sky-layer'))
}

/** `picture`: a map's small picture inside the page, { el, end }, which grows into the full map. */
export function growPage(page, { picture = null } = {}) {
  markShrinking(false, page)
  stop(page)
  // Before anything here is measured: Explore's class has search wait under it (ExplorePage.css).
  page.classList.add('is-grown')
  const card = tapped && performance.now() - tapped.at < TAP_FRESH_MS ? tapped.el : null
  if (!canMove() || !onScreen(card) || page.contains(card) || Math.abs(page.offsetWidth - window.innerWidth) > 2) {
    forget(page)
    return
  }
  page.dataset.grows = ''
  const { backgroundColor, transform, clipPath } = lookOf(card, page)
  const timing = { duration: GROW.ms, easing: GROW.easing }
  const { height } = sizeOf(page)
  const start = clipOfCard(card, page)
  const anims = moveAndClip(page, { transform, clipPath }, FULL, timing)
  if (!page.matches(FADES_ITSELF)) {
    for (const part of page.children) {
      if (part === picture?.el) continue
      anims.push(part.animate([{ opacity: 0 }, {}], { duration: 200, delay: 50, easing: 'ease-out', fill: 'backwards' }))
    }
  }
  // From the card's color to the page's own, which takes over once it has landed.
  const extras = [sheetOf(getComputedStyle(page).backgroundColor), sheetOf(backgroundColor)]
  // Its sky goes inside it too, held still, where the page's own edges cut it.
  const under = underOf(page)
  const sky = under && patchOf(under)
  const blend = { duration: 220, easing: 'ease-out', fill: 'both' }
  layUnder(page, sky ? [sky, ...extras] : extras, height)
  anims.push(
    extras[0].animate([{ opacity: 0 }, { opacity: 1 }], blend),
    extras[1].animate([{ opacity: 1 }, { opacity: 0 }], blend),
  )
  anims[0].onfinish = () => {
    unbox(page)
    giveColorBack(page)
    if (under) under.style.visibility = ''
    extras.forEach((el) => el.remove())
    page.dispatchEvent(new Event('landed')) // useLanded
  }
  if (sky) {
    anims.push(sky.animate(stillFrames(start, { left: 0, top: 0, s: 1 }), timing))
    under.style.visibility = 'hidden'
    extras.push(sky)
  }
  pages.set(page, { card, anims, extras, under })
  if (picture) {
    const { el, end } = picture
    anims.push(el.animate([
      { transform: `translate(0px, 0px) scale(${1 / start.s})` },
      { transform: `translate(${end.x}px, ${end.y}px) scale(${end.scale})` },
    ], { ...timing, fill: 'both' }))
  }
  setOff(page, anims, GROW.ms)
}

/**
 * From wherever it is now: open, still growing, or partway through a back swipe. Its words give
 * way to the card's on the way, so what lands is the card, and the real one takes over in place.
 * `picture`: a map going back into its own small picture, which needs none of that. It's the
 * picture inside the page, as for growPage, or `true` where there's none to show.
 */
export function shrinkPage(page, { picture = false } = {}) {
  const shrinks = canShrink(page)
  markShrinking(shrinks, page)
  if (!shrinks) {
    forget(page)
    return
  }
  const { card } = pages.get(page)
  // If it was still growing.
  giveColorBack(page)
  const cs = getComputedStyle(page)
  const at = page.getBoundingClientRect()
  const shown = page.offsetHeight
  const corners = cs.borderTopLeftRadius
  const boxed = isBoxed(page)
  const moved = cs.transform
  // Its full height, which it hasn't got back yet if it was still growing.
  if (boxed) pages.get(page).anims?.[1]?.cancel()
  const size = sizeOf(page)
  const now = boxed ? {
    transform: moved === 'none' ? FULL.transform : moved,
    clipPath: `inset(0px 0px ${Math.max(0, size.height - shown)}px 0px round ${corners})`,
  } : {
    transform: cs.transform === 'none' ? FULL.transform : cs.transform,
    clipPath: cs.clipPath === 'none' ? `inset(0px 0px 0px 0px round ${cs.borderTopLeftRadius})` : cs.clipPath,
  }
  const was = cs.backgroundColor
  const fill = fillOf(card, card.closest('.app'))
  const { transform, clipPath } = lookOf(card, page)
  const box = card.getBoundingClientRect()
  // Partway through growing, the page is cut off at the bottom: inset(top right bottom left round r).
  const [cuts, corner = '0'] = now.clipPath.split(' round ')
  const sides = cuts.match(/-?[\d.]+(?=px)/g)?.map(Number) ?? [0]
  const seen = {
    left: at.left, top: at.top, s: at.width / size.width,
    h: size.height - (sides[2] ?? sides[0]), r: parseFloat(corner) || 0,
  }
  const to = clipOfCard(card, page)
  stop(page)

  // What never stops in it, as in the Storm Center, has the whole page drawn again every frame.
  for (const a of page.getAnimations({ subtree: true })) {
    if (a.effect.getComputedTiming().iterations === Infinity) a.pause()
  }

  // Its words are drawn once and scaled, not drawn again at every size on the way.
  page.style.willChange = 'transform'
  const fade = { duration: SHRINK.duration, fill: 'forwards' }
  const words = [...page.children].filter((el, i) => (picture ? (picture.el ? el !== picture.el : i > 0) : true))
  const anims = [
    ...moveAndClip(page, now, { transform, clipPath }, SHRINK),
    ...words.map((part) => part.animate(
      [{ opacity: 1 }, { opacity: 1, offset: 0.1 }, { opacity: 0, offset: 0.42 }, { opacity: 0 }], fade,
    )),
  ]
  if (picture?.el) {
    const { el, end } = picture
    anims.push(
      el.animate([
        { transform: `translate(${end.x}px, ${end.y}px) scale(${end.scale})` },
        { transform: `translate(0px, 0px) scale(${1 / to.s})` },
      ], SHRINK),
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out', fill: 'both' }),
    )
  }
  if (picture) {
    anims.push(page.animate(
      [{ opacity: 1 }, { opacity: 1, offset: SHRINK.duration / CLOSE_MS }, { opacity: 0 }],
      { duration: CLOSE_MS, fill: 'forwards' },
    ))
    pages.set(page, { card, anims })
    setOff(page, anims, CLOSE_MS)
    return
  }

  const under = underOf(page)
  const [sky, own, tint] = [skyCopy(), sheetOf(was), sheetOf(fill)]
  layUnder(page, [sky, own, tint], size.height)
  const ghost = ghostOf(card, page, box)
  if (under) under.style.visibility = 'hidden'
  anims.push(
    own.animate([{ opacity: 1 }, { opacity: 0, offset: 0.3 }, { opacity: 0 }], fade),
    tint.animate([{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 1 }], fade),
    sky.animate(stillFrames(seen, to), SHRINK),
    // Held to the page's top corner and as wide as it is, all the way.
    ghost.animate([
      { transform: `translate(${at.left - box.left}px, ${at.top - box.top}px) scale(${at.width / box.width})` },
      { transform: 'translate(0px, 0px) scale(1)' },
    ], SHRINK),
    ghost.animate([{ opacity: 0 }, { opacity: 0, offset: 0.34 }, { opacity: 1, offset: 0.66 }, { opacity: 1 }], fade),
  )
  const extras = [sky, own, tint, ghost.closest('[data-card-ghost]')]
  // Swiped, the page no longer fills the screen: the forecast comes back round it as a sky over
  // it clears. Fading the forecast itself made its words drop out for a frame when that ended.
  if (seen.s < 0.995) {
    const veil = skyCopy()
    veil.style.zIndex = cs.zIndex
    // Never between Settings and its sky, whose styles go by being next to each other.
    ;(under ?? page).before(veil)
    anims.push(veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease-out', fill: 'forwards' }))
    extras.push(veil)
  }
  const landed = sky.animate([], SHRINK.duration)
  landed.onfinish = () => {
    page.style.setProperty('opacity', '0', 'important')
    extras.forEach((el) => el.remove())
  }
  anims.push(landed)
  pages.set(page, { card, extras, under, anims })
  setOff(page, anims, CLOSE_MS)
}
