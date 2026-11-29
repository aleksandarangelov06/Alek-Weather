import { useCallback, useState } from 'react'

export function usePersistentSetting(key, read, write = String) {
  const [value, setValue] = useState(() => {
    let raw = null
    try { raw = localStorage.getItem(key) } catch { /* storage off */ }
    return read(raw)
  })
  const change = useCallback((next) => {
    setValue(next)
    try { localStorage.setItem(key, write(next)) } catch { /* storage off */ }
  }, [key, write])
  return [value, change]
}

export const onByDefault = (raw) => raw !== 'false'
export const orDefault = (fallback) => (raw) => raw ?? fallback
