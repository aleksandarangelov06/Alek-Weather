import { memo, useEffect, useReducer, useRef, useState } from 'react'
import { DetailCover } from './DetailCover'
import { RainPage } from './startupParts'
import { useCoverHistory } from '../utils/detailCover'
import { waitSentence } from '../utils/rainSoon'
import { localNow } from './web/webData'

const BAR_MAX = 72
const BAR_MIN = 4
const PAGE_OUT_MS = 400
const COUNT_MS = 15000

/**
 * The phone's precipitation tile: when rain starts, peaks and eases over the next two
 * hours, in a sentence and a bar per 15 minutes. It opens a page with the hours after.
 * `info` comes from utils/rainSoon.
 */
export const RainSoon = memo(function RainSoon({ info, hourly, timezone, units }) {
  // What the card stood for when it was tapped, so the page stays put if the rain ends
  // behind it and the card goes.
  const [page, setPage] = useState(null)
  const [closing, setClosing] = useState(false)
  const timer = useRef(null)
  const closePage = useCoverHistory(page !== null && !closing, () => {
    setClosing(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => { setPage(null); setClosing(false) }, PAGE_OUT_MS)
  })
  const openPage = () => {
    clearTimeout(timer.current)
    setClosing(false)
    setPage({ info, hourly, timezone })
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (!page) return
    const onKey = (e) => { if (e.key === 'Escape') closePage() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [page]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      {info && <RainSoonCard info={info} timezone={timezone} onOpen={openPage} />}
      {page && (
        <DetailCover
          variant="details"
          closing={closing}
          title={page.info.sentence}
          onClose={closePage}
          bodyClass={`rain-page${page.info.snow ? ' rain-page--snow' : ''}`}
        >
          <RainPage snap={page} units={units} />
        </DetailCover>
      )}
    </>
  )
})

export function RainSoonCard({ info, timezone, onOpen }) {
  const { bars, starts, snow } = info
  // Counts down while the rain is on its way.
  const [, tick] = useReducer((n) => n + 1, 0)
  useEffect(() => {
    if (!starts) return
    const id = setInterval(tick, COUNT_MS)
    return () => clearInterval(id)
  }, [starts])
  const sentence = waitSentence(info, localNow(timezone))
  return (
    <button
      type="button"
      className={`card rain-soon${snow ? ' rain-soon--snow' : ''}`}
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={`${sentence} More about the ${snow ? 'snow' : 'rain'}`}
    >
      <span className="rain-soon-text">{sentence}</span>
      {/* Nothing to draw while every step is dry: the sentence says it all. */}
      {bars.some(b => b.level !== 'dry') && <>
      <span className="rain-soon-bars" aria-hidden="true">
        {bars.map(b => (
          <span
            key={b.time}
            className={`rain-soon-bar rain-soon-bar--${b.level}`}
            style={{ height: b.level === 'dry' ? `${BAR_MIN}px` : `calc(${Math.max(BAR_MIN + 2, Math.round(b.v * BAR_MAX))}px + ${b.v.toFixed(3)} * var(--rain-bars-extra, 0px))` }}
          />
        ))}
      </span>
      <span className="rain-soon-times" aria-hidden="true">
        {bars.map(b => <span key={b.time}>{b.label}</span>)}
      </span>
      </>}
    </button>
  )
}
