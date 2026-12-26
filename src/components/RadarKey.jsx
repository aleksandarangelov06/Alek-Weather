import { HAIL_COLOR, RADAR_OPACITY, RAIN_STEPS, SNOW_STEPS } from '../utils/radarColors'

const GROUPS = [
  ['Rain', RAIN_STEPS.map(([, color]) => color)],
  ['Hail', [HAIL_COLOR]],
  ['Snow', SNOW_STEPS.map(([, color]) => color)],
]

// The radar's key: each kind's colors, light to heavy, as see-through as they are on the map.
export function RadarKey({ className = '' }) {
  return (
    <div className={`radar-legend ${className}`} role="img" aria-label="Colors for rain, hail and snow, light to heavy">
      {GROUPS.map(([name, colors]) => (
        <div key={name} className="radar-legend-group" style={{ flexGrow: colors.length }}>
          <span className="radar-legend-lbl">{name}</span>
          <div className="radar-legend-blocks">
            {colors.map((color) => (
              <div key={color} className="radar-legend-block" style={{ background: color, opacity: RADAR_OPACITY }} />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
