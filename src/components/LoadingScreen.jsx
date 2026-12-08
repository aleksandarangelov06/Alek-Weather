import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cloneBootStage, startBootCycle } from '../utils/bootStage'
import { handOffLoadingStage } from '../utils/iconHandoff'

const LINES = [
  'Inspecting the sky',
  'Scanning ahead',
  'Looking for clouds',
  'Reading the radar',
  'Checking the wind',
  'Counting raindrops',
  'Asking the clouds',
  'Watching the horizon',
  'Measuring the breeze',
  'Tracking the weather',
  'Charting the skies',
  'Feeling for rain',
  'Reading the barometer',
  'Following the jet stream',
  'Mapping the pressure',
  'Sampling the air',
  'Checking the humidity',
  'Listening for thunder',
  'Studying the satellites',
  'Gauging the temperature',
  'Weighing the clouds',
  'Plotting the week ahead',
  'Sorting out the showers',
  'Deciding on umbrellas',
  'Spotting the fronts',
  'Peering into tomorrow',
  'Counting snowflakes',
  'Checking the dew point',
  'Looking past the clouds',
  'Polishing the forecast',
]
const DAY_LINES = [
  'Peeking at the sun',
  'Following the sunshine',
  'Measuring the sunshine',
  'Squinting at the sun',
  'Checking the UV',
  'Chasing the daylight',
]
const NIGHT_LINES = [
  'Looking for stars',
  'Checking on the moon',
  'Watching the night sky',
  'Counting the stars',
  'Scanning the dark skies',
  'Waiting on the sunrise',
]
const SLOW_LINES = [
  'Taking a little longer',
  'Still working on it',
  'Hang tight',
  'The forecast is on its way',
  'The clouds are being shy',
  'Still gathering the data',
  'Waiting on the forecast',
  'Good weather takes time',
  'Worth the wait, hopefully',
]

const SWAP_MS = 2400        // a new line this often
const SLOW_AFTER_MS = 7000  // when it switches to SLOW_LINES
const SLOW_SWAP_MS = 3600   // and how often those change (slower: less fidgety)
const RECENT = 4            // lines not reused until this many others have shown
const ROLL_MS = 700         // one line rolling up into place
const ROLL_EASE = 'cubic-bezier(0.45, 0, 0.15, 1)'
const FADE_OUT_MS = 200     // reduced motion: the line fades out, then in with the new text
const FADE_IN_MS = 300

function linePool() {
  const hour = new Date().getHours()
  return LINES.concat(hour >= 6 && hour < 20 ? DAY_LINES : NIGHT_LINES)
}

function pickFresh(pool, recent) {
  const fresh = pool.filter((line) => !recent.includes(line))
  const from = fresh.length ? fresh : pool
  return from[Math.floor(Math.random() * from.length)]
}

function lineEl(text) {
  const el = document.createElement('span')
  el.className = 'loading-cycle-line'
  el.textContent = text
  return el
}

