import { haptic, HAS_HAPTICS } from './haptics'

const PRESS_MIN_MS = 110
const SURFACE_DELAY_MS = 60
const MOVE_SLOP_PX = 10
const DOWN = { duration: 60, easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'forwards' }
const UP = { duration: 350, easing: 'cubic-bezier(0.34, 1.5, 0.64, 1)' }

const SURFACES = [
  '.daily-col',
  '.detail-expand-tile',
  '.detail-row',
  '.alert-row',
  '.storm-card',
  'button.settings-row',
  '.settings-pill-bar',
  '.saved-city-btn',
  '.recent-item-btn',
  '.ss-row-main',
  '.dropdown-item',
].join(',')

const CONTROLS = [
  '.hourly-tl-chip',
  '.setting-opt',
  '.md-swatch',
  '.install-btn',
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

const SURFACE_PRESS = { scale: '0.985' }
const CONTROL_PRESS = { scale: '0.94', translate: '0 1px' }
const REST = { scale: '1', translate: '0 0' }

const live = new Map()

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
    p.anim = p.el.animate([REST, p.pressed], DOWN)
    p.anims.push(p.anim)
  }

  const springBack = (p) => {
    const down = p.anim
    if (!down || p.released) return
    // From wherever the dip got to, so a press cut short doesn't jump.
    const from = {}
    const cs = getComputedStyle(p.el)
    from.scale = cs.scale === 'none' ? '1' : cs.scale
    from.translate = cs.translate === 'none' ? '0 0' : cs.translate
    const up = p.el.animate([from, REST], UP)
    down.cancel()
    p.anims = [up]
    up.onfinish = () => {
      up.cancel()
      if (live.get(p.el) === p) live.delete(p.el)
    }
  }

  const end = (p, { hold }) => {
    clearTimeout(p.delay)
    if (cur === p) cur = null
    if (!hold) { springBack(p); return }
    // A tap: the finger lifted without scrolling. Now it ticks.
    if (!p.released) haptic('tap')
    // A tap released before a surface's wait ran out dips now, from the release.
    dip(p)
    const wait = Math.max(0, PRESS_MIN_MS - (performance.now() - p.downAt))
    setTimeout(() => springBack(p), wait)
  }

  const resolve = (target) => {
    const visual = root.dataset.shell === 'mobile' && !reduce.matches
    if (visual) {
      const control = target.closest(CONTROLS)
      if (control) return { el: control, pressed: CONTROL_PRESS, immediate: true }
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
    const target = e.target
    if (!(target instanceof Element)) return
    const hit = resolve(target)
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
    }
    cur = p
    if (immediate || e.pointerType === 'mouse') dip(p)
    else p.delay = setTimeout(() => dip(p), SURFACE_DELAY_MS)
  }

  const onMove = (e) => {
    if (!cur || !e.isPrimary) return
    if (Math.hypot(e.clientX - cur.x, e.clientY - cur.y) > MOVE_SLOP_PX) end(cur, { hold: false })
  }
  const onUp = (e) => { if (cur && e.isPrimary) end(cur, { hold: true }) }
  const onCancel = () => { if (cur) end(cur, { hold: false }) }

  const opts = { passive: true, capture: true }
  document.addEventListener('pointerdown', onDown, opts)
  document.addEventListener('pointermove', onMove, opts)
  document.addEventListener('pointerup', onUp, opts)
  document.addEventListener('pointercancel', onCancel, opts)
  return () => {
    document.removeEventListener('pointerdown', onDown, opts)
    document.removeEventListener('pointermove', onMove, opts)
    document.removeEventListener('pointerup', onUp, opts)
    document.removeEventListener('pointercancel', onCancel, opts)
    if (cur) end(cur, { hold: false })
  }
}
