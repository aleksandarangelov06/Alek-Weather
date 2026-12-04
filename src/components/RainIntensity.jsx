import { RAIN_CLASSES } from '../utils/rainRate'
import { formatPrecip } from '../utils/units'
import './RainIntensity.css'

const SOURCE_TEXT = { radar: 'Radar', nowcast: 'Forecast', conditions: 'Conditions' }

// How hard it is raining right now: one vertical bar on the four standard rain
// classes, filled to the real reading. It rises and falls a little around that
// level so it reads as live (heavier rain moves more); the number is exact.
export function RainIntensity({ rate, units }) {
  if (!rate) return null
  const { inHr, cls, source, position } = rate
  const level = RAIN_CLASSES.indexOf(cls)
  const pct = Math.max(position * 100, 4)
  const rateText = `${formatPrecip(inHr, units)}/hr`

  return (
    <div
      className="rain-intensity"
      role="meter"
      aria-label="Rain intensity now"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(position * 100)}
      aria-valuetext={`${cls.label}, about ${rateText}`}
    >
      <div className="rain-intensity-body" aria-hidden="true">
        <div className="rain-intensity-scale">
          {[...RAIN_CLASSES].reverse().map((c) => (
            <span key={c.id} className={c.id === cls.id ? 'is-active' : undefined}>{c.label}</span>
          ))}
        </div>
        <div className="rain-intensity-track">
          <span
            className="rain-intensity-fill"
            style={{ height: `${pct}%`, '--frac': pct / 100, '--wobble': 0.04 + level * 0.02 }}
          />
        </div>
      </div>
      <span className="rain-intensity-reading">
        <span className="rain-intensity-label">Intensity</span>
        <strong>{cls.label}</strong>
        <span className="rain-intensity-rate">{rateText}</span>
        <span className="rain-intensity-source">{SOURCE_TEXT[source]}</span>
      </span>
    </div>
  )
}
