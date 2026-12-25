import { LineGlyph } from '../lineGlyphs'
import { useMeasure } from './chartUtils'
import { skyBands } from './skyBands'

const CHAR = 8.2  // px a letter takes, roughly, at the bar's size
const ICON = 30   // the least width that holds the weather's icon

/**
 * The weather hour by hour as one bar, each stretch named once and as wide as it lasts. One too
 * short for its name has the weather's icon instead.
 */
export function SkyBand({ hours, className = '' }) {
  const [ref, width] = useMeasure()
  // Names in sentence case, as the Web style has them.
  const runs = skyBands(hours).map((r) => ({ ...r, label: r.label.charAt(0) + r.label.slice(1).toLowerCase() }))
  const step = width / hours.length
  return (
    <div ref={ref} className={`fh-band ${className}`} role="img" aria-label={runs.map((r) => `${r.label}, ${r.end - r.start} ${r.end - r.start === 1 ? 'hour' : 'hours'}`).join('; ')}>
      {runs.map((r) => {
        const w = (r.end - r.start) * step
        return (
          <span key={r.start} className={`fh-band-run is-${r.tone}`} style={{ flexGrow: r.end - r.start }} title={r.label}>
            {r.label.length * CHAR + 14 <= w ? r.label : w >= ICON ? <svg className="line-glyph" width="20" height="20" viewBox="0 0 32 32" aria-hidden="true"><LineGlyph id={r.icon} /></svg> : null}
          </span>
        )
      })}
    </div>
  )
}
