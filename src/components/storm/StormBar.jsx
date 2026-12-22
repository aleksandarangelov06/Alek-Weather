import { useLayoutEffect, useRef } from 'react'
import { ArrowLeft } from 'lucide-react'
import { StormMark } from './StormMark'

/**
 * The phone's bar over the Storm Center: the mark and its name, until the headline scrolls
 * away underneath (StormSheet sets data-crawl). Then the page's crawl, which it draws into
 * `crawlRef`, runs in the name's place. The mark takes the storm's color, `tint`.
 */
export function StormBar({ tint, still, crawlRef, onClose }) {
  const bar = useRef(null)

  // The name's width and the crawl's, so the mark can glide between them.
  useLayoutEffect(() => {
    const el = bar.current
    const [back, mark, name, words] = ['.sc-sheet-back', '.storm-mark', '.sc-sheet-name', '.sc-sheet-words'].map((q) => el.querySelector(q))
    const measure = () => {
      const box = getComputedStyle(el)
      const room = el.clientWidth - parseFloat(box.paddingLeft) - parseFloat(box.paddingRight) - 2 * parseFloat(box.columnGap)
        - back.offsetWidth - mark.offsetWidth - parseFloat(getComputedStyle(mark.parentElement).columnGap)
      words.style.setProperty('--name-w', `${Math.ceil(name.getBoundingClientRect().width)}px`)
      words.style.setProperty('--crawl-w', `${Math.floor(room)}px`)
    }
    const sized = new ResizeObserver(measure)
    sized.observe(el)
    sized.observe(name)
    return () => sized.disconnect()
  }, [])

  return (
    <header ref={bar} className="sc-sheet-bar">
      <button type="button" className="sc-sheet-back" onClick={onClose} aria-label="Back">
        <ArrowLeft size={18} aria-hidden="true" />
        <span>Back</span>
      </button>
      <div className="sc-sheet-title">
        <StormMark color={tint} still={still} />
        <div className="sc-sheet-words">
          <span className="sc-sheet-name">Storm Center</span>
          <div ref={crawlRef} className="sc-sheet-crawl" />
        </div>
      </div>
    </header>
  )
}
