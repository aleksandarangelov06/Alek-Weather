import { useEffect, useState } from 'react'

export function markCoverSettled(e) {
  if (e.animationName === 'detailFillIn') e.currentTarget.classList.add('detail-cover--settled')
}

export function coverFrom(el, cardSel) {
  const card = el?.closest?.(cardSel)
  if (!card) return { '--from-inset': '50%', '--from-radius': '12px' }
  const c = card.getBoundingClientRect()
  const r = el.getBoundingClientRect()
  const top = c.top + card.clientTop
  const left = c.left + card.clientLeft
  const t = Math.max(0, r.top - top)
  const l = Math.max(0, r.left - left)
  const rt = Math.max(0, left + card.clientWidth - r.right)
  const b = Math.max(0, top + card.clientHeight - r.bottom)
  const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 12
  return { '--from-inset': `${t}px ${rt}px ${b}px ${l}px`, '--from-radius': `${radius}px` }
}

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

export const coverAsPage = () =>
  document.documentElement.getAttribute('data-layout') === 'connected'
