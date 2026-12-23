import { ArrowLeft } from 'lucide-react'
import { UpdatedText } from '../CurrentWeather'

/**
 * The phone's bar over the Storm Center: the place and how fresh its forecast is, until the
 * headline scrolls away underneath (StormSheet sets data-crawl). Then the page's crawl, which
 * it draws into `crawlRef`, runs in their place.
 */
export function StormBar({ place, updated, crawlRef, onClose }) {
  return (
    <header className="sc-sheet-bar">
      <button type="button" className="sc-sheet-back" onClick={onClose} aria-label="Back">
        <ArrowLeft size={22} aria-hidden="true" />
      </button>
      <div className="sc-sheet-words">
        <div className="sc-sheet-place"><b>{place}</b><UpdatedText date={updated} /></div>
        <div ref={crawlRef} className="sc-sheet-crawl" />
      </div>
    </header>
  )
}
