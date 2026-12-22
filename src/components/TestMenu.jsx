import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, FlaskConical, LogOut } from 'lucide-react'
import { shownSky, TEST_SCENERY, TEST_SKIES, TEST_STORMS } from '../utils/testMode'
import './TestMenu.css'

const TABS = [['weather', 'Weather'], ['storm', 'Storm Center'], ['look', 'Theme']]
const TIMES = [{ id: 'auto', label: 'Now' }, { id: 'day', label: 'Day' }, { id: 'night', label: 'Night' }]
const STORM_TIMES = [TIMES[0], TIMES[1], { id: 'dusk', label: 'Dusk' }, TIMES[2]]
const SKIES = [{ id: 'live', label: 'Real weather' }, ...TEST_SKIES]
const STORMS = [{ id: 'auto', label: 'Match weather' }, { id: 'off', label: 'Off' }, ...TEST_STORMS]
const SCENERY = [{ id: 'here', label: 'This place' }, ...TEST_SCENERY]
const STYLES = [{ id: 'default', label: 'Default' }, { id: 'ios', label: 'iOS' }, { id: 'android', label: 'Android' }]
const SHADES = [{ id: 'off', label: 'Light' }, { id: 'on', label: 'Dark' }, { id: 'system', label: 'System' }]
const EFFECTS = [{ id: true, label: 'On' }, { id: false, label: 'Off' }]

function Row({ label, options, value, onPick }) {
  // The lit chip is kept in view, also when it's another row's pick that lights it.
  const chips = useRef(null)
  useLayoutEffect(() => {
    const row = chips.current
    const lit = row.querySelector('[aria-pressed="true"]')
    if (!lit) return
    const left = lit.offsetLeft - row.offsetLeft
    if (left < row.scrollLeft || left + lit.offsetWidth > row.scrollLeft + row.clientWidth) {
      row.scrollLeft = left - (row.clientWidth - lit.offsetWidth) / 2
    }
  }, [value])
  return (
    <div className="tm-row" role="group" aria-label={label}>
      <span className="tm-label" aria-hidden="true">{label}</span>
      <div ref={chips} className="tm-chips">
        {options.map((o) => (
          <button key={o.id} type="button" className="tm-chip" aria-pressed={value === o.id} onClick={() => onPick(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/**
 * The testing mode's floating menu. It sits over every page, see-through, and folds down to
 * a small button so the whole scene can be looked at.
 */
export function TestMenu({ test, onChange, look, onStyle, stormOpen, onStorm, ready, onQuit }) {
  const [open, setOpen] = useState(true)
  const [tab, setTab] = useState('weather')

  if (!open) {
    return (
      <button type="button" className="tm-fold" onClick={() => setOpen(true)} aria-expanded="false" aria-label="Open the testing menu">
        <FlaskConical size={17} aria-hidden="true" />
        Testing
      </button>
    )
  }
  return (
    <section className="tm" aria-label="Testing">
      <div className="tm-head">
        <div className="tm-tabs">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" className="tm-tab" aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>
        <button type="button" className="tm-hide" onClick={() => setOpen(false)} aria-expanded="true" aria-label="Hide the testing menu">
          <ChevronDown size={20} aria-hidden="true" />
        </button>
      </div>

      <div className="tm-body">
        {tab === 'weather' && (
          <>
            <Row label="Weather" options={SKIES} value={shownSky(test)} onPick={(sky) => onChange({ sky })} />
            <Row label="Time" options={TIMES} value={test.time === 'dusk' ? 'day' : test.time} onPick={(time) => onChange({ time })} />
            <Row label="Effects" options={EFFECTS} value={look.effects} onPick={(effects) => onChange({ effects })} />
          </>
        )}
        {tab === 'storm' && (
          <>
            {/* A storm brings its own weather, until another is picked over it. */}
            <Row label="Storm" options={STORMS} value={test.storm} onPick={(storm) => onChange(TEST_STORMS.some((s) => s.id === storm) ? { storm, sky: null } : { storm })} />
            <Row label="Scene" options={SCENERY} value={test.scenery} onPick={(scenery) => onChange({ scenery })} />
            <Row label="Time" options={STORM_TIMES} value={test.time} onPick={(time) => onChange({ time })} />
          </>
        )}
        {tab === 'look' && (
          <>
            {onStyle && <Row label="Style" options={STYLES} value={look.style} onPick={onStyle} />}
            <Row label="Theme" options={SHADES} value={look.darkMode} onPick={(darkMode) => onChange({ darkMode })} />
          </>
        )}
      </div>

      <div className="tm-foot">
        <button type="button" className="tm-btn" onClick={onQuit}>
          <LogOut size={16} aria-hidden="true" />
          Quit testing
        </button>
        <button type="button" className="tm-btn tm-btn--main" onClick={onStorm} disabled={!ready}>
          {stormOpen ? 'Close Storm Center' : 'Open Storm Center'}
        </button>
      </div>
    </section>
  )
}
