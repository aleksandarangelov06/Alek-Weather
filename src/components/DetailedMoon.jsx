import { memo, useId } from 'react'

// A drawn Moon in its current phase: the near side's maria and best-known craters
// roughly where they really are, limb darkening, a soft terminator, and the unlit
// part faintly showing by earthshine. All vector and filters, nothing to download.
// Drawn in a 200-unit box; `size` scales it.

const C = 100
const R = 96

// Maria, as clusters of overlapping ellipses (x, y, rx, ry in units of the radius,
// north up, as seen from the northern hemisphere), blurred into one soft shape.
const MARIA = [
  // Oceanus Procellarum, the big western sea
  [[-0.62, -0.05, 0.22, 0.42], [-0.5, 0.18, 0.2, 0.26], [-0.72, -0.3, 0.14, 0.2], [-0.42, -0.12, 0.14, 0.2]],
  // Mare Imbrium
  [[-0.3, -0.4, 0.27, 0.22], [-0.16, -0.48, 0.14, 0.13]],
  // Mare Frigoris, the thin band in the north
  [[-0.1, -0.7, 0.36, 0.07], [0.22, -0.68, 0.16, 0.06]],
  // Mare Serenitatis
  [[0.17, -0.38, 0.16, 0.15]],
  // Mare Vaporum and Sinus Medii
  [[0.0, -0.2, 0.09, 0.07], [-0.02, -0.02, 0.07, 0.05]],
  // Mare Tranquillitatis
  [[0.34, -0.1, 0.18, 0.15], [0.26, 0.03, 0.1, 0.1]],
  // Mare Crisium
  [[0.66, -0.3, 0.1, 0.12]],
  // Mare Fecunditatis
  [[0.58, 0.12, 0.1, 0.16]],
  // Mare Nectaris
  [[0.36, 0.28, 0.08, 0.09]],
  // Mare Nubium and Mare Cognitum
  [[-0.2, 0.36, 0.17, 0.13], [-0.32, 0.2, 0.1, 0.08]],
  // Mare Humorum
  [[-0.5, 0.42, 0.09, 0.09]],
]

// Named craters: x, y, radius (units of the moon's radius), and how bright the floor is.
const NAMED_CRATERS = [
  { x: -0.13, y: 0.72, r: 0.045, bright: 0.9, rays: true },   // Tycho
  { x: -0.3, y: -0.1, r: 0.05, bright: 0.65, rays: 'faint' }, // Copernicus
  { x: -0.56, y: -0.05, r: 0.028, bright: 0.7 },              // Kepler
  { x: -0.68, y: -0.34, r: 0.022, bright: 1 },                // Aristarchus
  { x: -0.06, y: -0.78, r: 0.05, bright: 0.25 },              // Plato
  { x: 0.03, y: 0.45, r: 0.06, bright: 0.35 },                // Albategnius
  { x: 0.5, y: 0.38, r: 0.045, bright: 0.45 },                // Theophilus
  { x: -0.04, y: 0.58, r: 0.04, bright: 0.4 },                // Purbach
]

// Small highland craters, the same every time.
function seeded(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const SMALL_CRATERS = (() => {
  const rand = seeded(1969)
  const out = []
  while (out.length < 46) {
    const x = rand() * 2 - 1
    const y = rand() * 2 - 1
    const d = Math.hypot(x, y)
    if (d > 0.92) continue
    // Mostly the bright southern highlands and the east, like the real thing.
    if (y < 0.1 && x < 0.1 && rand() < 0.75) continue
    out.push({ x, y, r: 0.012 + rand() * rand() * 0.04, bright: 0.2 + rand() * 0.4 })
  }
  return out
})()

/** The lit part of the disc, a little oversized so the blur softens only the terminator. */
function litPath(phase) {
  const r = R + 8
  const rx = Math.abs(Math.cos(2 * Math.PI * phase)) * r
  const waxing = phase < 0.5
  const limbSweep = waxing ? 1 : 0
  const termSweep = waxing ? (phase < 0.25 ? 0 : 1) : (phase > 0.75 ? 1 : 0)
  return `M ${C} ${C - r} A ${r} ${r} 0 0 ${limbSweep} ${C} ${C + r} A ${rx} ${r} 0 0 ${termSweep} ${C} ${C - r} Z`
}

function Crater({ x, y, r, bright, sun }) {
  const cx = C + x * R, cy = C + y * R, cr = r * R
  // Foreshortened toward the limb.
  const d = Math.min(0.97, Math.hypot(x, y))
  const squash = Math.sqrt(1 - d * d)
  const angle = (Math.atan2(y, x) * 180) / Math.PI
  return (
    <g transform={`rotate(${angle} ${cx} ${cy})`}>
      {/* The wall facing the sun falls in shadow; the far wall catches the light. */}
      <ellipse cx={cx} cy={cy} rx={cr * squash} ry={cr} fill="rgba(70, 64, 56, 0.32)" />
      <ellipse
        cx={cx - sun * cr * 0.22 * squash * Math.cos((angle * Math.PI) / 180)}
        cy={cy + sun * cr * 0.22 * Math.sin((angle * Math.PI) / 180)}
        rx={cr * squash * 0.78} ry={cr * 0.78}
        fill={`rgba(250, 247, 238, ${0.18 + bright * 0.4})`}
      />
      <ellipse cx={cx} cy={cy} rx={cr * squash} ry={cr} fill="none" stroke="rgba(255, 252, 244, 0.22)" strokeWidth={Math.max(0.4, cr * 0.18)} />
    </g>
  )
}

function Rays({ x, y, faint }) {
  const cx = C + x * R, cy = C + y * R
  const rand = seeded(Math.round((x + 2) * 1000 + (y + 2) * 7))
  const rays = []
  const n = faint ? 9 : 16
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand() * 0.35
    const len = R * (faint ? 0.12 + rand() * 0.12 : 0.25 + rand() * 0.55)
    rays.push(
      <line
        key={i}
        x1={cx} y1={cy}
        x2={cx + Math.cos(a) * len} y2={cy + Math.sin(a) * len}
        stroke="rgba(255, 252, 240, 1)"
        strokeWidth={faint ? 1.2 : 1.6 + rand() * 1.4}
        strokeLinecap="round"
        opacity={faint ? 0.18 : 0.12 + rand() * 0.16}
      />,
    )
  }
  return <g>{rays}</g>
}

