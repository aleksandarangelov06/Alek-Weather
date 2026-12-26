import { haptic, HAS_HAPTICS } from './haptics'
import { SNAP } from './spring'

const PRESS_MIN_MS = 110
const SURFACE_DELAY_MS = 60
const TICK_DELAY_MS = 100 // a finger still down by now is pressing, not starting a scroll
const MOVE_SLOP_PX = 10
const DOWN = { duration: 90, easing: 'cubic-bezier(0.2, 0, 0.2, 1)', fill: 'forwards' }
const UP = { duration: SNAP.ms, easing: SNAP.easing }

// Things that stand on their own: these also lean towards the finger.
const TILES = [
  '.daily-col',
  '.daily-row',
  '.detail-expand-tile',
  '.detail-row',
  '.storm-card',
  '.rain-soon',
  '.brief-chip--open',
  '.alert-pill',
  '.saved-city-btn',
].join(',')

const SURFACES = [
  '.alert-row',
  'button.settings-row',
  '.settings-pill-bar',
  '.recent-item-btn',
  '.ss-row-main',
  '.dropdown-item',
].join(',')

const CONTROLS = [
  '.hourly-tl-chip',
  '.setting-opt',
  '.md-swatch',
  '.install-btn',
  '.location-error-search',
  '.chunk-error-btn',
  '.ws-btn',
  '.alert-map-btn',
  '.alert-close-btn',
  '.theme-chevron-btn',
  '.settings-info-btn',
  '.about-help-btn',
  '.hourly-nav',
  '.refresh-btn',
  '.radar-expand-btn:not(.radar-expand-btn--floating)',
  '.ss-back',
  '.ss-locate',
  '.update-toast-close',
  ':root[data-platform="android"] .back-btn',
].join(',')

const PROXIES = [
  { tap: '.radar-map-tap', target: '.radar-map-wrap', pressed: { scale: '0.97' } },
]

const SURFACE_PRESS = { scale: '0.975' }
const REST = { scale: '1', translate: '0 0' }
const PERSPECTIVE_PX = 600
const LEAN_PX = 10   // how far the edge under the finger goes in
const LEAN_MAX = 9   // degrees
const FLAT = `perspective(${PERSPECTIVE_PX}px) rotateX(0deg) rotateY(0deg)`

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
// Shrinks by about `px` whatever the size, so a chip gives clearly and a card doesn't lurch.
const give = (el, px, least, most) => (1 - clamp(px / (Math.max(el.offsetWidth, el.offsetHeight) || 1), least, most)).toFixed(4)

const controlPress = (el) => ({ scale: give(el, 7, 0.06, 0.12), translate: '0 1px' })

// The part under the finger sinks furthest: in the middle it goes straight in, at an edge it tips.
function tilePress(el, e) {
  const box = el.getBoundingClientRect()
  const lean = (at, half) => clamp(at / (half || 1), -1, 1)
    * Math.min(LEAN_MAX, (Math.asin(Math.min(1, LEAN_PX / (half || 1))) * 180) / Math.PI)
  const y = lean(e.clientX - box.left - box.width / 2, box.width / 2)
  const x = -lean(e.clientY - box.top - box.height / 2, box.height / 2)
  return {
    scale: give(el, 10, 0.03, 0.08),
    transform: `perspective(${PERSPECTIVE_PX}px) rotateX(${x.toFixed(2)}deg) rotateY(${y.toFixed(2)}deg)`,
  }
}

// Where each part of a press goes back to.
const restOf = (pressed) => ({ ...REST, ...(pressed.transform && { transform: FLAT }) })

const live = new Map()

const stateOf = (el, leans) => {
  const cs = getComputedStyle(el)
  return {
    scale: cs.scale === 'none' ? '1' : cs.scale,
    translate: cs.translate === 'none' ? '0 0' : cs.translate,
    ...(leans && { transform: cs.transform === 'none' ? FLAT : cs.transform }),
  }
}

/** Springs back whatever is pressed now: a hold has moved on to the card around it. */
export let endPress = () => {}

const SINK = { duration: 250, easing: 'cubic-bezier(0.2, 0, 0.2, 1)', fill: 'forwards' }

/**
 * A whole forecast card sinking under a held finger at `x`, `y` (useCardArrange.js), the way a
 * tile does. Returns what springs it back up, which gives back where it sprang from.
 */
export function sinkCard(el, x, y) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => null
  const down = el.animate([{ scale: '1', transform: FLAT }, tilePress(el, { clientX: x, clientY: y })], SINK)
  return () => {
    const { scale, transform } = stateOf(el, true)
    down.cancel()
    return bounceFrom(el, { scale, transform })
  }
}

/** Springs `el` up from a pressed state, past flat and back. */
export function bounceFrom(el, from) {
  if (from && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.animate([from, { scale: '1', ...(from.transform && { transform: FLAT }) }], UP)
  }
  return from
}

/**
 * Puts the forecast card around `el` flat at once, still down or springing up from a longer press.
 * While it moves, anything full screen inside it is held to the card's box instead of the
 * window's. Returns how far down it was.
 */
export function flattenCard(el) {
  const card = el?.closest('.sortable-block')
  const anims = card?.getAnimations?.() ?? []
  if (!anims.length) return 1
  const s = parseFloat(stateOf(card).scale)
  anims.forEach((a) => a.cancel())
  return Number.isFinite(s) ? s : 1
}

