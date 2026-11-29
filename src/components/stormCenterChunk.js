export const loadStormCenter = () => import('./web/StormCenterPage')

export function preloadStormCenter() {
  loadStormCenter().catch(() => { /* the sheet retries on open */ })
}
