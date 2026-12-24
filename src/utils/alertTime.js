// An alert's times on the clock of the place it's for, which is what its text goes by.
// The weather service writes that place's offset into each time ("...T22:45:00-06:00"), so an
// alert anywhere can be read right; `timezone` is for sources that write them in UTC.

const OFFSET = /([+-])(\d\d):?(\d\d)$/

function onPlaceClock(iso, ms, timezone) {
  const m = OFFSET.exec(iso)
  if (m && !(timezone && /[+-]00:?00$/.test(iso))) {
    const min = (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +m[3])
    return { ms: ms + min * 60000, timeZone: 'UTC' }
  }
  return { ms, timeZone: timezone ?? undefined }
}

// "Sat" for a moment on the place's clock, null when that's today there. The clock is `iso`'s.
function dayOf(iso, ms, timezone, now) {
  const at = onPlaceClock(iso, ms, timezone), today = onPlaceClock(iso, now, timezone)
  const text = (v, options) => new Date(v).toLocaleString('en-US', { ...options, timeZone: at.timeZone })
  const date = { year: 'numeric', month: 'numeric', day: 'numeric' }
  return text(at.ms, date) === text(today.ms, date) ? null : text(at.ms, { weekday: 'short' })
}

/** { time, day }: "10:45 PM", and "Sat" when it isn't today there. Null when there's no time. */
export function alertClock(iso, timezone, now = Date.now()) {
  const at = Date.parse(iso ?? '')
  if (Number.isNaN(at)) return null
  const there = onPlaceClock(iso, at, timezone)
  return {
    time: new Date(there.ms).toLocaleString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: there.timeZone }),
    day: dayOf(iso, at, timezone, now),
  }
}

// "4 PM", "Sat noon", "midnight".
function hourWords(iso, ms, timezone, now) {
  const at = alertClock(iso, timezone, now)
  if (at.time === '12:00 AM') {
    // Midnight belongs to the day it closes, so tonight's needs no day.
    const day = dayOf(iso, ms - 60000, timezone, now)
    return day ? `midnight ${day}` : 'midnight'
  }
  return [at.day, at.time === '12:00 PM' ? 'noon' : at.time.replace(':00', '')].filter(Boolean).join(' ')
}

/**
 * When an alert ends, for its row: "Until 11 PM", "Until midnight", "Until Sat 11 AM", with
 * "· 38 min left" in its last hour. Before it begins, "4 PM to Sat 11 AM". Null
 * when it has no end and has begun.
 */
export function alertUntil(iso, timezone, now = Date.now(), startIso = null) {
  const start = Date.parse(startIso ?? '')
  const from = start > now ? hourWords(startIso, start, timezone, now) : null
  const at = alertClock(iso, timezone, now)
  if (!at) return from && `Starts ${from}`
  const end = Date.parse(iso)
  if (from) return end > start ? `${from} to ${hourWords(iso, end, timezone, now)}` : `Starts ${from}`
  const left = Math.ceil((end - now) / 60000)
  if (left <= 0) return 'Ending now'
  return `Until ${hourWords(iso, end, timezone, now)}${left <= 60 ? ` · ${left} min left` : ''}`
}

/**
 * When an alert ends, or null when it doesn't say. `expires` stands in for a missing end, but
 * it's only when the message runs out: one that does before the alert begins says nothing.
 */
export function alertEnd(props) {
  if (props.ends) return props.ends
  return Date.parse(props.expires ?? '') <= Date.parse(props.onset ?? '') ? null : props.expires ?? null
}

/** Whether the place's clock reads differently from this device's. */
export function alertElsewhere(iso, timezone) {
  const at = Date.parse(iso ?? '')
  if (Number.isNaN(at)) return false
  const { ms, timeZone } = onPlaceClock(iso, at, timezone)
  const read = (v, tz) => new Date(v).toLocaleString('en-US', { timeZone: tz })
  return read(ms, timeZone) !== read(at)
}
