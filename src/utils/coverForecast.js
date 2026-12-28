// Hides the forecast under the pages that open over it, by marking the blocks it's made of
// (08-details.css). Asked for in CSS, as .app:has(> .detail-page) > :not(.detail-page), it had
// Chrome restyle everything in the app several times over as any page set off, which froze it.

const COPIES = '[data-card-ghost], [data-sky-patch]'

/**
 * What a block of the forecast does: 'hidden', 'back' as it fades in again, 'still' when it's
 * just there, or null for as it always is.
 */
export function underState({
  mobile, sky, splashSky, onSplash, // the app: a phone style, over a sky or the start screen's
  details = [],                     // detail pages: { open, shrinks, swiped }
  search = null,                    // { over, closing, shrinks, sky }
  saved = false,
}) {
  if (mobile) {
    if (search?.over && (sky || search.sky)) return 'hidden'
    if (saved && splashSky) return 'hidden'
    if (search?.closing && search.shrinks) return 'still'
    // Not over the start screen: its parts have exits of their own once a place is picked.
    if (search?.closing && sky && !onSplash) return 'back'
  }
  if (!details.length) return null
  // On a see-through page the forecast would show through, so a swipe leaves it hidden.
  if (!sky && details.some((p) => p.swiped)) return 'still'
  if (details.some((p) => p.open)) return 'hidden'
  return details.some((p) => p.shrinks) ? 'still' : 'back'
}

const silenced = new WeakSet()
let watched = null
const watcher = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => syncCovered())

/** Marks the forecast for the pages open now. App and the pages call it as they change. */
export function syncCovered() {
  const app = document.querySelector('.app')
  if (!app) return
  // Whatever comes and goes meanwhile: a page that has closed, an alert joining the forecast.
  if (watched !== app) {
    watcher?.disconnect()
    watcher?.observe(app, { childList: true })
    watched = app
  }
  const root = document.documentElement
  const all = [...app.children]
  const is = (el, name) => el.classList.contains(name)
  const overlay = all.find((el) => is(el, 'search-overlay--main'))
  const now = {
    mobile: root.dataset.shell === 'mobile',
    sky: is(app, 'sky-active'),
    splashSky: root.dataset.splashSky !== undefined,
    onSplash: is(app, 'app--on-splash'),
  }
  const details = all.filter((el) => is(el, 'detail-page')).map((el) => ({
    open: is(el, 'detail-page--open'), shrinks: el.dataset.shrinks !== undefined, swiped: el.dataset.pb !== undefined,
  }))
  const search = overlay ? {
    over: is(app, 'app--search-over'),
    closing: is(overlay, 'closing'), shrinks: overlay.dataset.shrinks !== undefined, sky: is(overlay, 'search-overlay--sky'),
  } : null
  const saved = is(app, 'app--saved-over') && all.some((el) => is(el, 'saved-cities-page'))

  for (const el of all) {
    const state = el.matches(COPIES) ? null : underState({
      ...now,
      details: is(el, 'detail-page') ? [] : details,
      search: is(el, 'search-overlay') || is(el, 'search-backdrop') || is(el, 'help-page') ? null : search,
      saved: saved && !is(el, 'saved-cities-page') && !is(el, 'help-page'),
    })
    if (!state) el.removeAttribute('data-under')
    else if (el.dataset.under !== state) el.dataset.under = state
    // Clear, it could still be read out. One hidden for good is left as it is.
    if (state === 'hidden' && !el.hasAttribute('aria-hidden')) {
      el.setAttribute('aria-hidden', 'true')
      silenced.add(el)
    } else if (state !== 'hidden' && silenced.delete(el)) el.removeAttribute('aria-hidden')
  }
}
