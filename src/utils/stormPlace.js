// What kind of country a place is in, for the Storm Center's scene: a city, a coast,
// mountains, or open land. From a small map of the world that ships with the app
// (components/storm/placeData.js, built by scripts/storm-places.py).
const TOP = 78
const CELL = 0.1
const COAST = 1
const PEAKS = 2
const OPEN = { kind: 'wind', palms: false, peaks: false }

const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

function unpack({ CELLS, CITIES }) {
  const data = bytes(CELLS)
  let at = 0
  const next = () => {
    let value = 0
    for (let shift = 0; ; shift += 7) {
      const b = data[at++]
      value |= (b & 127) << shift
      if (b < 128) return value
    }
  }
  // Each row is the runs along it, west to east: how many cells, and what they are.
  const rows = []
  while (at < data.length) rows.push(Array.from({ length: next() }, next))
  const c = bytes(CITIES)
  const cities = []
  for (let i = 0; i < c.length; i += 5) {
    cities.push([((c[i] << 8) | c[i + 1]) / 100 - 90, ((c[i + 2] << 8) | c[i + 3]) / 100 - 180, c[i + 4]])
  }
  return { rows, cities }
}

let loading = null
export function loadPlaces() {
  loading ??= import('../components/storm/placeData').then(unpack).catch((e) => { loading = null; throw e })
  return loading
}

function cellAt({ rows }, lat, lon) {
  const row = rows[Math.floor((TOP - lat) / CELL)]
  if (!row) return 0
  let left = Math.floor((((lon + 180) % 360) + 360) % 360 / CELL)
  for (const run of row) {
    left -= run >> 2
    if (left < 0) return run & 3
  }
  return 0
}

// Where palms line the shore: the tropics and a little beyond, further north where the sea
// keeps the winter off (the Mediterranean, California), further south in Australia.
function palmsAt(lat, lon) {
  if (lat < 0) return lat > -37
  if (lon > -12 && lon < 37) return lat < 44.5
  if (lon > -126 && lon < -116) return lat < 38
  return lat < 33.5
}

const KM = 111.2

/** `{ kind: 'city' | 'coast' | 'mountains' | 'wind', palms, peaks }` for a place. */
export function placeKind(places, lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return OPEN
  const cell = cellAt(places, lat, lon)
  const squeeze = Math.cos((lat * Math.PI) / 180)
  // By the water, only the middle of a city hides the beach.
  const reach = cell & COAST ? 0.5 : 1
  const city = places.cities.some(([a, b, km]) =>
    Math.abs(a - lat) < 0.2 && Math.hypot((a - lat) * KM, (b - lon) * KM * squeeze) <= km * reach)
  const kind = city ? 'city' : cell & COAST ? 'coast' : cell & PEAKS ? 'mountains' : 'wind'
  return { kind, palms: kind === 'coast' && palmsAt(lat, lon), peaks: kind === 'mountains' || (city && (cell & PEAKS) > 0) }
}
