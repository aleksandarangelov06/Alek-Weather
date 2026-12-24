// How long rain or snow has left, as coarse as the hourly forecast it comes from.
export function timeLeft(ms) {
  const min = Math.round(ms / 60000 / 5) * 5
  if (min < 10) return 'Ending soon'
  if (min < 60) return `${min} min left`
  return `${Math.round(min / 60)} hr left`
}

const DAY_MS = 24 * 3600 * 1000

// "3 PM", or "Sat 3 PM" off today, in the place's own time. Tonight's midnight goes by name:
// it's already tomorrow by the clock, and "Wed 12 AM" reads like a day away.
export function hourAt(ms, timezone) {
  const d = new Date(ms)
  const tz = timezone ? { timeZone: timezone } : {}
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', ...tz }).replace(':00 ', ' ')
  if (time === '12 AM' && ms > Date.now() && ms - Date.now() <= DAY_MS) return 'midnight'
  const day = (x) => x.toLocaleDateString('en-CA', tz)
  return day(d) === day(new Date()) ? time : `${d.toLocaleDateString('en-US', { weekday: 'short', ...tz })} ${time}`
}
