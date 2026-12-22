import './StormCrawl.css'

/**
 * The storm in a few phrases, running along like the crawl under a TV forecast. Two copies
 * end to end, so it loops with no gap; pressing it holds it. When `still`, one copy, wrapped.
 * Everything here is said on the page too, so it's hidden from screen readers.
 */
export function StormCrawl({ items, still }) {
  const copy = <span className="storm-crawl-copy">{items.map((item) => <span key={item}>{item}</span>)}</span>
  if (still) return <div className="storm-crawl is-still" aria-hidden="true">{copy}</div>
  // The same pace however much there is to say.
  const seconds = Math.max(6, items.join('   ').length * 0.155)
  return (
    <div className="storm-crawl" aria-hidden="true">
      <div className="storm-crawl-run" style={{ '--lap': `${seconds.toFixed(1)}s` }}>{copy}{copy}</div>
    </div>
  )
}
