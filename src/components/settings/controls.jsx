// The building blocks of every settings page: rows, switches and segmented controls.

import { UNIT_GROUP_KEYS, UNIT_SYSTEMS, unitSystemOf } from '../../utils/units'

export function SettingRow({ label, disabled, children }) {
  return (
    <div className={`settings-row${disabled ? ' settings-row--disabled' : ''}`}>
      <div className="settings-row-label">{label}</div>
      {children}
    </div>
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