// The lines roll through a masked window like a ticker: the next one is added below the
// current one and the whole reel slides up one line, as one movement. Driven with the
// Web Animations API straight on the DOM, so a swap never waits on a React render.
function useLoadingTicker(reelRef) {
  const [slow, setSlow] = useState(false)

  useLayoutEffect(() => {
    const reel = reelRef.current
    if (!reel) return
    const started = performance.now()
    const pool = linePool()
    const first = pickFresh(pool, [])
    const recent = [first]
    const recentSlow = []
    const still = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    let timer = 0
    let anim = null
    reel.replaceChildren(lineEl(first))

    // Ends any swap still running, leaving just the newest line.
    const settle = () => {
      anim?.cancel()
      anim = null
      while (reel.childElementCount > 1) reel.firstElementChild.remove()
    }

    const roll = (text) => {
      const prev = reel.lastElementChild
      const next = lineEl(text)
      reel.appendChild(next)
      const distance = next.offsetTop - prev.offsetTop
      const run = reel.animate(
        [{ transform: 'none' }, { transform: `translateY(${-distance}px)` }],
        { duration: ROLL_MS, easing: ROLL_EASE, fill: 'forwards' },
      )
      anim = run
      // Dropping the old line and the reel's offset in the same task: no frame between.
      run.finished.then(() => { if (anim === run) settle() }, () => {})
    }

    const fade = (text) => {
      const line = reel.lastElementChild
      const out = line.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_OUT_MS, easing: 'ease-in', fill: 'forwards' })
      anim = out
      out.finished.then(() => {
        if (anim !== out) return
        line.textContent = text
        out.cancel()
        anim = line.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_IN_MS, easing: 'ease-out' })
      }, () => {})
    }

    const show = (text) => {
      settle()
      if (typeof reel.animate !== 'function') reel.lastElementChild.textContent = text
      else if (still) fade(text)
      else roll(text)
    }

    const tick = () => {
      const elapsed = performance.now() - started
      if (elapsed >= SLOW_AFTER_MS - 50) {
        let text = SLOW_LINES[0]
        if (recentSlow.length) text = pickFresh(SLOW_LINES.slice(1), recentSlow)
        else setSlow(true)
        recentSlow.push(text)
        if (recentSlow.length > RECENT) recentSlow.shift()
        show(text)
        timer = setTimeout(tick, SLOW_SWAP_MS)
        return
      }
      const text = pickFresh(pool, recent)
      recent.push(text)
      if (recent.length > RECENT) recent.shift()
      show(text)
      timer = setTimeout(tick, Math.min(SWAP_MS, SLOW_AFTER_MS - (performance.now() - started)))
    }
    timer = setTimeout(tick, Math.min(SWAP_MS, SLOW_AFTER_MS))
    return () => {
      clearTimeout(timer)
      anim?.cancel()
      anim = null
      reel.replaceChildren()
    }
  }, [reelRef])

  return slow
}

export function LoadingScreen() {
  const hostRef = useRef(null)
  const stageRef = useRef(null)
  const reelRef = useRef(null)
  const slow = useLoadingTicker(reelRef)

  // Going: the stage stays a moment, fading, as the forecast's icon flies out of it.
  // A layout cleanup, so it moves while still on screen, before the page paints.
  useLayoutEffect(() => () => {
    const stage = stageRef.current
    if (stage && handOffLoadingStage(stage)) stageRef.current = null
  }, [])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const root = document.documentElement
    let raf = 0
    let watch = null
    const place = () => {
      raf = requestAnimationFrame(() => {
        raf = requestAnimationFrame(() => {
          const stage = cloneBootStage()
          if (!stage) return
          host.appendChild(stage)
          startBootCycle(stage)
          stageRef.current = stage
        })
      })
    }
    if (root.dataset.boot === 'cover') {
      watch = new MutationObserver(() => {
        if (root.dataset.boot === 'cover') return
        watch.disconnect()
        watch = null
        place()
      })
      watch.observe(root, { attributes: true, attributeFilter: ['data-boot'] })
    } else {
      place()
    }
    return () => {
      watch?.disconnect()
      cancelAnimationFrame(raf)
      // Unless it was handed off above, which removes it itself.
      stageRef.current?.remove()
      stageRef.current = null
    }
  }, [])

  return (
    <div className="loading-screen loading-cycle" role="status">
      <div ref={hostRef} className="loading-cycle-host" />
      <div className="loading-cycle-text" aria-hidden="true">
        <p className="loading-cycle-headline">
          {/* Filled and animated by useLoadingTicker; React leaves its children alone. */}
          <span ref={reelRef} className="loading-cycle-reel" />
        </p>
      </div>
      <span className="loading-cycle-sr">
        {slow ? 'Loading weather. This is taking a little longer.' : 'Loading weather'}
      </span>
    </div>
  )
}
