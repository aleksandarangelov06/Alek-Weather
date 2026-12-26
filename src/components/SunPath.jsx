import { useId } from 'react'
import { sunAltitude } from '../utils/sunTimes'
import { SUN_ORANGE, SUN_YELLOW } from '../utils/weatherCodes'

// The sun's real path through today, midnight to midnight: above the horizon from
// sunrise to sunset and below it through the night, with the sun where it is now.
// The Sun views' big chart (the Details cover, and the web Details page).

const W = 480
const H = 124
const PAD = 10
const HORIZON = 82
const UP = 68    // height for the day's highest sun
const DOWN = 34  // the deepest the night side goes (it flattens out towards this)
const STEP = 6   // minutes between points along the curve

export function SunPath({ dateIso, latitude, rise, set, now, mono = false }) {
  const u = useId().replace(/:/g, '')
  const noon = (rise + set) / 2
  const altitude = sunAltitude(dateIso, latitude ?? 0, noon)
  // One scale above the horizon; below, the same slope at the horizon easing off, so
  // the night side reads as night without taking over the chart.
  const k = UP / Math.max(altitude(noon), 15)
  const y = (alt) => (alt >= 0 ? HORIZON - alt * k : HORIZON + DOWN * Math.tanh((-alt * k) / DOWN))
  const x = (min) => PAD + (min / 1440) * (W - 2 * PAD)

  let line = ''
  for (let m = 0; m <= 1440; m += STEP) line += `${m ? 'L' : 'M'}${x(m).toFixed(1)} ${y(altitude(m)).toFixed(1)}`
  const area = `${line}L${x(1440)} ${HORIZON}L${x(0)} ${HORIZON}Z`

  const nowAlt = altitude(now)
  const up = nowAlt >= 0
  const sx = x(now)
  const sy = y(nowAlt)
  const warm = mono ? 'currentColor' : SUN_ORANGE
  const bright = mono ? 'currentColor' : SUN_YELLOW
  const hasRiseSet = set > rise

  return (
    <svg className="sun-path" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <defs>
        <clipPath id={`${u}-above`}><rect x="0" y="0" width={W} height={HORIZON} /></clipPath>
        <clipPath id={`${u}-below`}><rect x="0" y={HORIZON} width={W} height={H - HORIZON} /></clipPath>
        {/* Orange low in the sky, yellow towards noon. */}
        <linearGradient id={`${u}-stroke`} gradientUnits="userSpaceOnUse" x1={x(rise)} x2={x(set)} y1="0" y2="0">
          <stop offset="0" stopColor={warm} />
          <stop offset="0.5" stopColor={bright} />
          <stop offset="1" stopColor={warm} />
        </linearGradient>
        <linearGradient id={`${u}-day`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={bright} stopOpacity={mono ? 0.12 : 0.28} />
          <stop offset="1" stopColor={warm} stopOpacity="0.02" />
        </linearGradient>
        {/* Twilight: a warm glow just under the horizon, fading into the night. */}
        <linearGradient id={`${u}-night`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={warm} stopOpacity={mono ? 0.08 : 0.14} />
          <stop offset="0.5" stopColor={warm} stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`${u}-glow`}>
          <stop offset="0" stopColor={bright} stopOpacity="0.55" />
          <stop offset="1" stopColor={bright} stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect className="sun-path-night" x="0" y={HORIZON} width={W} height={H - HORIZON} fill={`url(#${u}-night)`} />
      <path d={area} fill={`url(#${u}-day)`} clipPath={`url(#${u}-above)`} />
      <path className="sun-path-line sun-path-line--night" d={line} clipPath={`url(#${u}-below)`} />
      <path className="sun-path-line sun-path-line--day" d={line} stroke={`url(#${u}-stroke)`} clipPath={`url(#${u}-above)`} />
      <line className="sun-path-horizon" x1="0" y1={HORIZON} x2={W} y2={HORIZON} />
      {hasRiseSet && (
        <>
          <circle className="sun-path-mark" cx={x(rise)} cy={HORIZON} r="3" fill={warm} />
          <circle className="sun-path-mark" cx={x(set % 1440)} cy={HORIZON} r="3" fill={warm} />
        </>
      )}

      {up && <circle cx={sx} cy={sy} r="24" fill={`url(#${u}-glow)`} />}
      <circle
        className={`sun-path-sun${up ? '' : ' sun-path-sun--down'}`}
        cx={sx} cy={sy} r="8"
        fill={up ? bright : 'currentColor'}
      />
    </svg>
  )
}
