const SAME_CITY_EPS = 0.01

function norm(s) {
  return typeof s === 'string' ? s.trim().toLowerCase() : ''
}

export function sameCity(a, b) {
  if (!a || !b) return false

  const an = norm(a.name)
  if (an && an !== 'my location' && an === norm(b.name) &&
      norm(a.admin1) === norm(b.admin1) &&
      norm(a.country_code) === norm(b.country_code)) {
    return true
  }

  return Math.abs(a.latitude - b.latitude) < SAME_CITY_EPS &&
    Math.abs(a.longitude - b.longitude) < SAME_CITY_EPS
}

/** "Christian, MO": the state once, also when it's in the name already. */
export function placeName({ name, admin1 }) {
  if (!admin1 || admin1 === name) return name ?? ''
  if (!name) return admin1
  return norm(name).endsWith(`, ${norm(admin1)}`) ? name : `${name}, ${admin1}`
}

export function placeRegion(city, { full = false } = {}) {
  const country = full ? (city.country ?? city.country_code) : (city.country_code ?? city.country)
  return [city.admin1 !== city.name ? city.admin1 : null, country].filter(Boolean).join(', ')
}
