import { useEffect, useRef } from 'react'
import { WeatherIcon } from './WeatherIcon'

const IN_VIEW = 0.6      // how much of the icon has to be on screen
const LOOK_AGAIN_MS = 120
// While one of these is up, something covers the page or it is still fading in.
const COVERS = ':root[data-boot], :root[data-booting], .app--splash-cover, .app--splash-exit, .app--splash-handoff, .app--web-splash'

let observer = null
let waiting = []
let timer = null

function land() {
  timer = null
  const covered = !!document.querySelector(COVERS)
  const ready = waiting.filter((el) => !covered && !el.closest('.web-panel--entering'))
  waiting = waiting.filter((el) => !ready.includes(el))
  // Icons that arrive together land one after another.
  ready.forEach((el, k) => {
    el.style.setProperty('--land-n', k)
    el.setAttribute('data-landed', '')
    observer?.unobserve(el)
  })
  if (waiting.length) timer = setTimeout(land, LOOK_AGAIN_MS)
}

function onSeen(entries) {
  for (const { target, isIntersecting } of entries) {
    waiting = waiting.filter((el) => el !== target)
    if (isIntersecting) waiting.push(target)
  }
  if (waiting.length && !timer) land()
}

/**
 * A weather icon in a list of days: it plays once, the first time it can really be seen,
 * then rests, so only the main icon keeps moving (`.lands` in 05-current.css).
 */
export function LandingIcon({ id, className, title, hat }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (typeof IntersectionObserver === 'undefined') { el.setAttribute('data-landed', ''); return }
    observer ??= new IntersectionObserver(onSeen, { threshold: IN_VIEW })
    observer.observe(el)
    return () => {
      observer.unobserve(el)
      waiting = waiting.filter((w) => w !== el)
    }
  }, [])
  return <span ref={ref} className={`${className} lands`} title={title}><WeatherIcon id={id} hat={hat} /></span>
}
