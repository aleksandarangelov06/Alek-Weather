// Dev only: made-up Open-Meteo replies, so automated browsers don't spend the request limit
// everyone on the connection shares. A test browser starts with nothing stored, and each
// visit would otherwise fetch it all again.
//   ?sample      made-up forecasts, averages and air quality (the default in an automated browser)
//   ?sample=63   the same, with this weather code for the next few hours
//   ?live        the real service, in an automated browser too
// Only Open-Meteo is replaced: radar, stations, alerts and place search stay real.

const HOUR = 3600000
const DAY = 24 * HOUR
const PATHS = /^\/v1\/(forecast|archive|air-quality)$/
const LATER = [2, 3, 61, 3, 1, 0] // six hours of each, after the first

const wave = (x) => Math.cos(x * 2 * Math.PI)
const isSnow = (code) => (code >= 71 && code <= 77) || code === 85 || code === 86

function offsetOf(timezone, lon, now) {
  if (timezone === 'auto') {
    const h = Math.round(lon / 15)
    return { name: h ? `Etc/GMT${h > 0 ? '-' : '+'}${Math.abs(h)}` : 'UTC', ms: h * HOUR }
  }
  const name = timezone || 'GMT'
  const wall = new Date(now).toLocaleString('sv-SE', { timeZone: name }).replace(' ', 'T')
  return { name, ms: Math.round((Date.parse(`${wall}Z`) - now) / 60000) * 60000 }
}

