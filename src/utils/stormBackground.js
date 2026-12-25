import { useSyncExternalStore } from 'react'

// The country the Storm Center's scene is set in: the place's own ('auto'), or one picked in
// Settings. `place` is what stormPlace.js would call it.
const KEY = 'alek-weather-storm-background'

export const STORM_BACKGROUNDS = [
  { id: 'city',       label: 'City',           place: { kind: 'city' } },
  { id: 'peaks',      label: 'Mountain City',  place: { kind: 'city', peaks: true } },
  { id: 'coast',      label: 'Tropical Coast', place: { kind: 'coast', palms: true } },
  { id: 'lighthouse', label: 'Lighthouse',     place: { kind: 'coast' } },
  { id: 'mountains',  label: 'Mountains',      place: { kind: 'mountains', peaks: true } },
  { id: 'wind',       label: 'Wind Farm',      place: { kind: 'wind' } },
]

const find = (id) => STORM_BACKGROUNDS.find((b) => b.id === id) ?? null

/** Its place, or null for the location's own. */
export const backgroundPlace = (id) => find(id)?.place ?? null

let chosen = (() => {
  try { return find(localStorage.getItem(KEY))?.id ?? 'auto' } catch { return 'auto' }
})()
const listeners = new Set()

export function setStormBackground(id) {
  chosen = id
  try { localStorage.setItem(KEY, id) } catch { /* not remembered, that's all */ }
  listeners.forEach((l) => l())
}

const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l) }
const read = () => chosen

export const useStormBackground = () => useSyncExternalStore(subscribe, read, read)
