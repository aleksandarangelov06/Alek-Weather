import { useEffect, useState } from 'react'

/**
 * Keeps an overlay up while it animates away. `value` is what's open, or null.
 * Returns [what to draw, whether it's on its way out].
 */
export function useLeaving(value, ms) {
  const [kept, setKept] = useState(value)
  if (value && value !== kept) setKept(value)
  useEffect(() => {
    if (value || !kept) return
    const t = setTimeout(() => setKept(null), ms)
    return () => clearTimeout(t)
  }, [value, kept, ms])
  return [value || kept, !value && !!kept]
}
