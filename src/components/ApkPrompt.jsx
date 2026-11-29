import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { APK_URL, isAndroidWeb } from '../utils/apk'

const DISMISSED_KEY = 'alek-weather-apk-prompt-dismissed'
const DELAY_MS = 4000

function wasDismissed() {
  try { return localStorage.getItem(DISMISSED_KEY) === '1' } catch { return false }
}

export function ApkPrompt() {
  const [show, setShow] = useState(false)

  useEffect(() => {
    if (!isAndroidWeb() || wasDismissed()) return
    const t = setTimeout(() => setShow(true), DELAY_MS)
    return () => clearTimeout(t)
  }, [])

  const dismiss = () => {
    try { localStorage.setItem(DISMISSED_KEY, '1') } catch { /* private mode */ }
    setShow(false)
  }

  if (!show) return null

  return (
    <div className="update-toast" role="status">
      <div className="update-toast-text">
        <span className="update-toast-title">Get the Android app</span>
        <span className="update-toast-sub">Rain and weather-alert notifications, right on your phone.</span>
      </div>
      <div className="update-toast-actions">
        <a className="install-btn apk-download-btn" href={APK_URL} onClick={dismiss}>Download</a>
        <button className="update-toast-close" onClick={dismiss} aria-label="Dismiss">
          <X size={18} />
        </button>
      </div>
    </div>
  )
}
