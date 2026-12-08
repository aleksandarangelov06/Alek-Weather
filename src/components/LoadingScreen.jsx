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

function linePool() {
  const hour = new Date().getHours()
  return LINES.concat(hour >= 6 && hour < 20 ? DAY_LINES : NIGHT_LINES)
}

function pickFresh(pool, recent) {
  const fresh = pool.filter((line) => !recent.includes(line))
  const from = fresh.length ? fresh : pool
  return from[Math.floor(Math.random() * from.length)]
}

function useLoadingLines() {
  const [first] = useState(() => pickFresh(linePool(), []))
  const [lines, setLines] = useState(() => [{ id: 0, text: first, out: false }])
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    const started = performance.now()
    const pool = linePool()
    const recent = [first]
    const recentSlow = []
    let id = 0
    let timer = 0
    const show = (text) => {
      id += 1
      const next = { id, text, out: false }
      setLines((current) => [{ ...current[current.length - 1], out: true }, next])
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
    return () => clearTimeout(timer)
  }, [first])

  return { lines, slow }
}

export function LoadingScreen() {
  const hostRef = useRef(null)
  const stageRef = useRef(null)
  const { lines, slow } = useLoadingLines()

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
          {lines.map((line) => (
            <span
              key={line.id}
              className={`loading-cycle-line${line.out ? ' loading-cycle-line--out' : line.id > 0 ? ' loading-cycle-line--in' : ''}`}
            >
              {line.text}
            </span>
          ))}
        </p>
      </div>
      <span className="loading-cycle-sr">
        {slow ? 'Loading weather. This is taking a little longer.' : 'Loading weather'}
      </span>
    </div>
  )
}
