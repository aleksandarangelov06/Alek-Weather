let loaded = null

export const loadSettingsPage = () => import('./SettingsPage').then((m) => { loaded = m.SettingsPage; return m })

/** The page once it's in, to draw without a Suspense step; null until then. */
export const loadedSettingsPage = () => loaded

export function preloadSettings() {
  loadSettingsPage().catch(() => { /* retried when it opens */ })
}
