// The building blocks of every settings page: rows, switches and segmented controls.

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

export function Toggle({ id, checked, onChange, disabled }) {
  return (
    <label className="toggle-switch" htmlFor={id}>
      <input id={id} type="checkbox" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
      <span className="toggle-track" />
    </label>
  )
}