function onePlace(q, lat, lon, now, code) {
  const zone = offsetOf(q.get('timezone'), lon, now)
  const here = now + zone.ms // the place's own clock, as if it were UTC
  const today = Math.floor(here / DAY) * DAY
  const from = q.has('start_date') ? Date.parse(q.get('start_date')) : today - (+q.get('past_days') || 0) * DAY
  const to = q.has('end_date') ? Date.parse(q.get('end_date')) + DAY : today + (+(q.get('forecast_days') ?? 7)) * DAY
  const [F, mph, inch] = [q.get('temperature_unit') === 'fahrenheit', q.get('wind_speed_unit') === 'mph', q.get('precipitation_unit') === 'inch']
  const stamp = (t) => (q.get('timeformat') === 'unixtime' ? (t - zone.ms) / 1000 : new Date(t).toISOString().slice(0, 16))

  const temp = (t, bias = 0) => {
    const f = 84 - Math.abs(lat) * 0.75 - Math.sign(lat || 1) * 16 * wave((t / DAY - 15) / 365.25) + 8 * wave(t / DAY - 15 / 24) + 4 * Math.sin(t / DAY / 1.7) + bias
    return Math.round((F ? f : ((f - 32) * 5) / 9) * 10) / 10
  }
  const sky = (t) => {
    const h = Math.floor((t - here) / HOUR)
    return h < -6 ? 1 : h < 6 ? code : LATER[Math.floor(h / 6) % LATER.length]
  }
  const value = (name, t) => {
    const c = sky(t)
    const wet = c >= 51
    const hour = (t % DAY) / HOUR
    const up = hour >= 7 && hour < 18
    const speed = (v) => (mph ? v : Math.round(v * 16.09) / 10)
    if (/^(temperature|soil_temperature)/.test(name)) return temp(t)
    if (name === 'apparent_temperature') return temp(t, -3)
    if (name === 'dew_point_2m') return temp(t, -12)
    if (name.startsWith('wind_speed')) return speed(8)
    if (name.startsWith('wind_gusts')) return speed(wet ? 30 : 14)
    if (name.startsWith('wind_direction')) return 225
    if (name === 'precipitation' || name === 'rain') return !wet || (name === 'rain' && isSnow(c)) ? 0 : inch ? 0.08 : 2
    if (name === 'snowfall') return isSnow(c) ? (inch ? 0.6 : 1.5) : 0
    if (name === 'visibility') return (wet ? 5 : 10) * (inch ? 5280 : 1609)
    if (name === 'is_day') return up ? 1 : 0
    if (name.startsWith('uv_index')) return up ? Math.max(0, Math.round(50 * wave((hour - 12.5) / 24)) / 10) : 0
    return { weather_code: c, precipitation_probability: wet ? 80 : 5, relative_humidity_2m: wet ? 85 : 55, pressure_msl: 1015, cloud_cover: c > 2 ? 95 : c * 30, cape: c >= 95 ? 2000 : 0, us_aqi: 42, pm2_5: 8, pm10: 15, ozone: 60 }[name] ?? 0
  }
  const daily = (name, t) => {
    if (name === 'sunrise') return stamp(t + 7 * HOUR)
    if (name === 'sunset') return stamp(t + 18 * HOUR)
    const base = name.replace(/_(max|min|sum)$/, '')
    const all = Array.from({ length: 24 }, (_, h) => value(base, t + h * HOUR))
    if (name.endsWith('_sum')) return Math.round(all.reduce((a, b) => a + b, 0) * 100) / 100
    return name.endsWith('_min') ? Math.min(...all) : Math.max(...all)
  }

  const reply = { latitude: lat, longitude: lon, timezone: zone.name, utc_offset_seconds: zone.ms / 1000 }
  const fill = (part, step, at) => {
    const names = q.get(part)?.split(',')
    if (!names) return
    const times = Array.from({ length: Math.round((to - from) / step) }, (_, i) => from + i * step)
    reply[part] = { time: times.map((t) => (step === DAY && q.get('timeformat') !== 'unixtime' ? stamp(t).slice(0, 10) : stamp(t))) }
    // Several models asked for at once come back side by side, each a little warmer than the last.
    const models = q.get('models')?.split(',') ?? []
    for (const n of names) {
      if (models.length < 2) reply[part][n] = times.map((t) => at(n, t))
      else models.forEach((m, k) => { reply[part][`${n}_${m}`] = times.map((t) => (/^temperature/.test(n) ? at(n, t) + k : at(n, t))) })
    }
    reply[`${part}_units`] = { visibility: inch ? 'ft' : 'm' }
  }
  fill('hourly', HOUR, value)
  fill('minutely_15', HOUR / 4, (n, t) => value(n, t) / 4)
  fill('daily', DAY, daily)
  if (q.get('current')) {
    const t = Math.floor(here / (HOUR / 4)) * (HOUR / 4)
    reply.current = { time: stamp(t), interval: 900, ...Object.fromEntries(q.get('current').split(',').map((n) => [n, value(n, t)])) }
    reply.current_units = { visibility: inch ? 'ft' : 'm' }
  }
  return reply
}

/** What Open-Meteo would say to `url`, made up; null for anything that isn't its weather. */
export function sampleReply(url, { now = Date.now(), code = 2 } = {}) {
  const u = new URL(url, 'http://localhost')
  if (!u.hostname.endsWith('open-meteo.com') || !PATHS.test(u.pathname)) return null
  const lats = u.searchParams.get('latitude').split(',').map(Number)
  const lons = u.searchParams.get('longitude').split(',').map(Number)
  const places = lats.map((lat, i) => onePlace(u.searchParams, lat, lons[i], now, code))
  return places.length > 1 ? places : places[0]
}

export function installSampleForecast() {
  const q = new URLSearchParams(window.location.search)
  if (!q.has('sample') && (q.has('live') || !(navigator.webdriver || /Headless/.test(navigator.userAgent)))) return
  const code = q.get('sample') ? Number(q.get('sample')) : 2
  const real = window.fetch
  window.fetch = (input, init) => {
    const reply = sampleReply(String(input?.url ?? input), { code })
    return reply ? Promise.resolve(Response.json(reply)) : real.call(window, input, init)
  }
  console.info('Made-up forecasts from src/utils/sampleForecast.js. Add ?live for the real ones.')
}
