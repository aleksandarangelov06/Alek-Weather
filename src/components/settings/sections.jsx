import { useState, useEffect, useRef } from 'react'
import { ChevronRight, LifeBuoy } from 'lucide-react'
import { ANDROID_VERSION_LABEL } from '../../utils/version'
import { APK_URL, showApkSetting } from '../../utils/apk'
import { DEV_DEVICE } from '../../utils/device'
import { SettingRow, Toggle } from './controls'
import { isMobileDevice, useClearStorage, ABOUT_DESC, ABOUT_APIS } from './settingsData'

// Settings sections that stand alone: installing, clearing data, About and app updates.

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || !!window.navigator.standalone

const isIOS = () => DEV_DEVICE === 'iphone' || /iPad|iPhone|iPod/i.test(navigator.userAgent)

export function ApkSection() {
  if (!showApkSetting()) return null
  return (
    <div className="card settings-card">
      <SettingRow label="Android app">
        <a className="install-btn apk-download-btn" href={APK_URL}>Download APK</a>
      </SettingRow>
    </div>
  )
}

export function InstallSection({ installPrompt, onInstall }) {
  if (isStandalone() || !isMobileDevice()) return null

  // A computer's browser may never offer the prompt; show the row for ?device=android anyway.
  if (installPrompt || DEV_DEVICE === 'android') {
    return (
      <div className="card settings-card">
        <SettingRow label="Add to Home Screen">
          <button className="install-btn" onClick={onInstall}>Install</button>
        </SettingRow>
      </div>
    )
  }

  if (isIOS()) {
    return (
      <div className="card settings-card">
        <SettingRow label="Add to Home Screen">
          <span className="install-ios-hint">Tap Share → Add to Home Screen</span>
        </SettingRow>
      </div>
    )
  }

  return null
}

export function ClearStorageSection() {
  const { cleared, confirmDelete, setConfirmDelete, deleting, handleClear, handleDelete } = useClearStorage()

  return (
    <div className="card settings-card">
      <button className="settings-row clear-cache-btn" onClick={handleClear} disabled={cleared || deleting}>
        <div className="settings-row-label">{cleared ? 'Refreshing…' : 'Refresh app'}</div>
      </button>
      <button
        className={`settings-row clear-cache-btn delete-data-btn${confirmDelete ? ' confirming' : ''}`}
        onClick={handleDelete}
        onBlur={() => setConfirmDelete(false)}
        disabled={deleting || cleared}
      >
        <div className="settings-row-label">
          {deleting ? 'Deleting…' : confirmDelete ? 'Tap again to delete all data' : 'Delete data'}
        </div>
      </button>
    </div>
  )
}

export function AboutSection({ onHelpOpen }) {
  const [open, setOpen] = useState(false)

  return (
    <div className="card settings-card">
      <button className="settings-row about-row" onClick={() => setOpen(v => !v)}>
        <div className="settings-row-label">About</div>
        <ChevronRight size={16} className={`about-chevron ${open ? 'open' : ''}`} />
      </button>
      {open && (
        <div className="about-content">
          <p className="about-desc">{ABOUT_DESC}</p>
          <div className="about-apis">
            {ABOUT_APIS.map(([name, url]) => (
              <div key={name} className="about-api-row">
                <span className="about-api-name">{name}</span>
                <span className="about-api-url">{url}</span>
              </div>
            ))}
          </div>
          {onHelpOpen && (
            <button className="about-help-btn" onClick={onHelpOpen}>
              <LifeBuoy size={15} aria-hidden="true" />
              Help
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function UpdateSection() {
  // idle | checking | current | available | downloading | permission | error
  const [phase, setPhase] = useState('idle')
  const [latest, setLatest] = useState('')
  const [pct, setPct] = useState(0)
  const urlRef = useRef(null)

  useEffect(() => {
    const onResult = (e) => {
      const d = e.detail || {}
      if (d.status === 'available') { urlRef.current = d.url; setLatest(d.latest); setPhase('available') }
      else if (d.status === 'current') { setLatest(d.latest); setPhase('current') }
      else if (d.status === 'permission') setPhase('permission')
      else setPhase('error')
    }
    const onProgress = (e) => { setPct(Number(e.detail) || 0); setPhase('downloading') }
    window.addEventListener('alekupdate', onResult)
    window.addEventListener('alekupdateprogress', onProgress)
    return () => {
      window.removeEventListener('alekupdate', onResult)
      window.removeEventListener('alekupdateprogress', onProgress)
    }
  }, [])

  const check = () => { setPhase('checking'); window.AndroidUpdate?.check() }
  const install = () => { setPct(0); setPhase('downloading'); window.AndroidUpdate?.install(urlRef.current) }

  // Builds from before automatic updates don't have the toggle.
  const hasAuto = typeof window.AndroidUpdate?.isAuto === 'function'
  const [auto, setAuto] = useState(() => hasAuto && window.AndroidUpdate.isAuto())
  const changeAuto = (on) => { setAuto(on); window.AndroidUpdate?.setAuto(on) }
  const silent = hasAuto && window.AndroidUpdate.canInstallSilently()

  const status = {
    checking: 'Checking for updates…',
    current: `You're on the latest version (${ANDROID_VERSION_LABEL}).`,
    downloading: `Downloading… ${pct}%`,
    permission: 'Allow installs from Alek Weather, then tap Update again.',
    error: "Couldn't check for updates. Try again later.",
  }[phase]

  return (
    <div className="card settings-card">
      <div className="settings-row">
        <div className="settings-row-label">
          {phase === 'available' ? `Version ${latest} available` : 'App updates'}
        </div>
        {phase === 'available'
          ? <button className="install-btn" onClick={install}>Update</button>
          : <button className="install-btn" onClick={check} disabled={phase === 'checking' || phase === 'downloading'}>Check</button>}
      </div>
      {status && <p className="settings-row-info">{status}</p>}
      {hasAuto && (
        <>
          <SettingRow label="Update automatically">
            <Toggle id="toggle-auto-update" checked={auto} onChange={changeAuto} />
          </SettingRow>
          {auto && (
            <p className="settings-row-info">
              {silent
                ? "New versions download in the background and install when you're not using the app."
                : "New versions download in the background, then a notification lets you install them."}
            </p>
          )}
        </>
      )}
    </div>
  )
}
