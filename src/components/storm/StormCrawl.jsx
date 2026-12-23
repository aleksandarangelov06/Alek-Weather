import { useMeasure } from '../web/chartUtils'
import './StormCrawl.css'

/**
 * The storm in a few phrases, running along like the crawl under a TV forecast. Two copies
 * end to end, so it loops with no gap; pressing it holds it. With room for all of it, as on
 * a tablet, it stays where it is. When `still`, one copy, wrapped.
 * `items` are { text, color }, the color for an alert's. Everything here is said on the page too, so it's hidden from screen readers.
 */
export function StormCrawl({ items, still }) {
  const [ref, room] = useMeasure()
  const [wordsRef, words] = useMeasure()
  const said = items.map(({ text, color }) => <span key={text}>{color ? <em style={{ '--alert': color }}>{text}</em> : text}</span>)
  const copy = <span className="storm-crawl-copy">{said}</span>
  if (still) return <div className="storm-crawl is-still" aria-hidden="true">{copy}</div>
  // The same pace however much there is to say.
  const seconds = Math.max(6, items.map((item) => item.text).join('   ').length * 0.155)
  return (
    <div ref={ref} className={`storm-crawl${words > 0 && words + 24 <= room ? ' is-whole' : ''}`} aria-hidden="true">
      <div ref={wordsRef} className="storm-crawl-size storm-crawl-copy">{said}</div>
      <div className="storm-crawl-run" style={{ '--lap': `${seconds.toFixed(1)}s` }}>{copy}{copy}</div>
    </div>
  )
}
