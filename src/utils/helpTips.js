import { useSyncExternalStore } from 'react'

// The desktop layout's help: one ? on the map, whose card covers these topics. Here is
// whether the person has hidden it, and the topic Settings asked to show next. Kept apart
// from the card itself so Settings can list the topics without loading their pictures.

export const HELP_TOPICS = [
  { id: 'radar', short: 'Radar', title: 'The radar map', desc: 'Moving around the map and playing the radar loop.' },
  { id: 'layers', short: 'Layers', title: 'Radar sites and layers', desc: 'Locking onto a radar site, alert areas and the storm outlook.' },
  { id: 'alerts', short: 'Alerts', title: 'Weather alerts', desc: 'What a warning, watch and advisory mean, and where to read them.' },
  { id: 'place', short: 'Location', title: 'The location card', desc: 'Saving a place, making it Home and switching places.' },
]

const KEY = 'alek-weather-help-hidden'

// Kept as a list from when every topic had a ? of its own: hiding them all counts.
// Alerts took the place of a topic called logo.
let hidden = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) && HELP_TOPICS.every((h) => v.includes(h.id) || (h.id === 'alerts' && v.includes('logo')))
  } catch { return false }
})()
let pending = null
let version = 0
const subs = new Set()

const changed = () => {
  version++
  subs.forEach((fn) => fn())
}
const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(hidden ? HELP_TOPICS.map((h) => h.id) : [])) } catch { /* storage off */ }
}
const subscribe = (fn) => {
  subs.add(fn)
  return () => subs.delete(fn)
}

export function useHelpGuide() {
  useSyncExternalStore(subscribe, () => version)
  return { hidden, pending }
}

// The ? goes away until Settings brings it back.
export function hideHelpGuide() {
  hidden = true
  save()
  changed()
}

// From Settings: bring the ? back and open its card on this topic as soon as it's on screen.
export function showHelpTip(topic) {
  if (hidden) { hidden = false; save() }
  pending = topic
  changed()
}

export function takeHelpTip(topic) {
  if (pending !== topic) return false
  pending = null
  changed()
  return true
}
