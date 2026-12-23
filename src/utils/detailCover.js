import { useEffect, useState } from 'react'

let coverSeq = 0
const backPending = new Set()

export function useCoverHistory(open, close) {
  const [id] = useState(() => `cover-${++coverSeq}`)

  useEffect(() => {
    if (!open) return
    history.pushState({ overlay: 'detailCover', coverId: id }, '')
    let popped = false
    let y = window.scrollY
    const onScroll = () => { y = window.scrollY }
    const onPop = () => {
      backPending.delete(id)
      if (history.state?.coverId === id) return
      popped = true
      const keep = y
      window.scrollTo(0, keep)
      // Some browsers restore after popstate rather than before it.
      requestAnimationFrame(() => { if (window.scrollY !== keep) window.scrollTo(0, keep) })
      close()
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('popstate', onPop)
      if (!popped && history.state?.coverId === id) history.back()
    }
  }, [open, id]) // eslint-disable-line react-hooks/exhaustive-deps

  return () => {
    if (history.state?.coverId === id) {
      if (backPending.has(id)) return
      backPending.add(id)
      history.back()
    }
    else close()
  }
}

/** Closes a cover, then runs `then` once its step back is done, so `then` can open something else. */
export function leaveCover(dismiss, then) {
  let done = false
  const go = () => {
    if (done) return
    done = true
    window.removeEventListener('popstate', go)
    setTimeout(then, 0)
  }
  window.addEventListener('popstate', go)
  setTimeout(go, 400)
  dismiss()
}
