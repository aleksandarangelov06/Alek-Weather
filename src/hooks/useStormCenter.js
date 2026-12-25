import { useEffect, useMemo, useState } from 'react'
import { activeAlerts, stormCenterState } from '../utils/stormCenter'
import { currentHourIndex } from '../components/web/webData'

const HOLD_MS = 45 * 60 * 1000
const rank = (s) => (s?.mode === 'live' ? 2 : s ? 1 : 0)

function useMinuteClock() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60000)
    return () => clearInterval(id)
  }, [])
  return now
}

export function useStormCenter({ weather, alerts, liveCode, placeKey }) {
  const now = useMinuteClock()
  const current = useMemo(() => activeAlerts(alerts, now), [alerts, now])
  const raw = useMemo(() => (weather
    ? stormCenterState({ weather, alerts: current, liveCode, start: currentHourIndex(weather.hourly, weather.timezone) })
    : null), [weather, current, liveCode])

  const [held, setHeld] = useState(null)
  const [seen, setSeen] = useState(null)
  const live = (h) => h && h.key === placeKey && (h.droppedAt == null || now - h.droppedAt < HOLD_MS)
  const sig = `${placeKey}#${raw ? `${raw.mode}|${raw.kind}|${raw.label}|${raw.level.index}` : ''}`
  if (sig !== seen) {
    setSeen(sig)
    const h = live(held) ? held : null
    if (raw && (!h || rank(raw) >= rank(h.state))) setHeld({ state: raw, key: placeKey, droppedAt: null })
    else if (h && h.droppedAt == null) setHeld({ ...h, droppedAt: now })
    else if (!h) setHeld(null)
  }

  // The minute clock lets go of it once the hold is up.
  const holding = live(held) && rank(held.state) > rank(raw)
  return { state: holding ? held.state : raw, alerts: current, now }
}

// The choice once this render's place and storm are known. One made with no forecast up (a
// click on Home from the search screen) goes to the place that then loads, and holds there
// however bad the storm: its alerts and radar can come in after the forecast does.
export function settleStormChoice(choice, { state, placeKey, ready, always = false }) {
  if (choice?.waiting) return ready ? { key: placeKey, rank: Infinity, level: Infinity, open: choice.open } : choice
  // With the storm gone the page is too, unless it's `always` there, and a later one starts afresh.
  if (!always && choice?.open && choice.key === placeKey && rank(state) === 0) return null
  return choice
}

export function stormViewOpen(choice, { state, placeKey }) {
  // Once opened it stays open while there's a storm. Closed, it stays closed until something worse turns up.
  const applies = !!choice && choice.key === placeKey
    && (choice.open || (rank(state) <= choice.rank && (state?.level.index ?? 0) <= choice.level))
  return applies ? choice.open : state?.mode === 'live'
}

/** `ready`: there's a forecast up, so the choice is about its place. `always`: the page is there with no storm too. */
export function useStormView(state, placeKey, ready, always = false) {
  const [choice, setChoice] = useState(null) // { key, rank, level, open } or { waiting, open }
  const at = { state, placeKey, ready, always }
  const settled = settleStormChoice(choice, at)
  if (settled !== choice) setChoice(settled)
  const setOpen = (open) => setChoice(ready
    ? { key: placeKey, rank: rank(state), level: state?.level.index ?? 0, open }
    : { waiting: true, open })
  return [stormViewOpen(settled, at), setOpen]
}
