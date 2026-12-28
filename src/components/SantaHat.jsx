import hat from '../assets/icons/santa-hat.webp?inline'

// Where the hat sits on each drawing, in its 32 by 32 box: the middle of the brim, then the lean.
const RAIN_CLOUD = [21.4, 4.6, 14]
const SEAT = {
  sun: [17.8, 9, 14],
  sunSmall: [16.6, 9.6, 14],
  moon: [18, 5, 14],
  sunCloud: [21.4, 13.6, 14],
  cloud: [21.4, 8.8, 14],
  sunRain: [21.8, 6.4, 14],
  snowflake: [16.6, 4.6, 10],
  therm: [9, 6, -24],
  fog: [20, 7, 14],
  moonCloud: [21.4, 13.6, 14],
  moonRain: [21.8, 6.4, 14],
  haze: [18, 6.4, 14],
  hazeNight: [15, 4, -8],
  wind: [24, 5.4, 14],
}
// The outline thermometer stands upright.
const LINE_SEAT = { therm: [16.6, 5, 10] }
const SIZE = 15

/** A Santa hat for a weather icon, drawn inside its svg so the two scale together. */
export function SantaHat({ id, line }) {
  const [x, y, lean] = (line && LINE_SEAT[id]) || SEAT[id] || RAIN_CLOUD
  return (
    <g className="santa-hat" transform={`translate(${x} ${y}) rotate(${lean}) scale(${SIZE / 32})`}>
      {line ? (
        <>
          <path className="li-shape li-hat" d="M-7.6 -2.6C-6.6 -7 -5.4 -10.6 -4.2 -13.4C-2.2 -18 5.6 -20.6 8.4 -17.4C10 -15.4 10.8 -13.2 12 -11.2C9.6 -11.4 8 -12 6.8 -12.8C6 -9.4 6.4 -5.6 7 -2.6Z" />
          <rect className="li-shape li-hat-fur" x="-10.2" y="-2.8" width="20.4" height="6.4" rx="3.2" />
          <circle className="li-shape li-hat-fur" cx="12.4" cy="-8.6" r="2.9" />
        </>
      ) : <image href={hat} x="-15.8" y="-26.2" width="32" height="32" />}
    </g>
  )
}
