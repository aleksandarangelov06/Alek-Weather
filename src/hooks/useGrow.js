import { useLayoutEffect } from 'react'
import { growPage, shrinkPage } from '../utils/growPage'

/** Grows the page in `ref` out of what opened it, and back once `closing` (growPage.js). */
export function useGrow(ref, closing, { open = true } = {}) {
  useLayoutEffect(() => {
    if (!open || !ref.current) return
    if (closing) shrinkPage(ref.current)
    else growPage(ref.current, { heavy: true })
  }, [ref, closing, open])
}
