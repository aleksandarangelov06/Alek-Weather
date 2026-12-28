// Explore's search by weather: places where it's raining hard, snowing, foggy and so on right
// now. The world check's own cities are looked at first. Only when they don't turn up enough
// are more places read, a batch at a time, starting where that weather is likeliest today:
// every place read counts toward Open-Meteo's request limit.
import { fetchCurrent, LIVE_TTL_MS } from './explore'

const MORE_ROWS = [
  // United States
  ['Fairbanks', 'Alaska', 'US', 64.84, -147.72], ['Nome', 'Alaska', 'US', 64.5, -165.41],
  ['Juneau', 'Alaska', 'US', 58.3, -134.42], ['Valdez', 'Alaska', 'US', 61.13, -146.35],
  ['Portland', 'Oregon', 'US', 45.52, -122.68], ['Eureka', 'California', 'US', 40.8, -124.16],
  ['San Francisco', 'California', 'US', 37.77, -122.42], ['Truckee', 'California', 'US', 39.33, -120.18],
  ['Las Vegas', 'Nevada', 'US', 36.17, -115.14], ['Salt Lake City', 'Utah', 'US', 40.76, -111.89],
  ['Jackson', 'Wyoming', 'US', 43.48, -110.76], ['Billings', 'Montana', 'US', 45.78, -108.5],
  ['Bismarck', 'North Dakota', 'US', 46.81, -100.78], ['Duluth', 'Minnesota', 'US', 46.79, -92.1],
  ['Marquette', 'Michigan', 'US', 46.54, -87.4], ['Detroit', 'Michigan', 'US', 42.33, -83.05],
  ['Kansas City', 'Missouri', 'US', 39.1, -94.58], ['Dallas', 'Texas', 'US', 32.78, -96.8],
  ['Memphis', 'Tennessee', 'US', 35.15, -90.05], ['Atlanta', 'Georgia', 'US', 33.75, -84.39],
  ['Washington', 'District of Columbia', 'US', 38.91, -77.04], ['Pittsburgh', 'Pennsylvania', 'US', 40.44, -80],
  ['Syracuse', 'New York', 'US', 43.05, -76.15], ['Burlington', 'Vermont', 'US', 44.48, -73.21],
  ['Portland', 'Maine', 'US', 43.66, -70.26], ['Hilo', 'Hawaii', 'US', 19.71, -155.08],
  // Canada and Greenland
  ['Vancouver', '', 'CA', 49.28, -123.12], ['Whistler', '', 'CA', 50.12, -122.95],
  ['Banff', '', 'CA', 51.18, -115.57], ['Yellowknife', '', 'CA', 62.45, -114.37],
  ['Churchill', '', 'CA', 58.77, -94.17], ['Toronto', '', 'CA', 43.65, -79.38],
  ['Quebec City', '', 'CA', 46.81, -71.21], ['Sept-Iles', '', 'CA', 50.2, -66.38],
  ['Happy Valley-Goose Bay', '', 'CA', 53.3, -60.33], ['Halifax', '', 'CA', 44.65, -63.57],
  ['St. John’s', '', 'CA', 47.56, -52.71], ['Iqaluit', '', 'CA', 63.75, -68.52],
  ['Nuuk', '', 'GL', 64.18, -51.72], ['Tasiilaq', '', 'GL', 65.61, -37.64],
  // Central America and the Caribbean
  ['Havana', '', 'CU', 23.11, -82.37], ['Kingston', '', 'JM', 17.97, -76.79],
  ['San Juan', '', 'PR', 18.47, -66.11], ['Guatemala City', '', 'GT', 14.63, -90.51],
  ['San Jose', '', 'CR', 9.93, -84.08], ['Panama City', '', 'PA', 8.98, -79.52],
  // South America
  ['Quibdo', '', 'CO', 5.69, -76.66], ['Bogota', '', 'CO', 4.71, -74.07],
  ['Quito', '', 'EC', -0.18, -78.47], ['Iquitos', '', 'PE', -3.75, -73.25],
  ['Cusco', '', 'PE', -13.53, -71.97], ['La Paz', '', 'BO', -16.5, -68.15],
  ['Santa Cruz', '', 'BO', -17.78, -63.18], ['Georgetown', '', 'GY', 6.8, -58.16],
  ['Cayenne', '', 'GF', 4.92, -52.31], ['Belem', '', 'BR', -1.46, -48.5],
  ['Porto Velho', '', 'BR', -8.76, -63.9], ['Cuiaba', '', 'BR', -15.6, -56.1],
  ['Brasilia', '', 'BR', -15.79, -47.88], ['Rio de Janeiro', '', 'BR', -22.91, -43.17],
  ['Sao Paulo', '', 'BR', -23.55, -46.63], ['Asuncion', '', 'PY', -25.26, -57.58],
  ['Santiago', '', 'CL', -33.45, -70.67], ['Valdivia', '', 'CL', -39.81, -73.25],
  ['Punta Arenas', '', 'CL', -53.16, -70.91], ['Bariloche', '', 'AR', -41.13, -71.31],
  ['Ushuaia', '', 'AR', -54.8, -68.3],
  // Europe
  ['Akureyri', '', 'IS', 65.68, -18.09], ['Torshavn', '', 'FO', 62.01, -6.77],
  ['Longyearbyen', '', 'NO', 78.22, 15.65], ['Bergen', '', 'NO', 60.39, 5.32],
  ['Trondheim', '', 'NO', 63.43, 10.4], ['Oslo', '', 'NO', 59.91, 10.75],
  ['Kiruna', '', 'SE', 67.86, 20.23], ['Ostersund', '', 'SE', 63.18, 14.64],
  ['Stockholm', '', 'SE', 59.33, 18.07], ['Rovaniemi', '', 'FI', 66.5, 25.73],
  ['Helsinki', '', 'FI', 60.17, 24.94], ['Riga', '', 'LV', 56.95, 24.11],
  ['Glasgow', '', 'GB', 55.86, -4.25], ['Lerwick', '', 'GB', 60.15, -1.14],
  ['Dublin', '', 'IE', 53.35, -6.26], ['Amsterdam', '', 'NL', 52.37, 4.9],
  ['Paris', '', 'FR', 48.86, 2.35], ['Chamonix', '', 'FR', 45.92, 6.87],
  ['Berlin', '', 'DE', 52.52, 13.41], ['Munich', '', 'DE', 48.14, 11.58],
  ['Andermatt', '', 'CH', 46.64, 8.59], ['Innsbruck', '', 'AT', 47.27, 11.39],
  ['Zakopane', '', 'PL', 49.3, 19.95], ['Warsaw', '', 'PL', 52.23, 21.01],
  ['Bilbao', '', 'ES', 43.26, -2.93], ['Porto', '', 'PT', 41.15, -8.61],
  ['Milan', '', 'IT', 45.46, 9.19], ['Rome', '', 'IT', 41.9, 12.5],
  ['Sarajevo', '', 'BA', 43.86, 18.41], ['Podgorica', '', 'ME', 42.44, 19.26],
  ['Brasov', '', 'RO', 45.65, 25.6], ['Kyiv', '', 'UA', 50.45, 30.52],
  ['Athens', '', 'GR', 37.98, 23.73], ['Istanbul', '', 'TR', 41.01, 28.98],
  ['Rize', '', 'TR', 41.02, 40.52], ['Erzurum', '', 'TR', 39.9, 41.27],
  // Russia and Central Asia
  ['Murmansk', '', 'RU', 68.97, 33.08], ['Saint Petersburg', '', 'RU', 59.93, 30.34],
  ['Syktyvkar', '', 'RU', 61.67, 50.84], ['Yekaterinburg', '', 'RU', 56.84, 60.61],
  ['Norilsk', '', 'RU', 69.35, 88.2], ['Novosibirsk', '', 'RU', 55.03, 82.92],
  ['Irkutsk', '', 'RU', 52.29, 104.28], ['Magadan', '', 'RU', 59.57, 150.8],
  ['Petropavlovsk-Kamchatsky', '', 'RU', 53.02, 158.65], ['Yuzhno-Sakhalinsk', '', 'RU', 46.96, 142.74],
  ['Vladivostok', '', 'RU', 43.12, 131.89], ['Almaty', '', 'KZ', 43.24, 76.89],
  ['Ulaanbaatar', '', 'MN', 47.89, 106.91],
  // Africa and the Middle East
  ['Riyadh', '', 'SA', 24.71, 46.68], ['Kuwait City', '', 'KW', 29.38, 47.98],
  ['Khartoum', '', 'SD', 15.5, 32.56], ['Freetown', '', 'SL', 8.48, -13.23],
  ['Douala', '', 'CM', 4.05, 9.77], ['Libreville', '', 'GA', 0.42, 9.47],
  ['Kisangani', '', 'CD', 0.52, 25.2], ['Kinshasa', '', 'CD', -4.44, 15.27],
  ['Kampala', '', 'UG', 0.35, 32.58], ['Nairobi', '', 'KE', -1.29, 36.82],
  ['Lusaka', '', 'ZM', -15.39, 28.32], ['Lilongwe', '', 'MW', -13.96, 33.79],
  ['Harare', '', 'ZW', -17.83, 31.05], ['Antananarivo', '', 'MG', -18.88, 47.51],
  ['Toamasina', '', 'MG', -18.15, 49.4], ['Johannesburg', '', 'ZA', -26.2, 28.05],
  ['Durban', '', 'ZA', -29.86, 31.02], ['Cape Town', '', 'ZA', -33.92, 18.42],
  // South and East Asia
  ['Karachi', '', 'PK', 24.86, 67.01], ['Gulmarg', '', 'IN', 34.05, 74.38],
  ['Cherrapunji', '', 'IN', 25.28, 91.73], ['Kochi', '', 'IN', 9.93, 76.27],
  ['Colombo', '', 'LK', 6.93, 79.86], ['Dhaka', '', 'BD', 23.81, 90.41],
  ['Lhasa', '', 'CN', 29.65, 91.14], ['Chongqing', '', 'CN', 29.56, 106.55],
  ['Shanghai', '', 'CN', 31.23, 121.47], ['Harbin', '', 'CN', 45.8, 126.53],
  ['Hong Kong', '', 'HK', 22.32, 114.17], ['Taipei', '', 'TW', 25.03, 121.57],
  ['Seoul', '', 'KR', 37.57, 126.98], ['Aomori', '', 'JP', 40.82, 140.74],
  ['Niigata', '', 'JP', 37.92, 139.04], ['Naha', '', 'JP', 26.21, 127.68],
  // Southeast Asia
  ['Hue', '', 'VN', 16.46, 107.59], ['Ho Chi Minh City', '', 'VN', 10.82, 106.63],
  ['Phuket', '', 'TH', 7.88, 98.39], ['Kuala Lumpur', '', 'MY', 3.14, 101.69],
  ['Kuching', '', 'MY', 1.55, 110.36], ['Kota Kinabalu', '', 'MY', 5.98, 116.07],
  ['Tacloban', '', 'PH', 11.24, 125], ['Davao', '', 'PH', 7.19, 125.46],
  ['Padang', '', 'ID', -0.95, 100.35], ['Bogor', '', 'ID', -6.6, 106.8],
  ['Pontianak', '', 'ID', -0.03, 109.34], ['Makassar', '', 'ID', -5.15, 119.43],
  ['Ambon', '', 'ID', -3.7, 128.18], ['Jayapura', '', 'ID', -2.54, 140.71],
  // Oceania
  ['Lae', '', 'PG', -6.73, 147], ['Honiara', '', 'SB', -9.43, 159.95],
  ['Suva', '', 'FJ', -18.14, 178.44], ['Apia', '', 'WS', -13.83, -171.77],
  ['Cairns', '', 'AU', -16.92, 145.77], ['Alice Springs', '', 'AU', -23.7, 133.88],
  ['Marble Bar', '', 'AU', -21.17, 119.75], ['Perth', '', 'AU', -31.95, 115.86],
  ['Melbourne', '', 'AU', -37.81, 144.96], ['Hobart', '', 'AU', -42.88, 147.33],
  ['Wellington', '', 'NZ', -41.29, 174.78], ['Hokitika', '', 'NZ', -42.72, 170.97],
  ['Queenstown', '', 'NZ', -45.03, 168.66],
]