export const DetailedMoon = memo(function DetailedMoon({ phase, south = false, size = 104, className = '' }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const u = (name) => `${id}-${name}`
  const url = (name) => `url(#${u(name)})`
  // Sunlight comes from the right while waxing (as seen from the north), the left while waning.
  const sun = phase < 0.5 ? 1 : -1

  const surface = (
    <g clipPath={url('disc')}>
      <circle cx={C} cy={C} r={R} fill={url('base')} />
      {/* Broad mottling across the highlands. */}
      <rect x={0} y={0} width={200} height={200} filter={url('mottle')} opacity={0.5} />
      <g filter={url('soft')} fill="#7d786f" opacity={0.78}>
        {MARIA.flatMap((sea, i) => sea.map(([x, y, rx, ry], j) => (
          <ellipse key={`${i}-${j}`} cx={C + x * R} cy={C + y * R} rx={rx * R} ry={ry * R} />
        )))}
      </g>
      <g filter={url('rays')}>
        {NAMED_CRATERS.filter(c => c.rays).map((c, i) => <Rays key={i} x={c.x} y={c.y} faint={c.rays === 'faint'} />)}
      </g>
      {SMALL_CRATERS.map((c, i) => <Crater key={`s${i}`} {...c} sun={sun} />)}
      {NAMED_CRATERS.map((c, i) => <Crater key={`n${i}`} {...c} sun={sun} />)}
      {/* Fine grain over everything. */}
      <rect x={0} y={0} width={200} height={200} filter={url('grain')} opacity={0.55} />
      {/* Limb darkening. */}
      <circle cx={C} cy={C} r={R} fill={url('limb')} />
    </g>
  )

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      className={`detailed-moon${className ? ` ${className}` : ''}`}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={u('disc')}><circle cx={C} cy={C} r={R} /></clipPath>
        <radialGradient id={u('base')} cx="46%" cy="44%" r="60%">
          <stop offset="0" stopColor="#ebe7dc" />
          <stop offset="0.7" stopColor="#d9d4c6" />
          <stop offset="1" stopColor="#c2bcac" />
        </radialGradient>
        <radialGradient id={u('limb')} cx="50%" cy="50%" r="50%">
          <stop offset="0.62" stopColor="#3a352c" stopOpacity="0" />
          <stop offset="0.9" stopColor="#3a352c" stopOpacity="0.16" />
          <stop offset="1" stopColor="#3a352c" stopOpacity="0.38" />
        </radialGradient>
        <filter id={u('soft')} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3.2" />
        </filter>
        <filter id={u('rays')} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="1.1" />
        </filter>
        <filter id={u('grain')} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" />
          <feColorMatrix values="0 0 0 0 0.28  0 0 0 0 0.26  0 0 0 0 0.22  0 0 0 -1.1 0.62" />
        </filter>
        <filter id={u('mottle')} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="3" seed="3" />
          <feColorMatrix values="0 0 0 0 0.42  0 0 0 0 0.4  0 0 0 0 0.35  0 0 0 -1.6 0.95" />
        </filter>
        <filter id={u('terminator')} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3.5" />
        </filter>
        <mask id={u('lit')}>
          <path d={litPath(phase)} fill="#fff" filter={url('terminator')} />
        </mask>
      </defs>

      <g transform={south ? `rotate(180 ${C} ${C})` : undefined}>
        {/* Earthshine: the whole face, faint and cool, under the dark. */}
        <g opacity={0.95}>
          {surface}
          <circle cx={C} cy={C} r={R} fill="#14171f" opacity={0.86} />
        </g>
        {/* Sunlit. */}
        <g mask={url('lit')}>{surface}</g>
      </g>
    </svg>
  )
})
