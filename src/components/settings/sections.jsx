import { Fragment, useState, useEffect, useRef } from 'react'
import { ChevronRight } from 'lucide-react'
import { ANDROID_VERSION_LABEL } from '../../utils/version'
import { APK_URL, showApkSetting } from '../../utils/apk'
import { DEV_DEVICE } from '../../utils/device'
import { SettingRow, Toggle } from './controls'
import { isMobileDevice, useClearStorage, DELETE_DESC, ABOUT_DESC, ABOUT_SOURCES } from './settingsData'

// Settings sections that stand alone: installing, About with clearing data, and app updates.

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || !!window.navigator.standalone

const isIOS = () => DEV_DEVICE === 'iphone' || /iPad|iPhone|iPod/i.test(navigator.userAgent)

export function ApkSection() {
  if (!showApkSetting()) return null
  return (
    <div className="card settings-card">
      <SettingRow label="Android App">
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

function ClearStorageRows() {
  const { cleared, confirmDelete, setConfirmDelete, deleting, handleClear, handleDelete } = useClearStorage()

  return (
    <>
      <button className="settings-row clear-cache-btn" onClick={handleClear} disabled={cleared || deleting}>
        <div className="settings-row-label">{cleared ? 'Refreshing…' : 'Refresh App'}</div>
      </button>
      {confirmDelete ? (
        <div className="settings-row delete-confirm" role="group" aria-label="Delete data">
          <p>{DELETE_DESC}</p>
          <div className="delete-confirm-actions">
            {/* Cancel has the focus, so a stray second press can't delete anything. */}
            <button type="button" className="delete-choice" onClick={() => setConfirmDelete(false)} disabled={deleting} autoFocus>Cancel</button>
            <button type="button" className="delete-choice delete-choice--yes" onClick={handleDelete} disabled={deleting}>{deleting ? 'Deleting…' : 'Delete'}</button>
          </div>
        </div>
      ) : (
        <button className="settings-row clear-cache-btn delete-data-btn" onClick={() => setConfirmDelete(true)} disabled={cleared}>
          <div className="settings-row-label">Delete Data</div>
        </button>
      )}
    </>
  )
}

/** About, and under it once open: where the data comes from, Refresh app and Delete data. */
export function AboutRows() {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button className="settings-row about-row" aria-expanded={open} onClick={() => setOpen(v => !v)}>
        <div className="settings-row-label">About</div>
        <ChevronRight size={16} className={`about-chevron ${open ? 'open' : ''}`} />
      </button>
      {open && (
        <>
          <div className="about-content">
            <p className="about-desc">{ABOUT_DESC}</p>
            <dl className="about-sources">
              {ABOUT_SOURCES.map(([name, from]) => (
                <Fragment key={name}><dt>{name}</dt><dd>{from}</dd></Fragment>
              ))}
            </dl>
          </div>
          <ClearStorageRows />
        </>
      )}
    </>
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
          {phase === 'available' ? `Version ${latest} available` : 'App Updates'}
        </div>
        {phase === 'available'
          ? <button className="install-btn" onClick={install}>Update</button>
          : <button className="install-btn" onClick={check} disabled={phase === 'checking' || phase === 'downloading'}>Check</button>}
      </div>
      {status && <p className="settings-row-info">{status}</p>}
      {hasAuto && (
        <>
          <SettingRow label="Update Automatically">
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
