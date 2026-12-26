// Every page grows out of the card or button it was opened from and shrinks back into it (phone styles).
// The page is scaled and clipped to the card's box, and springs from there to the whole screen.
// Opened any other way, as from a notification, it keeps the plain fade.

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
/** How long a closed page stays up for: all of that, and a moment for it to start. */
export const PAGE_OUT_MS = CLOSE_MS + 130
const FULL = { transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(0px 0px 0px 0px round 0px)' }

let tapped = null           // the card last tapped: { el, at }
const pages = new WeakMap() // page -> { card, anims, extras, under }
let movingUntil = 0

/** Whether a page is on its way in or out, for the sky to go easy on the phone meanwhile. */
export const isPageMoving = () => performance.now() < movingUntil

/**
 * Starts a page's animations once its first frame is on the screen. Drawing that takes a moment,
 * which would otherwise come out of the start of the move.
 */
function setOff(page, anims, ms) {
  movingUntil = performance.now() + ms + 100
  anims.forEach((a) => a.pause())
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (pages.get(page)?.anims === anims) anims.forEach((a) => a.play())
  }))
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

const CLIP_STEPS = 16

/**
 * What a page shows of itself on its way from `a` to `b`, as clips for something behind it that
 * fills the screen. Each is { left, top, s, h, r }: where the page is and its scale, then how
 * much of its height shows and its corners, before scaling. Those multiply, so it goes in steps.
 */
export function clipFrames(a, b, { width, height }) {
  return Array.from({ length: CLIP_STEPS + 1 }, (_, i) => {
    const at = (key) => a[key] + (b[key] - a[key]) * (i / CLIP_STEPS)
    const s = at('s')
    const right = width - at('left') - width * s
    const bottom = height - at('top') - at('h') * s
    return { clipPath: `inset(${at('top')}px ${right}px ${bottom}px ${at('left')}px round ${Math.max(0, at('r') * s)}px)` }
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

// On <html>, for the forecast's own fade to wait for the page (08-details.css).
const markShrinking = (on) => document.documentElement.toggleAttribute('data-page-shrinks', on)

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
// for a moment. A detail page is cut to size instead: as tall as what shows of it, with round
// corners of its own. It looks the same, and its words are held at their full height meanwhile.
const isBoxed = (page) => page.matches('.detail-page')
const wordsOf = (page) => page.querySelector(':scope > .detail-page-scroll')

function box(page) {
  const words = wordsOf(page)
  const high = words?.offsetHeight
  // It's scaled about the middle of the whole page, however much of it shows.
  page.style.transformOrigin = `${page.offsetWidth / 2}px ${page.offsetHeight / 2}px`
  page.style.overflow = 'clip'
  if (!words) return
  words.style.flex = 'none'
  words.style.height = `${high}px`
}

function unbox(page) {
  if (!isBoxed(page)) return
  page.style.transformOrigin = page.style.overflow = ''
  const words = wordsOf(page)
  if (words) words.style.flex = words.style.height = ''
}

/** The height and corners that show the same of a `height` tall page as an inset() from cardFrame. */
export function boxFrame(clipPath, height) {
  const [cuts, corner = '0px'] = clipPath.replace(/^inset\(|\)$/g, '').split(' round ')
  const sides = cuts.split(' ').map(parseFloat)
  return { height: `${height - (sides[2] ?? sides[0])}px`, borderRadius: corner }
}

// These fade their own content in, by their styles.
const FADES_ITSELF = '.detail-page, .settings-page, .search-overlay'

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

export function growPage(page) {
  markShrinking(false)
  stop(page)
  const card = tapped && performance.now() - tapped.at < TAP_FRESH_MS ? tapped.el : null
  if (!canMove() || !onScreen(card) || page.contains(card) || Math.abs(page.offsetWidth - window.innerWidth) > 2) {
    forget(page)
    return
  }
  page.dataset.grows = ''
  const { backgroundColor, transform, clipPath } = lookOf(card, page)
  const timing = { duration: GROW.ms, easing: GROW.easing }
  const { height } = sizeOf(page)
  const anims = moveAndClip(page, { transform, clipPath }, FULL, timing)
  if (!page.matches(FADES_ITSELF)) {
    for (const part of page.children) {
      anims.push(part.animate([{ opacity: 0 }, {}], { duration: 200, delay: 50, easing: 'ease-out', fill: 'backwards' }))
    }
  }
  // From the card's color to the page's own, which takes over once it has landed.
  const extras = [sheetOf(getComputedStyle(page).backgroundColor), sheetOf(backgroundColor)]
  const blend = { duration: 220, easing: 'ease-out', fill: 'both' }
  layUnder(page, extras, height)
  anims.push(
    extras[0].animate([{ opacity: 0 }, { opacity: 1 }], blend),
    extras[1].animate([{ opacity: 1 }, { opacity: 0 }], blend),
  )
  anims[0].onfinish = () => {
    unbox(page)
    giveColorBack(page)
    extras.forEach((el) => el.remove())
  }
  const sky = underOf(page)
  if (sky) {
    const full = { left: 0, top: 0, s: 1, h: page.offsetHeight, r: 0 }
    anims.push(
      sky.animate(clipFrames(clipOfCard(card, page), full, sizeOf(page)), timing),
      sky.animate([{ opacity: 1 }, { opacity: 1 }], timing),
    )
  }
  pages.set(page, { card, anims, extras })
  setOff(page, anims, GROW.ms)
}

/**
 * From wherever it is now: open, still growing, or partway through a back swipe. Its words give
 * way to the card's on the way, so what lands is the card, and the real one takes over in place.
 * `picture`: a map going back into its own small picture, which needs none of that.
 */
export function shrinkPage(page, { picture = false } = {}) {
  const shrinks = canShrink(page)
  markShrinking(shrinks)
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

  // Its words are drawn once and scaled, not drawn again at every size on the way.
  page.style.willChange = 'transform'
  const fade = { duration: SHRINK.duration, fill: 'forwards' }
  const words = [...page.children].slice(picture ? 1 : 0)
  const anims = [
    ...moveAndClip(page, now, { transform, clipPath }, SHRINK),
    ...words.map((part) => part.animate(
      [{ opacity: 1 }, { opacity: 1, offset: 0.1 }, { opacity: 0, offset: 0.42 }, { opacity: 0 }], fade,
    )),
  ]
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
