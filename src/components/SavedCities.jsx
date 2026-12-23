import { MapPin, House, X } from 'lucide-react'
import { placeName, sameCity } from '../utils/location'

export function SavedCities({ cities, onSelect, onRemove, currentLocation, home, onRemoveHome }) {
  if (cities.length === 0 && !home) return null

  const homeAlsoSaved = home && cities.some(c => sameCity(c, home))
  const listCities = home ? cities.filter(c => !sameCity(c, home)) : cities

  return (
    <div className="saved-cities">
      <div className="section-label">Saved cities</div>
      <div className="saved-list">
        {home && (
          <div className={`saved-row ${sameCity(currentLocation, home) ? 'active' : ''}`}>
            <button className="saved-city-btn" onClick={() => onSelect(home)}>
              <House size={13} />
              {homeAlsoSaved && <MapPin size={13} />}
              <span className="saved-name">{placeName(home)}</span>
            </button>
            <button className="saved-remove" onClick={() => onRemoveHome?.()} aria-label="Remove home">
              <X size={13} />
            </button>
          </div>
        )}
        {listCities.map((city, i) => (
          <div key={i} className={`saved-row ${sameCity(currentLocation, city) ? 'active' : ''}`}>
            <button className="saved-city-btn" onClick={() => onSelect(city)}>
              <MapPin size={13} />
              <span className="saved-name">{placeName(city)}</span>
            </button>
            <button className="saved-remove" onClick={() => onRemove(city)} aria-label="Remove">
              <X size={13} />
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
