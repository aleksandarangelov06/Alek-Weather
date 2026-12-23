// Around the play button while radar loads. It fills with the share of tiles in, set on it as --ring by WeatherRadar, and
// closes once `full`.
export function RadarRing({ on, full, ringRef }) {
  return (
    <svg
      ref={ringRef}
      className={`radar-ring${on ? ' radar-ring--on' : ''}${full ? ' radar-ring--full' : ''}`}
      aria-hidden="true"
    >
      <rect className="radar-ring-track" />
      <rect className="radar-ring-fill" pathLength="100" />
    </svg>
  )
}
