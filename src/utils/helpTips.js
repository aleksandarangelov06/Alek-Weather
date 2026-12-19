import { useSyncExternalStore } from 'react'

// The ? help cards on the desktop layout: which ones the person has hidden,
// and the one Settings asked to show next. Kept apart from the cards themselves
// so Settings can list them without loading their pictures.

export const HELP_TOPICS = [
  { id: 'radar', title: 'The radar map', desc: 'Moving around the map and playing the radar loop.' },
  { id: 'layers', title: 'Radar sites and layers', desc: 'Locking onto a radar site, alert areas and the storm outlook.' },
  { id: 'logo', title: 'The Alek Weather logo', desc: 'Getting back to Home, and how it shows the weather and alerts.' },
  { id: 'place', title: 'The location card', desc: 'Saving a place, making it Home and switching places.' },
]

const KEY = 'alek-weather-help-hidden'

let hidden = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return new Set(Array.isArray(v) ? v : [])
  } catch { return new Set() }
})()
let pending = null
let version = 0
const subs = new Set()

const changed = () => {
  version++
  subs.forEach((fn) => fn())
}
const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify([...hidden])) } catch { /* storage off */ }
}
const subscribe = (fn) => {
  subs.add(fn)
  return () => subs.delete(fn)
}

export function useHelpTip(topic) {
  useSyncExternalStore(subscribe, () => version)
  return { hidden: hidden.has(topic), pending: pending === topic }
}

// "Hide this tip": the ? goes away until Settings brings it back.
export function hideHelpTip(topic) {
  hidden = new Set(hidden).add(topic)
  save()
  changed()
}

// From Settings: bring the ? back and open its card as soon as it's on screen.
export function showHelpTip(topic) {
  if (hidden.has(topic)) {
    hidden = new Set(hidden)
    hidden.delete(topic)
    save()
  }
  pending = topic
  changed()
}

export function takeHelpTip(topic) {
  if (pending !== topic) return false
  pending = null
  changed()
  return true
}
