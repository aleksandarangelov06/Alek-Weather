import { useEffect, useState } from 'react'
import { noteBefore, readNotes, saveNote, stormChange, stormNote } from '../utils/stormChange'

/**
 * What has moved in the storm's forecast since earlier (utils/stormChange.js), or null. Notes this
 * reading for next time. `place` is a key for the place, null to neither read nor note.
 */
export function useStormChange({ brief, place, now, nowIso, source, units }) {
  const [held, setHeld] = useState({ place: null, notes: [] })
  if (held.place !== place) setHeld({ place, notes: place ? readNotes(place) : [] })
  const is = place ? stormNote(brief, { now, nowIso, source }) : null
  const sig = is && [is.kind, is.from, is.to, is.total?.toFixed(2), is.gust, is.range?.lo, is.range?.hi, Math.floor(now / 1800000)].join()
  useEffect(() => {
    if (sig) saveNote(place, is)
  }, [place, sig]) // eslint-disable-line react-hooks/exhaustive-deps
  return is && held.place === place ? stormChange(noteBefore(held.notes, is), is, units) : null
}
