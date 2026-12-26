import { useEffect, useEffectEvent, useRef } from 'react'
import { X } from 'lucide-react'
import { useCoverHistory } from '../../utils/detailCover'
import { haptic } from '../../utils/haptics'
import { STORM_BACKGROUNDS, setStormBackground, useStormBackground } from '../../utils/stormBackground'
import './SceneryPicker.css'

const OPTIONS = [{ id: 'auto', label: 'Auto' }, ...STORM_BACKGROUNDS]

/** Picks the scene behind the Storm Center, which shows each one live. The page's own words
    are out of the way while this is up. The same choice is in Settings > Storm Center. */
export function SceneryPicker({ mobile, onClose }) {
  const chosen = useStormBackground()
  const panel = useRef(null)
  const close = useCoverHistory(true, onClose)
  const onKey = useEffectEvent((e) => {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    close()
  })
  useEffect(() => {
    panel.current?.focus({ preventScroll: true })
    const key = (e) => onKey(e)
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [])
  const choose = (id) => {
    if (id === chosen) return
    setStormBackground(id)
    haptic('tap')
  }
  return (
    <div className={`sc sc-dress ${mobile ? 'sc--mobile' : 'sc--desk'}`} onClick={close}>
      <div ref={panel} tabIndex={-1} className="aw-glass sc-panel sc-dress-panel" role="dialog" aria-modal="true" aria-labelledby="sc-dress-title" onClick={(e) => e.stopPropagation()}>
        <header>
          <h3 id="sc-dress-title">Scenery</h3>
          <button type="button" className="sc-dress-close" onClick={close} aria-label="Close"><X size={18} aria-hidden="true" /></button>
        </header>
        <div className="sc-dress-options" role="radiogroup" aria-labelledby="sc-dress-title">
          {OPTIONS.map(({ id, label }) => (
            <button key={id} type="button" role="radio" aria-checked={id === chosen} onClick={() => choose(id)}>{label}</button>
          ))}
        </div>
        <p>Auto matches the place you’re viewing.</p>
      </div>
    </div>
  )
}
