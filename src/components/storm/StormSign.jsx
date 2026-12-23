// The signs at the middle of the Storm Center's mark, one per kind of storm (`sign` in
// stormCenterState). Drawn for the mark: solid, sharp-ended and few-lined, to hold up at 10px.
// The parts are separate so the opening (StormIntro.css) can move them.
const line = { fill: 'none', stroke: 'currentColor' }
const ARMS = [0, 60, 120, 180, 240, 300]

const SIGNS = {
  thunder: <path d="M64 0 L29 54 L49 54 L36 100 L71 46 L51 46 Z" />,
  snow: ARMS.map((a) => (
    <path key={a} {...line} strokeWidth="9" d="M50 50 V2 M33 11 L50 28 L67 11" transform={`rotate(${a} 50 50)`} />
  )),
  ice: (
    <>
      <path d="M8 8 H36 L25 62 Z" />
      <path d="M34 8 H66 L50 100 Z" />
      <path d="M64 8 H92 L76 74 Z" />
    </>
  ),
  rain: (
    <>
      <path d="M38 4 L27 42 A9 9 0 1 1 11 36 Z" />
      <path d="M66 30 L54 74 A10 10 0 1 1 36 67 Z" />
      <path d="M94 8 L83 46 A9 9 0 1 1 67 40 Z" />
    </>
  ),
  flood: [22, 50, 78].map((y) => (
    <path key={y} {...line} strokeWidth="12" d={`M2 ${y + 6} Q14 ${y - 14} 26 ${y} T50 ${y} T74 ${y} T98 ${y - 6}`} />
  )),
  wind: (
    <>
      <path {...line} strokeWidth="10" pathLength="1" d="M4 36 H56 A14 14 0 1 0 42 22" />
      <path {...line} strokeWidth="10" pathLength="1" d="M4 55 H80 A15 15 0 1 0 65 40" />
      <path {...line} strokeWidth="10" pathLength="1" d="M4 74 H50 A11 11 0 1 1 39 85" />
    </>
  ),
  tornado: (
    <>
      <path d="M6 6 H94 L89 19 H11 Z" />
      <path d="M20 26 H86 L79 39 H27 Z" />
      <path d="M34 46 H75 L67 59 H40 Z" />
      <path d="M43 66 H64 L57 79 H46 Z" />
      <path d="M47 85 H55 L44 100 Z" />
    </>
  ),
  hurricane: (
    <>
      <path d="M17 50 C17 22 42 3 81 3 C69 8 61 13 59 19 L38 27 Z" />
      <path d="M17 50 C17 22 42 3 81 3 C69 8 61 13 59 19 L38 27 Z" transform="rotate(180 50 50)" />
      <path fillRule="evenodd" d="M17 50 A33 33 0 1 1 83 50 A33 33 0 1 1 17 50 Z M37 50 A13 13 0 1 0 63 50 A13 13 0 1 0 37 50 Z" />
    </>
  ),
}

/** `kind` is a storm's sign; anything else, or no storm, gets the bolt. */
export function StormSign({ kind, className }) {
  const sign = SIGNS[kind] ? kind : 'thunder'
  return (
    <svg className={`${className} ${className}--${sign}`} viewBox="0 0 100 100" fill="currentColor" aria-hidden="true">
      {SIGNS[sign]}
    </svg>
  )
}
