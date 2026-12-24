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

const STATES = 'Alabama AL,Alaska AK,Arizona AZ,Arkansas AR,California CA,Colorado CO,Connecticut CT,Delaware DE,District of Columbia DC,Florida FL,Georgia GA,Hawaii HI,Idaho ID,Illinois IL,Indiana IN,Iowa IA,Kansas KS,Kentucky KY,Louisiana LA,Maine ME,Maryland MD,Massachusetts MA,Michigan MI,Minnesota MN,Mississippi MS,Missouri MO,Montana MT,Nebraska NE,Nevada NV,New Hampshire NH,New Jersey NJ,New Mexico NM,New York NY,North Carolina NC,North Dakota ND,Ohio OH,Oklahoma OK,Oregon OR,Pennsylvania PA,Rhode Island RI,South Carolina SC,South Dakota SD,Tennessee TN,Texas TX,Utah UT,Vermont VT,Virginia VA,Washington WA,West Virginia WV,Wisconsin WI,Wyoming WY'
const STATE_CODES = new Map(STATES.split(',').map((s) => [norm(s.slice(0, -3)), s.slice(-2)]))

/** "Bel Air, MD", for where the state's whole name wouldn't fit. */
export function shortPlaceName(place) {
  const { name, admin1, country_code: country } = place
  const code = !country || norm(country) === 'us' ? STATE_CODES.get(norm(admin1)) : null
  return code && name && name !== admin1 ? placeName({ name, admin1: code }) : placeName(place)
}

export function placeRegion(city, { full = false } = {}) {
  const country = full ? (city.country ?? city.country_code) : (city.country_code ?? city.country)
  return [city.admin1 !== city.name ? city.admin1 : null, country].filter(Boolean).join(', ')
}
