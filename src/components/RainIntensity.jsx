import { CloudRain } from 'lucide-react'
import { RAIN_CLASSES } from '../utils/rainRate'
import { formatPrecip } from '../utils/units'
import './RainIntensity.css'

const SOURCE_TEXT = { radar: 'by radar', nowcast: 'by the forecast', conditions: 'estimated' }

// How hard it is raining right now: a bar in four parts, one for each standard rain class,
// filled to the reading. It leads the Rainfall card while rain is falling.
export function RainIntensity({ rate, units }) {
  if (!rate) return null
  const { inHr, cls, source, position } = rate
  const level = RAIN_CLASSES.indexOf(cls)
  const rateText = `${formatPrecip(inHr, units)}/hr`
  // How full part `i` is. The one reached always shows a little.
  const share = (i) => (i < level ? 1 : i > level ? 0
    : Math.min(1, Math.max(0.12, position * RAIN_CLASSES.length - i)))

  return (
    <div
      className="rain-intensity"
      role="meter"
      aria-label="Rain intensity now"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(position * 100)}
      aria-valuetext={`${cls.label}, about ${rateText}, ${SOURCE_TEXT[source]}`}
    >
      <div className="precip-line">
        <span className="precip-line-main"><CloudRain size={19} aria-hidden="true" /><strong>{cls.label}</strong></span>
      </div>
      <div className="rain-intensity-scale" aria-hidden="true">
        {RAIN_CLASSES.map((c, i) => (
          <span key={c.id} className={`rain-intensity-part${i === level ? ' is-active' : ''}`}>
            <span className="rain-intensity-track">
              {share(i) > 0 && (
                <span className="rain-intensity-fill" style={{ width: `${share(i) * 100}%` }} />
              )}
            </span>
          </span>
        ))}
      </div>
      <div className="rain-intensity-ends" aria-hidden="true">
        <span>{RAIN_CLASSES[0].label}</span>
        <span>{RAIN_CLASSES.at(-1).label}</span>
      </div>
    </div>
  )
}
