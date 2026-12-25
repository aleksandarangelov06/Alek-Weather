import { useSyncExternalStore } from 'react'

// Whether Storm Center guesses at school closures. It can't know a school's breaks, or whether
// anyone here goes to one, so it can be turned off.
const KEY = 'alek-weather-school-closures'

let on = (() => { try { return localStorage.getItem(KEY) !== 'off' } catch { return true } })()
const listeners = new Set()

export function setSchoolClosures(next) {
  on = next
  try { localStorage.setItem(KEY, next ? 'on' : 'off') } catch { /* not remembered, that's all */ }
  listeners.forEach((l) => l())
}

const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l) }
const read = () => on

export const useSchoolClosures = () => useSyncExternalStore(subscribe, read, read)
