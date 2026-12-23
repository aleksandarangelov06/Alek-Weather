import { startTransition, useEffect, useState } from 'react'

const LANDED_MS = 800 // past the icon's flight from the loading screen (iconHandoff.js)

/**
 * Whether the cards below the first screen should be on the page. They come in once the
 * loading or launch screen's icon has landed, so building them takes no frames from it.
 * `showing` is whether a forecast is up; each new load starts over.
 */
export function useBelowFold(showing) {
  const [up, setUp] = useState(false)
  useEffect(() => {
    if (!showing) return
    let t = 0
    const add = () => {
      if (document.documentElement.dataset.boot) t = setTimeout(add, 100) // the launch screen is still going
      else startTransition(() => setUp(true))
    }
    t = setTimeout(add, LANDED_MS)
    return () => {
      clearTimeout(t)
      setUp(false)
    }
  }, [showing])
  return up
}
