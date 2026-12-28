import { useEffect, useLayoutEffect, useState } from 'react'
import { growPage, shrinkPage } from '../utils/growPage'
import { holdBehind } from '../utils/unseenMotion'

/** Grows the page in `ref` out of what opened it, and back once `closing` (growPage.js). */
export function useGrow(ref, closing, { open = true } = {}) {
  useLayoutEffect(() => {
    if (!open || !ref.current) return
    if (closing) shrinkPage(ref.current)
    else growPage(ref.current)
  }, [ref, closing, open])
  useHoldBehind(ref, open && !closing)
}

/** While `covering`, holds the icons behind the page in `ref`. They go again as it starts to close. */
export function useHoldBehind(ref, covering) {
  useLayoutEffect(() => {
    if (!covering || !ref.current || document.documentElement.dataset.shell !== 'mobile') return
    return holdBehind(ref.current)
  }, [ref, covering])
}

// Should its landing never be heard of, as when it is closed on the way.
const LANDED_BY_MS = 900

/**
 * Whether the page in `ref` has finished growing: what's slow to make waits for it. Its edges
 * are drawn by the page's own thread, and stuck partway across the screen while that was busy.
 */
export function useLanded(ref) {
  const [landed, setLanded] = useState(false)
  useEffect(() => {
    const page = ref.current
    const done = () => setLanded(true)
    page?.addEventListener('landed', done, { once: true })
    const late = setTimeout(done, page?.dataset.grows === undefined ? 0 : LANDED_BY_MS)
    return () => { page?.removeEventListener('landed', done); clearTimeout(late) }
  }, [ref])
  return landed
}
