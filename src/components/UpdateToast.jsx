import { useState, useRef, useEffect } from 'react'
import { X } from 'lucide-react'
import { IS_ANDROID_APP } from '../utils/version'

const DELAY_MS = 4000

const CHECK_EVERY_MS = 6 * 60 * 60 * 1000

const LAST_CHECK_KEY = 'alek-weather-update-checked'
const SKIPPED_KEY = 'alek-weather-update-skipped'

export function UpdateToast() {
  // hidden | available | downloading | permission | error
  const [phase, setPhase] = useState('hidden')
  const [latest, setLatest] = useState('')
  const [pct, setPct] = useState(0)
  const urlRef = useRef(null)
  const phaseRef = useRef('hidden')
  const go = (next) => { phaseRef.current = next; setPhase(next) }
  const mine = useRef(false)

  useEffect(() => {
    if (!IS_ANDROID_APP) return

    const onResult = (e) => {
      const d = e.detail || {}
      const showing = phaseRef.current !== 'hidden'
      if (d.status === 'available') {
        // Not ours, and nothing on screen to update: Settings is handling it.
        if (!mine.current && !showing) return
        mine.current = false
        if (!showing && localStorage.getItem(SKIPPED_KEY) === d.latest) return
        urlRef.current = d.url
        setLatest(d.latest)
        go('available')
        return
      }
      mine.current = false
      if (!showing) return
      if (d.status === 'permission') go('permission')
      else if (d.status === 'error') go('error')
      else go('hidden')
    }
    const onProgress = (e) => {
      if (phaseRef.current === 'hidden') return
      setPct(Number(e.detail) || 0)
      go('downloading')
    }
    window.addEventListener('alekupdate', onResult)
    window.addEventListener('alekupdateprogress', onProgress)

    let timer = null
    const last = Number(localStorage.getItem(LAST_CHECK_KEY)) || 0
    // Updates that install themselves need no bar; the app checks in the background instead.
    const bridge = window.AndroidUpdate
    const automatic = bridge?.isAuto?.() && bridge?.canInstallSilently?.()
    if (!automatic && Date.now() - last >= CHECK_EVERY_MS) {
      timer = setTimeout(() => {
        localStorage.setItem(LAST_CHECK_KEY, String(Date.now()))
        mine.current = true
        window.AndroidUpdate?.check()
      }, DELAY_MS)
    }

    return () => {
      clearTimeout(timer)
      window.removeEventListener('alekupdate', onResult)
      window.removeEventListener('alekupdateprogress', onProgress)
    }
  }, [])

  if (phase === 'hidden') return null

  const dismiss = () => {
    if (phase === 'available' && latest) localStorage.setItem(SKIPPED_KEY, latest)
    go('hidden')
  }

  const install = () => {
    setPct(0)
    go('downloading')
    window.AndroidUpdate?.install(urlRef.current)
  }

  const text = {
    available: `Version ${latest} is ready to install.`,
    downloading: `Downloading… ${pct}%`,
    permission: 'Allow installs from Alek Weather, then tap Update again.',
    error: "Couldn't download the update. Try again later.",
  }[phase]

  return (
    <div className="update-toast" role="status">
      <div className="update-toast-text">
        <span className="update-toast-title">
          {phase === 'downloading' ? 'Updating' : 'Update available'}
        </span>
        <span className="update-toast-sub">{text}</span>
      </div>
      {phase === 'downloading' ? (
        <div className="update-toast-bar"><div style={{ width: `${pct}%` }} /></div>
      ) : (
        <div className="update-toast-actions">
          {phase !== 'error' && (
            <button className="install-btn" onClick={install}>Update</button>
          )}
          <button className="update-toast-close" onClick={dismiss} aria-label="Dismiss">
            <X size={18} />
          </button>
        </div>
      )}
    </div>
  )
}