export const MORE_PLACES = MORE_ROWS.map(([name, admin1, country_code, latitude, longitude]) => ({
  name, admin1, country_code, latitude, longitude,
}))

const isCode = (...codes) => (c) => codes.includes(c.weather_code)
const isSnow = isCode(68, 71, 73, 75, 76, 77, 85, 86)
const isRain = isCode(61, 63, 65, 80, 81, 82)
const isIcy = isCode(56, 57, 66, 67)
const gust = (c) => c.wind_gusts_10m ?? 0

// `reach`: how many degrees of latitude from the overhead sun this weather is likeliest, so
// the search follows the seasons. `near`: what to offer when nowhere has the real thing.
// `by`: puts the strongest first.
export const WEATHER_TYPES = [
  { id: 'heavy-rain', label: 'Heavy rain', reach: 12, test: isCode(65, 82), near: isRain },
  { id: 'rain', label: 'Rain', reach: 12, test: isCode(63, 81), near: isRain },
  { id: 'light-rain', label: 'Light rain', reach: 12, test: isCode(61, 80) },
  { id: 'drizzle', label: 'Drizzle', test: isCode(51, 53, 55) },
  { id: 'thunder', label: 'Thunderstorm', reach: 8, test: isCode(95, 96, 97, 99) },
  { id: 'heavy-snow', label: 'Heavy snow', reach: 72, test: isCode(75, 76, 86), near: isSnow },
  { id: 'snow', label: 'Snow', reach: 72, test: isCode(73), near: isSnow },
  { id: 'light-snow', label: 'Light snow', reach: 72, test: isCode(68, 71, 77, 85) },
  { id: 'freezing', label: 'Freezing rain', reach: 72, test: isIcy },
  { id: 'fog', label: 'Fog', test: isCode(45, 48) },
  { id: 'wind', label: 'Strong wind', reach: 80, test: (c) => gust(c) >= 35, by: (c) => -gust(c) },
  { id: 'clear', label: 'Clear', test: isCode(0, 1) },
  { id: 'partly', label: 'Partly cloudy', test: isCode(2) },
  { id: 'cloudy', label: 'Overcast', test: isCode(3) },
  { id: 'hot', label: 'Very hot', reach: 5, test: (c) => c.temperature_2m >= 90, by: (c) => -c.temperature_2m },
  { id: 'cold', label: 'Very cold', reach: 90, test: (c) => c.temperature_2m < 0, by: (c) => c.temperature_2m },
]

