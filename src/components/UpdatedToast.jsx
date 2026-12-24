import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { markVersionSeen } from '../utils/versionSeen'
import './WebUpdateToast.css'

// Long enough to read and reach; the notes stay in Settings.
const SHOW_MS = 15000

// After an update, once: which version this is, with a way to its notes.
export function UpdatedToast({ version, onOpen, onClose }) {
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose })
  useEffect(() => {
    markVersionSeen()
    const t = setTimeout(() => close.current(), SHOW_MS)
    return () => clearTimeout(t)
  }, [])

  return (
    <div className="aw-glass wu wu--plain" role="status">
      <span className="wu-text"><b>Updated to {version}</b></span>
      <button type="button" className="wu-go" onClick={onOpen}>See what’s new</button>
      <button type="button" className="wu-x" onClick={onClose} aria-label="Dismiss" title="Dismiss">
        <X size={16} />
      </button>
    </div>
  )
}
