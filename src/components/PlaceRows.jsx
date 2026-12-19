import { X } from 'lucide-react'
import { WeatherIcon } from './WeatherIcon'
import { getWeatherInfo, toTemp } from '../utils/weatherCodes'

// A search result's weather now: the sky's icon and the temperature. Nothing until known.
export function PlaceGlance({ glance, unit }) {
  if (!glance) return null
  const info = getWeatherInfo(glance.code, !glance.isDay)
  return (
    <span className="place-glance" aria-label={`${toTemp(glance.temp, unit)}°, ${info.label}`}>
      <span className="place-glance-icon" aria-hidden="true"><WeatherIcon id={info.icon} /></span>
      <span className="place-glance-temp" aria-hidden="true">{toTemp(glance.temp, unit)}°</span>
    </span>
  )
}

export function PlaceRow({ icon: Icon, tone, name, sub, badge, onSelect, onRemove, removeLabel }) {
  return (
    <div className="ss-row">
      <button className="ss-row-main" onClick={onSelect}>
        <span className={`ss-tile${tone ? ` ss-tile--${tone}` : ''}`}><Icon size={17} aria-hidden="true" /></span>
        <span className="ss-row-text">
          <span className="ss-row-name">{name}</span>
          {sub && <span className="ss-row-sub">{sub}</span>}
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

export function PlaceSection({ title, children }) {
  return (
    <section className="ss-section">
      <h3 className="ss-section-title">{title}</h3>
      <div className="ss-group">{children}</div>
    </section>
  )
}