const ENOUGH = 4
const BATCH = 50
const DAY_MS = 24 * 60 * 60 * 1000

/** The latitude the sun is overhead at noon. */
export function sunLatitude(at = Date.now()) {
  const day = (at - Date.UTC(new Date(at).getUTCFullYear(), 0, 0)) / DAY_MS
  return 23.44 * Math.sin((2 * Math.PI * (day - 81)) / 365.25)
}

/** `places`, likeliest first for this weather at this time of year. */
export function searchOrder(type, places, at = Date.now()) {
  // No latitude to favor: take them from all over, not a continent at a time.
  if (type.reach == null) return [0, 1, 2, 3].flatMap((k) => places.filter((_, i) => i % 4 === k))
  const sun = sunLatitude(at)
  const off = (p) => Math.abs(Math.abs(p.latitude - sun) - type.reach)
  return [...places].sort((a, b) => off(a) - off(b))
}

/** The readings with this weather, by `time` ('any', 'day' or 'night'). `near`: only close to it. */
export function matchWeather(type, readings, time = 'any') {
  const pool = readings.filter(({ current: c }) => time === 'any' || !!c.is_day === (time === 'day'))
  const exact = pool.filter((r) => type.test(r.current))
  const near = !exact.length && !!type.near
  const found = near ? pool.filter((r) => type.near(r.current)) : exact
  if (type.by) found.sort((a, b) => type.by(a.current) - type.by(b.current))
  return { found, near: near && found.length > 0, exact: exact.length }
}

