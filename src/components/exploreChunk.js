let loaded = null

export const loadExplorePage = () => import('./ExplorePage').then((m) => { loaded = m.ExplorePage; return m })

/** The page once it's in, to draw without a Suspense step; null until then. */
export const loadedExplorePage = () => loaded

export function preloadExplore() {
  loadExplorePage().catch(() => { /* retried when it opens */ })
}
