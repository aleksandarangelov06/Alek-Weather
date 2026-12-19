import { useState } from 'react'
import { RefreshCw, X } from 'lucide-react'
import { applyWebUpdate, useWebUpdateReady } from '../utils/webUpdate'
import './WebUpdateToast.css'

const BASE = import.meta.env.BASE_URL

// A new version has been deployed: a glass pill offering to load it. Under the
// tab bar on a computer, at the bottom on a phone.
export function WebUpdateToast() {
  const ready = useWebUpdateReady()
  const [dismissed, setDismissed] = useState(false)
  const [updating, setUpdating] = useState(false)
  if (!ready || dismissed) return null

  const update = () => {
    setUpdating(true)
    applyWebUpdate()
  }

  return (
    <div className="aw-glass wu" role="status">
      <span className="wu-mark" aria-hidden="true">
        <img src={`${BASE}logo-transparent.svg`} alt="" />
        <i className="wu-dot" />
      </span>
      <span className="wu-text">
        <b>New version ready</b>
        <small>Update to get the latest Alek Weather.</small>
      </span>
      <button type="button" className="wu-go" onClick={update} disabled={updating}>
        <RefreshCw size={15} aria-hidden="true" className={updating ? 'is-spinning' : ''} />
        {updating ? 'Updating' : 'Update'}
      </button>
      <button type="button" className="wu-x" onClick={() => setDismissed(true)} aria-label="Not now" title="Not now">
        <X size={16} />
      </button>
    </div>
  )
}
