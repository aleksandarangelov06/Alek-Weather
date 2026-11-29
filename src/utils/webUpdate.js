import { useSyncExternalStore } from 'react'

let apply = null
const listeners = new Set()

export function offerWebUpdate(updateSW) {
  apply = updateSW
  listeners.forEach((l) => l())
}

export function applyWebUpdate() {
  // Activates the waiting worker, which reloads the page onto the new build.
  apply?.(true)
}

export function useWebUpdateReady() {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l) },
    () => apply != null,
  )
}