export function releasePress(el) {
  const p = el && live.get(el)
  if (!p) return 1
  const held = p.anims[0] === p.anim
  const s = held ? parseFloat(p.pressed.scale) : parseFloat(getComputedStyle(el).scale)
  p.released = true
  live.delete(el)
  for (const a of p.anims) a.cancel()
  return Number.isFinite(s) ? s : 1
}

export function springFrom(el, scale) {
  if (!el || !(scale < 1)) return null
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null
  const up = el.animate([{ scale: String(scale) }, { scale: '1' }], UP)
  up.onfinish = () => up.cancel()
  return up
}

const TICK_ONLY = [
  'button',
  '[role="button"]',
  'a[href]',
  'label.toggle-switch',
  'summary',
].join(',')

export function installTactilePress() {
  const root = document.documentElement
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')

  // One press at a time: a second finger down ends the first.
  let cur = null

  // The press landing: the dip, if this press has one.
  const dip = (p) => {
    if (p.dipped || p.released) return
    p.dipped = true
    p.downAt = performance.now()
    if (!p.pressed) return
    // A new press on something still springing back from the last one.
    live.get(p.el)?.anims.forEach(a => a.cancel())
    live.set(p.el, p)
    p.anim = p.el.animate([restOf(p.pressed), p.pressed], DOWN)
    p.anims.push(p.anim)
  }

  const springBack = (p) => {
    const down = p.anim
    if (!down || p.released) return
    // From wherever the dip got to, so a press cut short doesn't jump.
    const from = stateOf(p.el, !!p.pressed.transform)
    if (p.pressed.transform && down.playState === 'finished') from.transform = p.pressed.transform
    const up = p.el.animate([from, restOf(p.pressed)], UP)
    down.cancel()
    p.anims = [up]
    up.onfinish = () => {
      up.cancel()
      if (live.get(p.el) === p) live.delete(p.el)
    }
  }

  const tick = (p) => {
    p.ticked = true
    haptic('tap')
  }

  const end = (p, { hold }) => {
    clearTimeout(p.delay)
    clearTimeout(p.tickDelay)
    if (cur === p) cur = null
    if (!hold) { springBack(p); return }
    // Like a key: a tick going down and a fainter one coming up. A quick tap is just the one.
    if (!p.released) {
      if (p.ticked) haptic('release')
      else tick(p)
    }
    // A tap released before a surface's wait ran out dips now, from the release.
    dip(p)
    const wait = Math.max(0, PRESS_MIN_MS - (performance.now() - p.downAt))
    setTimeout(() => springBack(p), wait)
  }

  const resolve = (e) => {
    const target = e.target
    const visual = root.dataset.shell === 'mobile' && !reduce.matches
    if (visual) {
      const control = target.closest(CONTROLS)
      if (control) return { el: control, pressed: controlPress(control), immediate: true }
      const tile = target.closest(TILES)
      if (tile) return { el: tile, pressed: tilePress(tile, e), immediate: false }
      const surface = target.closest(SURFACES)
      if (surface) return { el: surface, pressed: SURFACE_PRESS, immediate: false }
      for (const proxy of PROXIES) {
        const tap = target.closest(proxy.tap)
        const el = tap?.closest(proxy.target)
        if (el) return { el, pressed: proxy.pressed, immediate: false }
      }
    }
    if (!HAS_HAPTICS) return null
    const el = target.closest(TICK_ONLY)
    return el ? { el, pressed: null, immediate: false } : null
  }

  const onDown = (e) => {
    if (!e.isPrimary || e.button !== 0) return
    if (!(e.target instanceof Element)) return
    const hit = resolve(e)
    if (!hit) return
    const { el, pressed, immediate } = hit
    if (el.matches(':disabled, [aria-disabled="true"]')) return
    // A control inside a surface (a row's own button) is pressed on its own.
    if (cur) end(cur, { hold: false })
    const p = {
      el,
      pressed,
      x: e.clientX,
      y: e.clientY,
      dipped: false,
      anim: null,
      anims: [],
      released: false,
      downAt: 0,
      delay: 0,
      ticked: false,
      tickDelay: 0,
    }
    cur = p
    if (HAS_HAPTICS) p.tickDelay = setTimeout(() => { if (!p.released) tick(p) }, TICK_DELAY_MS)
    if (immediate || e.pointerType === 'mouse') dip(p)
    else p.delay = setTimeout(() => dip(p), SURFACE_DELAY_MS)
  }

  const onMove = (e) => {
    if (!cur || !e.isPrimary) return
    if (Math.hypot(e.clientX - cur.x, e.clientY - cur.y) > MOVE_SLOP_PX) end(cur, { hold: false })
  }
  const onUp = (e) => { if (cur && e.isPrimary) end(cur, { hold: true }) }
  const onCancel = () => { if (cur) end(cur, { hold: false }) }

  endPress = onCancel

  const opts = { passive: true, capture: true }
  document.addEventListener('pointerdown', onDown, opts)
  document.addEventListener('pointermove', onMove, opts)
  document.addEventListener('pointerup', onUp, opts)
  document.addEventListener('pointercancel', onCancel, opts)
  return () => {
    endPress = () => {}
    document.removeEventListener('pointerdown', onDown, opts)
    document.removeEventListener('pointermove', onMove, opts)
    document.removeEventListener('pointerup', onUp, opts)
    document.removeEventListener('pointercancel', onCancel, opts)
    if (cur) end(cur, { hold: false })
  }
}
