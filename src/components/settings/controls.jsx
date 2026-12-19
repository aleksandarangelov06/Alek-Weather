import { useState, useRef } from 'react'
import { haptic } from '../../utils/haptics'

// The building blocks of every settings page: rows, switches and segmented controls.

const STUDIO_TAPS = 3

const STUDIO_WINDOW_MS = 1500

export function StudioMark({ className, onExploreOpen, as: Tag = 'p' }) {
  const taps = useRef([])
  const [nudge, setNudge] = useState(0)
  const onClick = () => {
    if (!onExploreOpen) return
    const now = Date.now()
    taps.current = [...taps.current.filter((t) => now - t < STUDIO_WINDOW_MS), now]
    if (taps.current.length >= STUDIO_TAPS) {
      taps.current = []
      setNudge(0)
      haptic('heavy')
      onExploreOpen()
      return
    }
    haptic('tap')
    setNudge(taps.current.length)
  }
  return (
    <Tag
      className={`${className} studio-mark${nudge ? ` studio-mark--nudge${nudge}` : ''}`}
      onClick={onClick}
      onAnimationEnd={() => setNudge(0)}
    >
      Alek Studios&#8482;
    </Tag>
  )
}

export function SettingRow({ label, children }) {
  return (
    <div className="settings-row">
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
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}

export function Toggle({ id, checked, onChange }) {
  return (
    <label className="toggle-switch" htmlFor={id}>
      <input id={id} type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span className="toggle-track" />
    </label>
  )
}
