export const loadReorderList = () => import('./ReorderList')

export function preloadReorderList() {
  loadReorderList().catch(() => { /* the list retries on mount */ })
}
