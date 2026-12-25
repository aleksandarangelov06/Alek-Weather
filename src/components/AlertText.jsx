import { alertBlocks, headlineLines } from '../utils/alertText'

const URL_RE = /((?:https?:\/\/|www\.)[^\s]+|[a-z0-9][a-z0-9.-]*\.(?:gov|org|com|net|edu|us|mil)(?:\/[^\s]*)?)/gi

function linkify(text) {
  const nodes = []
  let last = 0
  let m
  URL_RE.lastIndex = 0
  while ((m = URL_RE.exec(text)) !== null) {
    let url = m[0]
    const trail = url.match(/[.,;:!?)\]]+$/)?.[0] ?? ''
    url = url.slice(0, url.length - trail.length)
    if (m.index > last) nodes.push(text.slice(last, m.index))
    const href = /^https?:\/\//i.test(url) ? url : `https://${url}`
    nodes.push(
      <a key={m.index} href={href} target="_blank" rel="noopener noreferrer" className="alert-link">
        {url}
      </a>
    )
    if (trail) nodes.push(trail)
    last = m.index + m[0].length
  }
  if (!nodes.length) return text
  if (last < text.length) nodes.push(text.slice(last))
  return nodes
}

/** `text` with its web addresses as links. */
export const LinkedText = ({ text }) => linkify(text)

/** An alert's own message, as issued. */
export function AlertMessage({ headline, description, prefix }) {
  const lines = headlineLines(headline)
  return (
    <>
      {lines.length > 0 && (
        <p className={`${prefix}-headline`}>
          {lines.map((line, i) => <span key={i}><LinkedText text={line} /></span>)}
        </p>
      )}
      {alertBlocks(description).map((block, i) => (block.kind === 'periods' ? (
        <dl key={i} className="alert-periods">
          {block.periods.map((p, j) => (
            <div key={j}>
              <dt>{p.label}</dt>
              <dd>{p.text}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p key={i} className={`${prefix}-${prefix === 'alert-page' ? 'text' : 'description'}`}><LinkedText text={block.text} /></p>
      )))}
    </>
  )
}
