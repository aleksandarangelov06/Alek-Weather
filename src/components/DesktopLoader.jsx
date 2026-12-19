import { useState } from 'react'
import './DesktopLoader.css'

// Every loader keeps time with one clock, so when one screen hands over to the
// next (the forecast, then the radar) the animation carries on instead of restarting.
const PERIOD_MS = 3200

// The desktop's one loading look, from the first forecast fetch until the radar
// has a frame to show: the forecast's layers (temperature, wind, rain, cloud)
// dropping in and stacking like map layers, then lifting away and coming again.
// The label is for screen readers only.

const SHEETS = ['temp', 'wind', 'rain', 'cloud']

export function DesktopLoader({ label = 'Getting the forecast', className = '' }) {
  const [phase] = useState(() => `${-(performance.now() % PERIOD_MS)}ms`)
  return (
    <div
      className={`dl${className ? ` ${className}` : ''}`}
      style={{ '--dl-phase': phase, '--dl-period': `${PERIOD_MS}ms` }}
      role="status"
      aria-label={label}
    >
      <Layers />
    </div>
  )
}

function Layers() {
  return (
    <div className="dl-stack" aria-hidden="true">
      <span className="dl-shadow" />
      <div className="dl-plane">
        {SHEETS.map((id, i) => (
          <i key={id} className={`dl-sheet dl-sheet--${id}`} style={{ '--i': i }} />
        ))}
      </div>
    </div>
  )
}
