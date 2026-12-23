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

export function useStormView(state, placeKey) {
  const [choice, setChoice] = useState(null) // { key, rank, level, open }
  const r = rank(state)
  const level = state?.level.index ?? 0
  // With the storm gone the page is too, and a later one starts afresh.
  if (choice?.open && choice.key === placeKey && r === 0) setChoice(null)
  // Once opened it stays open while there's a storm. Closed, it stays closed until something worse turns up.
  const applies = !!choice && choice.key === placeKey && (choice.open || (r <= choice.rank && level <= choice.level))
  const open = applies ? choice.open : state?.mode === 'live'
  const setOpen = (value) => setChoice({ key: placeKey, rank: r, level, open: value })
  return [open, setOpen]
}
