let loaded = null

export const loadAlertMap = () => import('./AlertAreaMap').then((m) => {
  loaded = m.AlertAreaMap
  return m
})

/** The map if it's here already. A lazy one shows its loading page first even then. */
export const loadedAlertMap = () => loaded

/** For the map to grow straight out of its picture, with no page of its own while it loads. */
export function preloadAlertMap() {
  loadAlertMap().catch(() => { /* it retries on open */ })
}
