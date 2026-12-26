import { useLayoutEffect } from 'react'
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
