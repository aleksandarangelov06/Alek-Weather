// The building blocks of every settings page: rows, switches and segmented controls.

import { useId, useState } from 'react'
import { Info } from 'lucide-react'
import { UNIT_GROUP_KEYS, UNIT_SYSTEMS, unitSystemOf } from '../../utils/units'

export function SettingRow({ label, disabled, children }) {
  return (
    <div className={`settings-row${disabled ? ' settings-row--disabled' : ''}`}>
      <div className="settings-row-label">{label}</div>
      {children}
    </div>
  )
}

/** A row whose explanation opens from an info button beside its name. `shown` keeps it open. */
export function InfoRow({ label, info, shown = false, children }) {
  const [asked, setAsked] = useState(false)
  const id = useId()
  const open = asked || shown
  return (
    <>
      <SettingRow
        label={(
          <span className="settings-label-info">
            {label}
            {!shown && (
              <button
                type="button" className={`settings-info-btn${open ? ' open' : ''}`} onClick={() => setAsked(!asked)}
                aria-label={`About ${label}`} aria-expanded={open} aria-controls={id}
              >
                <Info size={17} />
              </button>
            )}
          </span>
        )}
      >
        {children}
      </SettingRow>
      {open && <p id={id} className="settings-row-info" role={shown ? 'status' : undefined}>{info}</p>}
    </>
  )
}

export function SegmentedControl({ options, value, onChange }) {
  return (
    <div className="settings-options">
      {options.map((opt) => (
        <button
          key={opt.value}
          className={`setting-opt ${value === opt.value ? 'active' : ''}`}
          aria-pressed={value === opt.value}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}

/** Sets every unit at once. With a mix of the two, neither side is lit. */
export function UnitSystemControl({ unit, units, onUnitChange, onUnitGroupChange }) {
  const change = (id) => {
    const system = UNIT_SYSTEMS[id]
    onUnitChange(system.temp)
    for (const group of UNIT_GROUP_KEYS) onUnitGroupChange(group, system[group])
  }
  return (
    <SegmentedControl
      value={unitSystemOf(unit, units)}
      onChange={change}
      options={[{ value: 'imperial', label: 'Imperial' }, { value: 'metric', label: 'Metric' }]}
    />
  )
}

export function Toggle({ id, checked, onChange, disabled }) {
  return (
    <label className="toggle-switch" htmlFor={id}>
      <input id={id} type="checkbox" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
      <span className="toggle-track" />
    </label>
  )
}
