import { canShrink } from './growPage'

const MIN_SCALE = 0.9
const MAX_SHIFT = 24      // px the surface drifts away from the swiped edge
const MAX_RADIUS = 28     // px corner radius at full progress (M3 extra-large)
const SETTLE_MS = 250
const EXIT_SCALE = 0.94
const EXIT_MS = 200

const SETTINGS_PAGE = '.settings-page:not(.saved-cities-page)'
const TARGETS = {
  alertMap: { sel: ['.alert-map-overlay'], commit: 'exit' },
  settings: { sel: [SETTINGS_PAGE], with: ['.settings-sky'], commit: 'exit' },
  subview:  { sel: [SETTINGS_PAGE], with: ['.settings-sky'], commit: 'release' },
  saved:    { sel: ['.saved-cities-page'], commit: 'exit' },
  search:   { sel: ['.search-overlay'], commit: 'exit' },
  radar:    { sel: ['.radar-iris--framed', '.radar-card.radar-expanded'], commit: 'release', keep: false },
  explore:  { sel: ['.explore.search-overlay'], commit: 'exit' },
  storm:    { sel: ['.sc-sheet'], commit: 'exit' },
  help:     { sel: ['.help-page'], commit: 'exit' },
  // An article opened from the list: the same page goes back to the list.
  'help-article': { sel: ['.help-page'], commit: 'release' },
  // A sheet on the bottom edge: it sinks, and keeps its own corners.
  'radar-picker': { sel: ['.radar-picker-sheet'], commit: 'exit', sheet: true },
  detailCover: { sel: ['.detail-page'], commit: 'exit' },
}

// The gesture in progress: { els, cfg, p, edge }.
let active = null

function findTarget() {
  const cfg = TARGETS[history.state?.overlay]
  if (!cfg) return null
  for (const sel of cfg.sel) {
    const el = document.querySelector(sel)
    if (!el) continue
    const extra = (cfg.with ?? []).map((s) => document.querySelector(s)).filter(Boolean)
    return { els: [el, ...extra], cfg, p: 0, edge: 'left' }
  }
  return null
}

const ease = (p) => 1 - Math.pow(1 - Math.min(Math.max(p, 0), 1), 2)

function transformFor(progress, edge, extraScale = 1, sheet = false) {
  const p = ease(progress)
  if (sheet) return { p, transform: `translateY(${MAX_SHIFT * p}px) scale(${(1 - 0.05 * p) * extraScale})` }
  const scale = (1 - (1 - MIN_SCALE) * p) * extraScale
  const dir = edge === 'left' ? 1 : -1
  return { p, transform: `translateX(${dir * MAX_SHIFT * p}px) scale(${scale})` }
}

function apply({ els, cfg }, progress, edge) {
  const { p, transform } = transformFor(progress, edge, 1, cfg.sheet)
  for (const el of els) {
    el.style.transform = transform
    if (!cfg.sheet) el.style.borderRadius = `${MAX_RADIUS * p}px`
  }
}

// Tells the CSS that a detail page is being swiped, so the forecast behind it
// skips its fade. It lives on <html> because React rewrites the page's own classes.
function markSwipedPage() {
  document.documentElement.toggleAttribute('data-pb-page', !!document.querySelector('.detail-page[data-pb]'))
}

function clear(el, keep) {
  delete el.dataset.pb
  markSwipedPage()
  if (keep) el.dataset.pbDone = ''
  el.style.transform = ''
  el.style.borderRadius = ''
  el.style.opacity = ''
}

function settleBack(els, keep) {
  for (const el of els) {
    el.dataset.pb = 'settle'
    el.style.transform = ''
    el.style.borderRadius = ''
  }
  setTimeout(() => {
    for (const el of els) if (el.dataset.pb === 'settle') clear(el, keep)
  }, SETTLE_MS + 50)
}

function onBack(e) {
  const d = e.detail || {}
  switch (d.type) {
    case 'start': {
      if (active) active.els.forEach((el) => clear(el, active.cfg.keep !== false))
      active = findTarget()
      if (!active) return
      active.edge = d.edge
      for (const el of active.els) el.dataset.pb = 'active'
      markSwipedPage()
      apply(active, 0, d.edge)
      break
    }
    case 'progress':
      if (!active) return
      active.p = d.progress
      active.edge = d.edge ?? active.edge
      apply(active, active.p, active.edge)
      break
    case 'cancel': {
      if (!active) return
      const { els, cfg } = active
      active = null
      settleBack(els, cfg.keep !== false)
      break
    }
    case 'commit': {
      if (!active) return
      const { els, cfg, p, edge } = active
      active = null
      if (cfg.commit === 'exit') {
        const { transform } = transformFor(p, edge, EXIT_SCALE, cfg.sheet)
        for (const el of els) {
          // It shrinks into its card from here instead (DetailCover).
          if (canShrink(el)) continue
          el.dataset.pb = 'exit'
          el.style.transform = transform
          el.style.opacity = '0'
        }
        setTimeout(() => {
          els.forEach((el) => { if (el.isConnected) clear(el, true) })
          markSwipedPage()
        }, EXIT_MS + 500)
      } else {
        settleBack(els, cfg.keep !== false)
      }
      break
    }
  }
}

// Tells the Android app whether a page is open over the forecast. The WebView can't say: it
// skips history entries made without a touch, such as an alert opened from a widget, and Back
// would leave the app instead of closing the page.
function reportOpenPages() {
  const bridge = window.AndroidBack
  if (typeof bridge?.setPageOpen !== 'function') return
  const report = () => { try { bridge.setPageOpen(!!history.state?.overlay) } catch { /* the app is closing */ } }
  for (const name of ['pushState', 'replaceState']) {
    const change = history[name]
    history[name] = function (...args) {
      change.apply(this, args)
      report()
    }
  }
  window.addEventListener('popstate', report)
  report()
}

export function installPredictiveBack() {
  reportOpenPages()
  window.addEventListener('alekback', onBack)
}
