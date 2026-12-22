import { useEffect, useLayoutEffect, useRef, useState } from 'react'

// One turn of the beam. Its clock starts at the document's zero, so the beam's
// angle at any moment is (document.timeline.currentTime % period) / period turns.
export const SWEEP_PERIOD_MS = 1200
// The Motion setting "Radar sweep" (Settings, Appearance). Off: no beam while
// the radar loads, and the first frame just shows instead of being swept in.
export const RADAR_SWEEP_KEY = 'alek-weather-radar-sweep'
function sweepOff() {
  try { return localStorage.getItem(RADAR_SWEEP_KEY) === 'false' } catch { return false }
}
// The fade once the radar is in (.radar-sweep--done).
const FADE_MS = 450

const BEAM_PX = 512
const BEAM_RGB = '59, 130, 246'

// How far out the beam reaches, as a share of the rotor's radius. The rotor spans
// twice the map's diagonal, so the map's corners sit about halfway out (0.5) when
// the location is centred: the beam is gone by then instead of cut off by the edge.
const FADE_STOPS = [[0, 1], [0.16, 1], [0.3, 0.62], [0.42, 0.24], [0.54, 0]]

function fadeOut(ctx, c) {
  const g = ctx.createRadialGradient(c, c, 0, c, c, c)
  for (const [at, a] of FADE_STOPS) g.addColorStop(at, `rgba(0, 0, 0, ${a})`)
  ctx.globalCompositeOperation = 'destination-in'
  ctx.fillStyle = g
  ctx.fillRect(0, 0, BEAM_PX, BEAM_PX)
  ctx.globalCompositeOperation = 'source-over'
}

function drawBeam(canvas) {
  const ctx = canvas?.getContext('2d')
  if (!ctx) return
  const c = BEAM_PX / 2
  ctx.clearRect(0, 0, BEAM_PX, BEAM_PX)
  drawTrail(ctx, c)
  fadeOut(ctx, c)
}

function drawTrail(ctx, c) {
  const TOP = -Math.PI / 2
  if (ctx.createConicGradient) {
    const g = ctx.createConicGradient(TOP, c, c)
    g.addColorStop(0, `rgba(${BEAM_RGB}, 0)`)
    g.addColorStop(250 / 360, `rgba(${BEAM_RGB}, 0)`)
    g.addColorStop(280 / 360, `rgba(${BEAM_RGB}, 0.04)`)
    g.addColorStop(320 / 360, `rgba(${BEAM_RGB}, 0.16)`)
    g.addColorStop(352 / 360, `rgba(${BEAM_RGB}, 0.42)`)
    g.addColorStop(1, `rgba(${BEAM_RGB}, 0.6)`)
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(c, c, c, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  const TAIL = (110 / 180) * Math.PI
  const steps = 48
  ctx.fillStyle = `rgba(${BEAM_RGB}, 0.02)`
  for (let i = 0; i < steps; i++) {
    ctx.beginPath()
    ctx.moveTo(c, c)
    ctx.arc(c, c, c, TOP - TAIL * (1 - i / steps), TOP)
    ctx.closePath()
    ctx.fill()
  }
}

export function RadarSweep({ done = false, enter = true, anchorRef = null }) {
  const rotorRef = useRef(null)
  const beamRef = useRef(null)
  const turn = useRef(null)
  const [off] = useState(sweepOff)

  useLayoutEffect(() => {
    const rotor = rotorRef.current
    if (!rotor || !rotor.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const a = rotor.animate(
      [{ transform: 'rotate(0turn)' }, { transform: 'rotate(1turn)' }],
      { duration: SWEEP_PERIOD_MS, iterations: Infinity },
    )
    a.startTime = 0
    turn.current = a
    return () => { a.cancel(); turn.current = null }
  }, [])

  useEffect(() => { drawBeam(beamRef.current) }, [])

  useEffect(() => {
    if (!done) {
      if (turn.current) turn.current.startTime = 0
      return
    }
    const t = setTimeout(() => turn.current?.pause(), FADE_MS + 50)
    return () => clearTimeout(t)
  }, [done])

  return (
    <div
      ref={anchorRef}
      className={`radar-sweep${enter ? '' : ' radar-sweep--now'}${done ? ' radar-sweep--done' : ''}`}
      aria-hidden="true"
    >
      {!off && (
        <div className="radar-sweep-rotor" ref={rotorRef}>
          <canvas ref={beamRef} className="radar-sweep-beam" width={BEAM_PX} height={BEAM_PX} />
        </div>
      )}
      {/* The location, over the beam: the map's own marker is under it. */}
      <span className="radar-sweep-dot" />
    </div>
  )
}
