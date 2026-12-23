import { X } from 'lucide-react'
import { WeatherIcon } from './WeatherIcon'
import { getWeatherInfo, toTemp } from '../utils/weatherCodes'

// A search result's weather now: the sky's icon and the temperature. Nothing until known,
// or with `wait`, a placeholder of the same size, so the row holds still as it arrives.
export function PlaceGlance({ glance, unit, wait = false }) {
  if (!glance) {
    return wait ? (
      <span className="place-glance place-glance--wait" aria-hidden="true">
        <span className="place-glance-icon"><i /></span>
        <span className="place-glance-temp"><i />{'\u00a0'}</span>
      </span>
    ) : null
  }
  const info = getWeatherInfo(glance.code, !glance.isDay)
  return (
    <span className={`place-glance${wait ? ' place-glance--in' : ''}`} aria-label={`${toTemp(glance.temp, unit)}°, ${info.label}`}>
      <span className="place-glance-icon" aria-hidden="true"><WeatherIcon id={info.icon} /></span>
      <span className="place-glance-temp" aria-hidden="true">{toTemp(glance.temp, unit)}°</span>
    </span>
  )
}

// `note` is a second, quieter line under `sub`.
export function PlaceRow({ icon: Icon, tone, name, sub, note, badge, onSelect, onRemove, removeLabel, disabled }) {
  return (
    <div className="ss-row">
      <button className="ss-row-main" onClick={onSelect} disabled={disabled}>
        <span className={`ss-tile${tone ? ` ss-tile--${tone}` : ''}`}><Icon size={17} aria-hidden="true" /></span>
        <span className="ss-row-text">
          <span className="ss-row-name">{name}</span>
          {sub && <span className="ss-row-sub">{sub}</span>}
          {note && <span className="ss-row-sub ss-row-note">{note}</span>}
        </span>
        {badge}
      </button>
      {onRemove && (
        <button className="ss-row-remove" onClick={onRemove} aria-label={removeLabel}>
          <X size={16} />
        </button>
      )}
    </div>
  )
}

// `aside` sits at the far end of the title.
export function PlaceSection({ title, aside, className = '', children }) {
  return (
    <section className={`ss-section${className}`}>
      <h3 className="ss-section-title">{title}{aside && <span className="ss-section-aside">{aside}</span>}</h3>
      <div className="ss-group">{children}</div>
    </section>
  )
}