const read = new Map() // place → { at, current }
let turn = Promise.resolve() // one search at a time, so two never read the same places

const freshRead = (now) => MORE_PLACES
  .filter((p) => now - (read.get(p)?.at ?? 0) < LIVE_TTL_MS)

/**
 * Looks through `base` (the world check's readings), then further afield until there are
 * enough matches. With `more`, reads another batch whatever is already found.
 * Resolves to { found, near, checked, left }.
 */
export function findWeather(type, time, base, { more = false, isCancelled = () => false } = {}) {
  const run = async () => {
    let extra = more
    for (;;) {
      const known = freshRead(Date.now())
      const readings = [...base, ...known.map((place) => ({ place, current: read.get(place).current })).filter((r) => r.current)]
      const { found, near, exact } = matchWeather(type, readings, time)
      const rest = searchOrder(type, MORE_PLACES.filter((p) => !known.includes(p)))
      if (isCancelled() || !rest.length || (exact >= ENOUGH && !extra)) {
        return { found, near, checked: readings.length, left: rest.length }
      }
      const batch = rest.slice(0, BATCH)
      const rows = await fetchCurrent(batch)
      const at = Date.now()
      batch.forEach((p, i) => read.set(p, { at, current: rows[i] ?? null }))
      extra = false
    }
  }
  const job = turn.then(run)
  turn = job.catch(() => {})
  return job
}
