import { placed } from './plot'

/** Words along a storm chart, over it or under it. `on` is the key of the one to stress. */
export function PlotLabels({ labels, width, letter = 7.2, on, className }) {
  return (
    <div className={`sc-along ${className}`} aria-hidden="true">
      {width > 0 && placed(labels, width, letter).map((t) => (
        <span key={t.key} className={t.key === on ? 'on' : undefined} style={{ left: t.left, width: t.w, textAlign: t.side }}>{t.text}</span>
      ))}
    </div>
  )
}
