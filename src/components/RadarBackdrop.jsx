import { useEffect, useRef } from 'react'
import { STORM_LEVELS, noise, stormAt, traceBand } from '../utils/stormField'

// What the radar card shows while it loads: the redesign's map sketch (roads crossing
// near the location, range rings around it) on the play button's colour, the roads
// swaying a little and a storm passing over. It fades out once the base map is in (`done`).
const ROADS = [
  'M -40 40 C 90 70, 160 95, 200 110 S 330 150, 440 175',
  'M -40 190 C 80 160, 150 128, 200 110 S 320 50, 440 28',
  'M 120 -20 C 150 40, 180 80, 200 110 S 250 190, 270 250',
  'M 300 -20 C 330 60, 370 120, 440 140',
  'M -40 120 C 20 110, 60 135, 90 240',
]

// How far a road's points wander from where they are drawn, in the sketch's units, and
// how many times a second each heads somewhere new.
const SWAY = 11
const SWAY_RATE = 0.4

// A road with every point wandering on its own, so the line bends rather than slides.
// The crossing stays put: the roads meet there, under the location's dot.
function swayed(road, i, t) {
  let k = 0
  return road.replace(/(-?\d+) (-?\d+)/g, (point, x, y) => {
    const seed = i * 50 + k++ * 7
    if (point === '200 110') return point
    const dx = (noise(t * SWAY_RATE, seed) - 0.5) * 2 * SWAY
    const dy = (noise(t * SWAY_RATE, seed + 3) - 0.5) * 2 * SWAY
    return `${(+x + dx).toFixed(2)} ${(+y + dy).toFixed(2)}`
  })
}

const FRAME_MS = 1000 / 30
const GRID_POINTS = 2600
// The fade once the map is in (.radar-backdrop--done).
const FADE_MS = 450

function Storm({ done, roadsRef }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!ctx) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let w = 0, h = 0, step = 1, cols = 0, rows = 0, scale = 1, grid = null
    let raf = 0, last = -Infinity, seen = false

    const draw = (now) => {
      if (!grid) return
      // The page's own clock, so the storm carries on from where it was when one
      // loading card hands over to the next.
      const t = still ? 0 : now / 1000
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          grid[r * cols + c] = stormAt((c * step - w / 2) / scale, (r * step - h / 2) / scale, t)
        }
      }
      ctx.clearRect(0, 0, w, h)
      for (const level of STORM_LEVELS) {
        ctx.beginPath()
        traceBand(ctx, grid, cols, rows, step, level)
        ctx.fill()
      }
    }

    const measure = () => {
      w = canvas.clientWidth
      h = canvas.clientHeight
      if (!w || !h) { grid = null; return }
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const style = getComputedStyle(canvas)
      ctx.fillStyle = style.color
      ctx.globalAlpha = parseFloat(style.getPropertyValue('--storm-band')) || 0.17
      scale = Math.sqrt((w * h) / (400 * 220))
      step = Math.sqrt((w * h) / GRID_POINTS)
      cols = Math.ceil(w / step) + 1
      rows = Math.ceil(h / step) + 1
      grid = new Float32Array(cols * rows)
      if (seen) draw(performance.now())
    }

    measure()
    const sizes = new ResizeObserver(measure)
    sizes.observe(canvas)
    // Below the screen, as it is at launch, it isn't drawn at all.
    const sight = new IntersectionObserver((entries) => {
      const was = seen
      seen = entries.at(-1).isIntersecting
      if (seen && !was) draw(performance.now())
    })
    sight.observe(canvas)
    const tick = (now) => {
      raf = requestAnimationFrame(tick)
      if (!seen) return // below the screen: nobody to draw for
      if (now - last < FRAME_MS - 4) return
      last = now
      draw(now)
      const roads = roadsRef.current?.children ?? []
      for (let i = 0; i < roads.length; i++) roads[i].setAttribute('d', swayed(ROADS[i], i, now / 1000))
    }
    if (!still) raf = requestAnimationFrame(tick)
    const stop = () => { cancelAnimationFrame(raf); sizes.disconnect(); sight.disconnect() }
    // Once faded out there is nothing left to draw for.
    const fade = done ? setTimeout(stop, FADE_MS + 50) : 0
    return () => { clearTimeout(fade); stop() }
  }, [done, roadsRef])

  return <canvas ref={canvasRef} className="radar-backdrop-storm" />
}

export function RadarBackdrop({ done = false }) {
  const roadsRef = useRef(null)
  return (
    <div className={`radar-backdrop${done ? ' radar-backdrop--done' : ''}`} aria-hidden="true">
      <svg viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice">
        <g className="radar-backdrop-rings">
          <circle cx="200" cy="110" r="38" />
          <circle cx="200" cy="110" r="80" />
        </g>
        <g ref={roadsRef}>
          {ROADS.map((d) => <path key={d} d={d} className="radar-backdrop-line" />)}
        </g>
      </svg>
      <Storm done={done} roadsRef={roadsRef} />
      <span className="radar-backdrop-dot" />
    </div>
  )
}
