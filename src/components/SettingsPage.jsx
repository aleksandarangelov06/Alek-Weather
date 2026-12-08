import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import {
  ArrowLeft, ChevronRight, ChevronDown, X, Info, LifeBuoy, AlertTriangle,
  Palette, Flame, Thermometer, CloudRain, Radar as RadarIcon, Crosshair, Bell, Database, RefreshCw, Trash2, MapPin, Plus,
} from 'lucide-react'
import { APP_VERSION_LABEL, ANDROID_VERSION_LABEL, IS_ANDROID_APP } from '../utils/version'
import { APK_URL, isAndroidWeb } from '../utils/apk'
import { IS_PHONE, IS_DESKTOP } from '../utils/device'
import { UNIT_GROUPS, UNIT_GROUP_KEYS, UNIT_SYSTEMS } from '../utils/units'
import { MAX_CARD_TRANSPARENCY } from '../utils/appearance'
import { systemSeed, SYSTEM_SEED } from '../utils/materialTheme'
import { APP_ICONS, canChooseAppIcon, currentAppIcon, setAppIcon } from '../utils/appIcons'
import { WeatherIcon } from './WeatherIcon'
import { ReorderList } from './ReorderListLazy'
import { tileMeta } from './detailTileMeta'
import { DEFAULT_TILE_ORDER, isDefaultTileOrder, moveTile } from '../utils/detailTiles'
import { armPageTransition } from '../utils/pageTransition'
import { haptic } from '../utils/haptics'
import { SUMMARY_TIMES, summaryTimeLabel, openNotificationSettings, sendTestNotification } from '../utils/notifications'

const STUDIO_TAPS = 3
const STUDIO_WINDOW_MS = 1500

function StudioMark({ className, onExploreOpen, as: Tag = 'p' }) {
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

function SettingRow({ label, children }) {
  return (
    <div className="settings-row">
      <div className="settings-row-label">{label}</div>
      {children}
    </div>
  )
}

function SegmentedControl({ options, value, onChange }) {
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

function Toggle({ id, checked, onChange }) {
  return (
    <label className="toggle-switch" htmlFor={id}>
      <input id={id} type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span className="toggle-track" />
    </label>
  )
}

const RADAR_SENSITIVITY_OPTIONS = [
  { value: 'light',    label: 'Light' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'strong',   label: 'Strong' },
]

const RADAR_SENSITIVITY_DESC = {
  light: 'Trusts the forecast unless the radar clearly shows rain, snow or clear skies.',
  balanced: 'Uses the radar for rain, even light rain, and for clear skies.',
  strong: 'Trusts the radar the most, even for light drizzle.',
}

const ACCURACY_DESC = 'Uses the radar to more accurately show the current conditions for your area.'

const RADAR_SENSITIVITY_OUTSIDE_US = 'Sensitivity only works in the US.'

// The line under the Sensitivity switch, plus the outside-the-US caveat.
const sensitivityNote = (level, outsideUs) =>
  [RADAR_SENSITIVITY_DESC[level], outsideUs ? RADAR_SENSITIVITY_OUTSIDE_US : null].filter(Boolean).join(' ')

// Enhanced accuracy at work for the place being viewed: forecast, radar, result.
function RadarReadout({ reading, place }) {
  if (!reading) return null
  return (
    <div className="radar-readout" aria-live="polite">
      <div className="radar-readout-title">Right now{place ? ` in ${place}` : ''}</div>
      <dl className="radar-readout-grid">
        <dt>Forecast</dt><dd>{reading.forecast}</dd>
        <dt>Radar</dt><dd>{reading.radar}</dd>
        <dt>Showing</dt><dd className={reading.changed ? 'is-changed' : undefined}>{reading.shown}</dd>
      </dl>
      {reading.note && <p className="radar-readout-note">{reading.note}</p>}
    </div>
  )
}

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || !!window.navigator.standalone

const isMobileDevice = () =>
  /iPad|iPhone|iPod|Android|Mobi/i.test(navigator.userAgent)

const isIOS = () => /iPad|iPhone|iPod/i.test(navigator.userAgent)

function ApkSection() {
  if (!isAndroidWeb()) return null
  return (
    <div className="card settings-card">
      <SettingRow label="Android app">
        <a className="install-btn apk-download-btn" href={APK_URL}>Download APK</a>
      </SettingRow>
    </div>
  )
}

function InstallSection({ installPrompt, onInstall }) {
  if (isStandalone() || !isMobileDevice()) return null

  if (installPrompt) {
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

function ClearStorageSection() {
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

function useClearStorage() {
  const [cleared, setCleared] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  async function handleClear() {
    if ('caches' in window) {
      const keys = await caches.keys()
      await Promise.all(keys.map(k => caches.delete(k)))
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations()
      await Promise.all(regs.map(r => r.unregister()))
    }
    setCleared(true)
    setTimeout(() => window.location.reload(), 600)
  }

  async function handleDelete() {
    if (!confirmDelete) {
      setConfirmDelete(true)
      setTimeout(() => setConfirmDelete(false), 3500)
      return
    }
    setDeleting(true)
    localStorage.clear()
    if ('caches' in window) {
      const keys = await caches.keys()
      await Promise.all(keys.map(k => caches.delete(k)))
    }
    setTimeout(() => window.location.reload(), 500)
  }

  return { cleared, confirmDelete, setConfirmDelete, deleting, handleClear, handleDelete }
}

const ABOUT_DESC = 'Alek Weather uses free, open-source weather APIs. Open-Meteo provides the forecast, including the full seven-day outlook. In the US, current conditions and the next day or two of hourly detail come from NWS instead, for the range it forecasts hour by hour.'

const ABOUT_APIS = [
  ['Weather & Forecast', 'api.open-meteo.com'],
  ['US Current & Hourly', 'api.weather.gov'],
  ['US Weather Alerts', 'api.weather.gov'],
  ['Canada Weather Alerts', 'api.weather.gc.ca'],
  ['Norway Weather Alerts', 'api.met.no'],
  ['Germany Weather Alerts', 'maps.dwd.de'],
  ['Air Quality', 'air-quality-api.open-meteo.com'],
  ['Geocoding', 'geocoding-api.open-meteo.com'],
]

function AboutSection({ onHelpOpen }) {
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

function UpdateSection() {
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


const NOTIFY_TYPE_LABELS = {
  rain:     'Rain, Snow & Storms',
  alerts:   'Weather Alerts',
  tomorrow: 'Weather Tomorrow',
}

const OPEN_TO_OPTIONS = [{ value: 'home', label: 'Home' }, { value: 'nearest', label: 'Nearest' }]

// Notifications and widgets only exist in the Android app, so only it mentions them.
function openToDesc(openTo) {
  if (openTo !== 'nearest') return "Always opens to Home. Choose Nearest to open to whichever saved place you're at."
  return "Opens to the saved place you're near (within about 15 miles), and to Home anywhere else. " +
    (IS_ANDROID_APP
      ? 'Notifications and widgets follow the place it last opened to.'
      : "Uses this browser's location, which Alek Weather only compares with your saved places.")
}

const SUMMARY_TIME_OPTIONS = SUMMARY_TIMES.map(value => ({ value, label: summaryTimeLabel(value) }))

function NotificationsView({ notifyEnabled, notifyTypes, permission, summaryAt, openTo, onEnabledChange, onTypeToggle, onSummaryAtChange, onBack }) {
  const unsupported = permission === 'unsupported'
  const denied = permission === 'denied'
  const active = notifyEnabled && permission === 'granted'
  const [testSent, setTestSent] = useState(false)
  const testTimer = useRef(null)
  useEffect(() => () => clearTimeout(testTimer.current), [])
  const sendTest = () => {
    if (!sendTestNotification()) return
    setTestSent(true)
    clearTimeout(testTimer.current)
    testTimer.current = setTimeout(() => setTestSent(false), 2500)
  }

  return (
    <>
      {onBack && (
        <button className="back-btn color-coding-back" onClick={onBack} aria-label="Back to settings">
          <ArrowLeft size={18} />
          <span>Back</span>
        </button>
      )}
      <p className="color-coding-desc">Get notified about rain on the way, weather alerts for your area, and what tomorrow looks like.</p>
      <div className="card settings-card">
        <SettingRow label="Notifications">
          {unsupported ? (
            <span className="notify-status-label">Not supported</span>
          ) : (
            <Toggle id="toggle-notify" checked={active} onChange={onEnabledChange} />
          )}
        </SettingRow>
        {denied && (
          <p className="notify-hint">Notifications are blocked for Alek Weather. Turn them on in system settings, then come back here.</p>
        )}
      </div>
      <p className="color-coding-desc">Choose what's worth a notification.</p>
      <div className={`card settings-card${active ? '' : ' settings-card--disabled'}`}>
        {Object.entries(NOTIFY_TYPE_LABELS).map(([type, label]) => (
          <SettingRow key={type} label={label}>
            <Toggle
              id={`toggle-notify-${type}`}
              checked={notifyTypes.includes(type)}
              onChange={() => onTypeToggle(type)}
            />
          </SettingRow>
        ))}
        {onSummaryAtChange && (
          <div className={`settings-row settings-row--nested${notifyTypes.includes('tomorrow') ? '' : ' settings-row--nested-off'}`}>
            <div className="settings-row-label">Time</div>
            <SegmentedControl value={summaryAt} onChange={onSummaryAtChange} options={SUMMARY_TIME_OPTIONS} />
          </div>
        )}
      </div>
      {!unsupported && (
        <div className="card settings-card">
          {active && (
            <button className="settings-row about-row" onClick={sendTest}>
              <div className="settings-row-label">Send a test notification</div>
              {testSent && <span className="notify-status-label">Sent</span>}
            </button>
          )}
          <button className="settings-row about-row" onClick={openNotificationSettings}>
            <div className="settings-row-label">System notification settings</div>
            <ChevronRight size={16} className="about-chevron" />
          </button>
        </div>
      )}
      <p className="color-coding-desc">{openTo === 'nearest'
        ? 'Notifications are for the saved place the app last opened to (Open to is set to Nearest in Settings), so they switch once you open the app somewhere else.'
        : 'Notifications are for your Home location. Without a Home, they use your first saved place, or the last place you opened if nothing is saved.'}</p>
      <p className="color-coding-desc">The forecast is checked about once an hour in the background, including when the app is closed. Precipitation notices say when it starts and how long it lasts. Each spell gets one notice, plus another only if it turns worse, and light rain or snow needs at least a 40% chance. Tomorrow's summary arrives at the time you pick.</p>
      <p className="color-coding-desc">From 10 PM to 7 AM on your phone's clock, only severe weather and severe alerts come through. Everything else waits for morning.</p>
      <p className="color-coding-desc">Weather alerts come from the US National Weather Service, so they only cover places in the US.</p>
      <p className="color-coding-desc">Each kind of notification has its own sound in system settings. Severe alerts can pop up over other apps, and tomorrow's summary arrives without a sound.</p>
    </>
  )
}

const COLOR_CODING_TILES = [
  { key: 'hourly',   label: 'Hourly Forecast'  },
  { key: 'daily',    label: 'Daily Forecast'   },
  { key: 'overview', label: 'Weather Overview' },
  { key: 'details',  label: 'Weather Details'  },
  { key: 'glance',   label: 'Briefing'         },
]

// Whether any colour coding is on: what the one switch for all of it shows.
const anyColorCoding = (colorCoding) => COLOR_CODING_TILES.some(({ key }) => colorCoding[key])

// Settings > Tiles > Details: which tiles the Details card shows, and in what order. Laid
// out two by two like the card itself.
function DetailTilesView({ order, hidden, onChange, onHiddenChange }) {
  const shown = order.filter((id) => !hidden.includes(id))
  const off = order.filter((id) => hidden.includes(id))
  const untouched = isDefaultTileOrder(order) && !hidden.length
  return (
    <>
      <p className="color-coding-desc">Drag the tiles into the order you want. Tap − to hide one, and + to bring it back.</p>
      <div className="reorder-grid">
        <ReorderList
          variant="tile"
          blocks={shown}
          meta={tileMeta}
          // The card always keeps one tile.
          removable={shown.length > 1 ? shown : []}
          onRemove={(id) => onHiddenChange([...hidden, id])}
          onMove={(id, overId) => onChange(moveTile(order, id, overId))}
        />
      </div>
      {off.length > 0 && (
        <>
          <div className="settings-group-label">Hidden</div>
          <div className="reorder-grid">
            {off.map((id) => {
              const { label, Icon } = tileMeta(id)
              return (
                <button
                  key={id}
                  type="button"
                  className="card reorder-tile reorder-tile--hidden"
                  onClick={() => onHiddenChange(hidden.filter((h) => h !== id))}
                  aria-label={`Show ${label}`}
                >
                  <span className="reorder-tile-handle">
                    <Icon size={22} className="reorder-row-icon" aria-hidden="true" />
                    <span className="reorder-tile-label">{label}</span>
                  </span>
                  <span className="reorder-row-action reorder-row-action--add reorder-tile-badge" aria-hidden="true">
                    <Plus size={14} strokeWidth={3} />
                  </span>
                </button>
              )
            })}
          </div>
        </>
      )}
      <p className="color-coding-desc">Air Quality and Storms only show when there's something to report. The last tile on the card stretches to fill its row.</p>
      <div className="card settings-card">
        <button
          type="button"
          className="settings-row about-row"
          onClick={() => { onChange([...DEFAULT_TILE_ORDER]); onHiddenChange([]) }}
          disabled={untouched}
        >
          <div className="settings-row-label">Reset to the original tiles</div>
        </button>
      </div>
    </>
  )
}

function ColorCodingView({ colorCoding, onToggle, onSetAll, onBack }) {
  const tiles = COLOR_CODING_TILES
  const on = anyColorCoding(colorCoding)
  return (
    <>
      {onBack && (
        <button className="back-btn color-coding-back" onClick={onBack} aria-label="Back to settings">
          <ArrowLeft size={18} />
          <span>Back</span>
        </button>
      )}
      <div className="card settings-card">
        <SettingRow label="Color Coding">
          <Toggle id="toggle-cc-all" checked={on} onChange={() => onSetAll(!on)} />
        </SettingRow>
      </div>
      <p className="color-coding-desc">Choose which tiles color their readings by how hot, cold, or severe they are.</p>
      <div className="card settings-card">
        {tiles.map(({ key, label }) => (
          <SettingRow key={key} label={label}>
            <Toggle id={`toggle-cc-${key}`} checked={colorCoding[key]} onChange={() => onToggle(key)} />
          </SettingRow>
        ))}
      </div>
      <p className="color-coding-desc">Add a glow to color-coded temperatures at the extremes: a warm glow when it's very hot, a frosty one when it's freezing.</p>
      <div className="card settings-card">
        <SettingRow label="Heat Glow">
          <Toggle id="toggle-cc-glow" checked={colorCoding.glow} onChange={() => onToggle('glow')} />
        </SettingRow>
        <SettingRow label="Frozen Effect">
          <Toggle id="toggle-cc-frost" checked={colorCoding.frost} onChange={() => onToggle('frost')} />
        </SettingRow>
      </div>
    </>
  )
}

function WeatherEffectsView({ weatherAnimations, onWeatherAnimationsChange, gyroscope, onGyroscopeChange, onBack }) {
  return (
    <>
      {onBack && (
        <button className="back-btn color-coding-back" onClick={onBack} aria-label="Back to settings">
          <ArrowLeft size={18} />
          <span>Back</span>
        </button>
      )}
      <p className="color-coding-desc">Color and animate the background with the current conditions: rain, snow, clouds, and more.</p>
      <div className="card settings-card">
        <SettingRow label="Weather Effects">
          <Toggle id="toggle-weather-anim" checked={weatherAnimations} onChange={onWeatherAnimationsChange} />
        </SettingRow>
      </div>
      {isMobileDevice() && (
        <>
          <p className="color-coding-desc">Tilt the effects with your device's motion for a sense of depth.</p>
          <div className={`card settings-card${weatherAnimations ? '' : ' settings-card--disabled'}`}>
            <SettingRow label="Gyroscope Tilt">
              <Toggle id="toggle-gyroscope" checked={gyroscope} onChange={onGyroscopeChange} />
            </SettingRow>
          </div>
        </>
      )}
    </>
  )
}

const ICON_SET_OPTIONS = [
  { value: 'color', label: 'Color' },
  { value: 'line',  label: 'Line'  },
]

const ICON_PREVIEW_IDS = [
  ['sun', 'Clear'], ['sunCloud', 'Partly cloudy'], ['rain', 'Rain'],
  ['snow', 'Snow'], ['storm', 'Thunderstorm'], ['moon', 'Clear night'],
]

function IconSetPreview() {
  return (
    <div className="icon-set-preview" aria-hidden="true">
      {ICON_PREVIEW_IDS.map(([id, label]) => (
        <span key={id} className="icon-set-preview-cell" title={label}>
          <WeatherIcon id={id} />
        </span>
      ))}
    </div>
  )
}

function IconsSection({ iconSet, onIconSetChange, iconMotion, onIconMotionChange }) {
  return (
    <>
      <p className="color-coding-desc">Choose the weather icons.</p>
      <div className="card settings-card">
        <SettingRow label="Icon Style">
          <SegmentedControl value={iconSet} onChange={onIconSetChange} options={ICON_SET_OPTIONS} />
        </SettingRow>
        <IconSetPreview />
        <SettingRow label="Animated Icons">
          <Toggle id="toggle-icon-motion" checked={iconMotion} onChange={onIconMotionChange} />
        </SettingRow>
      </div>
    </>
  )
}

function AppIconSection() {
  const [icon, setIcon] = useState(currentAppIcon)
  const choose = (id) => {
    if (id === icon) return
    if (setAppIcon(id)) {
      setIcon(id)
      haptic('tap')
    }
  }
  return (
    <>
      <p className="color-coding-desc">Choose the color of the app's home-screen icon. For an icon that shows the live weather, add the Weather icon widget; it uses this color too.</p>
      <div className="card settings-card">
        <div className="settings-row app-icon-row">
          <div className="settings-row-label">App Icon</div>
          <div className="app-icon-options" role="radiogroup" aria-label="App icon">
            {APP_ICONS.map((option) => (
              <button
                key={option.id}
                type="button"
                className={`app-icon-option${icon === option.id ? ' active' : ''}`}
                role="radio"
                aria-checked={icon === option.id}
                onClick={() => choose(option.id)}
              >
                <img src={option.src} alt="" width="48" height="48" draggable="false" />
                <span>{option.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}

const MATERIAL_SEEDS = [
  { value: '#6750a4', label: 'Purple'  },
  { value: '#0b57d0', label: 'Blue'    },
  { value: '#00696e', label: 'Teal'    },
  { value: '#146c2e', label: 'Green'   },
  { value: '#8f4c00', label: 'Orange'  },
  { value: '#b3261e', label: 'Red'     },
  { value: '#8c4a60', label: 'Rose'    },
]

function CardTransparencyRow({ transparency, onTransparencyChange, onPeekChange, disabled }) {
  return (
    <div className={`settings-row md-slider-row${disabled ? ' settings-row--disabled' : ''}`}>
      <div className="settings-row-label">Card Transparency</div>
      <div className="md-slider-wrap">
        <input
          className="md-slider"
          type="range"
          min="0"
          max={MAX_CARD_TRANSPARENCY}
          step="5"
          value={transparency}
          style={{ '--fill': `${(transparency / MAX_CARD_TRANSPARENCY) * 100}%` }}
          disabled={disabled}
          onChange={e => onTransparencyChange(Number(e.target.value))}
          onPointerDown={() => onPeekChange(true)}
          onPointerUp={() => onPeekChange(false)}
          onPointerCancel={() => onPeekChange(false)}
          aria-label="Card transparency"
        />
      </div>
    </div>
  )
}

function NoSkyNote() {
  return (
    <p className="color-coding-desc">
      Card transparency needs a sky to show through; turn Weather Effects back on to use it.
    </p>
  )
}

function GlassSection({ transparency, onTransparencyChange, onPeekChange, weatherAnimations }) {
  return (
    <>
      <p className="color-coding-desc">Choose how much of the sky behind the cards shows through the glass.</p>
      <div className="card settings-card md-peek-host">
        <CardTransparencyRow
          transparency={transparency}
          onTransparencyChange={onTransparencyChange}
          onPeekChange={onPeekChange}
          disabled={!weatherAnimations}
        />
      </div>
      {!weatherAnimations && <NoSkyNote />}
    </>
  )
}

function MaterialYouSection({ color, onColorChange, transparency, onTransparencyChange, onPeekChange, weatherAnimations }) {
  const wallpaper = systemSeed()
  const following = color === SYSTEM_SEED
  const custom = !following && !MATERIAL_SEEDS.some(seed => seed.value === color)
  return (
    <>
      <p className="color-coding-desc">Choose the color the Material You theme is built from.</p>
      <div className="card settings-card md-peek-host">
        <div className="settings-row md-color-row">
          <div className="settings-row-label">Theme Color</div>
          <div className="md-swatches">
            {wallpaper && (
              <button
                className={`md-swatch md-swatch--system${following ? ' active' : ''}`}
                style={{ '--swatch': wallpaper }}
                onClick={() => onColorChange(SYSTEM_SEED)}
                aria-label="Wallpaper color (Material You)"
                aria-pressed={following}
                title="Wallpaper color"
              />
            )}
            {MATERIAL_SEEDS.map(seed => (
              <button
                key={seed.value}
                className={`md-swatch${color === seed.value ? ' active' : ''}`}
                style={{ '--swatch': seed.value }}
                onClick={() => onColorChange(seed.value)}
                aria-label={seed.label}
                aria-pressed={color === seed.value}
                title={seed.label}
              />
            ))}
            <label
              className={`md-swatch md-swatch--custom${custom ? ' active' : ''}`}
              style={custom ? { '--swatch': color } : undefined}
              title="Custom color"
            >
              <input
                type="color"
                value={following ? (wallpaper ?? '#6750a4') : color}
                onChange={e => onColorChange(e.target.value)}
                aria-label="Custom theme color"
              />
            </label>
          </div>
        </div>
        <CardTransparencyRow
          transparency={transparency}
          onTransparencyChange={onTransparencyChange}
          onPeekChange={onPeekChange}
          disabled={!weatherAnimations}
        />
      </div>
      {!weatherAnimations && <NoSkyNote />}
    </>
  )
}

function ThemeView({ darkMode, onDarkModeChange, platformTheme, onPlatformThemeChange, materialColor, onMaterialColorChange, cardTransparency, onCardTransparencyChange, onPeekChange, weatherAnimations, cardLayout, onCardLayoutChange, iconSet, onIconSetChange, iconMotion, onIconMotionChange, onBack }) {
  return (
    <>
      {onBack && (
        <button className="back-btn color-coding-back" onClick={onBack} aria-label="Back to settings">
          <ArrowLeft size={18} />
          <span>Back</span>
        </button>
      )}
      <p className="color-coding-desc">Choose the app's appearance.</p>
      <div className="card settings-card">
        <SettingRow label="Theme">
          <SegmentedControl
            value={darkMode}
            onChange={onDarkModeChange}
            options={[
              { value: 'off',    label: 'Light'  },
              { value: 'on',     label: 'Dark'   },
              { value: 'system', label: 'System' },
            ]}
          />
        </SettingRow>
      </div>
      <p className="color-coding-desc">
        {IS_PHONE
          ? "Choose the app's style."
          : "Choose the app's style."}
      </p>
      <div className="card settings-card">
        <SettingRow label="App Style">
          <SegmentedControl
            value={platformTheme}
            onChange={onPlatformThemeChange}
            options={[
              { value: 'ios',     label: 'iOS'     },
              { value: 'android', label: 'Android' },
              ...(IS_PHONE ? [] : [{ value: 'web', label: 'Web' }]),
            ]}
          />
        </SettingRow>
      </div>
      {platformTheme === 'android' && (
        <MaterialYouSection
          color={materialColor}
          onColorChange={onMaterialColorChange}
          transparency={cardTransparency}
          onTransparencyChange={onCardTransparencyChange}
          onPeekChange={onPeekChange}
          weatherAnimations={weatherAnimations}
        />
      )}
      {platformTheme === 'ios' && (
        <GlassSection
          transparency={cardTransparency}
          onTransparencyChange={onCardTransparencyChange}
          onPeekChange={onPeekChange}
          weatherAnimations={weatherAnimations}
        />
      )}
      {platformTheme !== 'web' && onCardLayoutChange && (
        <>
          <p className="color-coding-desc">Show the forecast as separate cards, or joined into one sheet.</p>
          <div className="card settings-card">
            <SettingRow label="Layout">
              <SegmentedControl
                value={cardLayout}
                onChange={onCardLayoutChange}
                options={[
                  { value: 'separate',  label: 'Separate'  },
                  { value: 'connected', label: 'Connected' },
                ]}
              />
            </SettingRow>
          </div>
        </>
      )}
      {onIconSetChange && (
        <IconsSection
          iconSet={iconSet}
          onIconSetChange={onIconSetChange}
          iconMotion={iconMotion}
          onIconMotionChange={onIconMotionChange}
        />
      )}
      {canChooseAppIcon() && <AppIconSection />}
    </>
  )
}

function UnitsView({ unit, onUnitChange, units, onUnitGroupChange, onBack }) {
  return (
    <>
      {onBack && (
        <button className="back-btn color-coding-back" onClick={onBack} aria-label="Back to settings">
          <ArrowLeft size={18} />
          <span>Back</span>
        </button>
      )}
      <div className="card settings-card">
        <SettingRow label="Temperature">
          <SegmentedControl
            value={unit}
            onChange={onUnitChange}
            options={[
              { value: 'F', label: '°F' },
              { value: 'C', label: '°C' },
            ]}
          />
        </SettingRow>
        {UNIT_GROUP_KEYS.map((group) => (
          <SettingRow key={group} label={UNIT_GROUPS[group].label}>
            <SegmentedControl
              value={units[group]}
              onChange={(value) => onUnitGroupChange(group, value)}
              options={UNIT_GROUPS[group].options}
            />
          </SettingRow>
        ))}
      </div>
    </>
  )
}

// The Theme page's props, out of the settings' own.
function themeViewProps(bodyProps) {
  return {
    darkMode: bodyProps.darkMode,
    onDarkModeChange: bodyProps.onDarkModeChange,
    platformTheme: bodyProps.platformTheme,
    onPlatformThemeChange: bodyProps.onPlatformThemeChange,
    materialColor: bodyProps.materialColor,
    onMaterialColorChange: bodyProps.onMaterialColorChange,
    cardTransparency: bodyProps.cardTransparency,
    onCardTransparencyChange: bodyProps.onCardTransparencyChange,
    weatherAnimations: bodyProps.weatherAnimations,
    cardLayout: bodyProps.cardLayout,
    onCardLayoutChange: bodyProps.onCardLayoutChange,
    iconSet: bodyProps.iconSet,
    onIconSetChange: bodyProps.onIconSetChange,
    iconMotion: bodyProps.iconMotion,
    onIconMotionChange: bodyProps.onIconMotionChange,
  }
}

function unitsViewProps(bodyProps) {
  return {
    unit: bodyProps.unit,
    onUnitChange: bodyProps.onUnitChange,
    units: bodyProps.units,
    onUnitGroupChange: bodyProps.onUnitGroupChange,
  }
}

function RadarCoverageNote({ onHelpOpen }) {
  return (
    <div className="radar-coverage-note" role="note">
      <AlertTriangle size={16} aria-hidden="true" />
      <p>
        MRMS, NEXRAD and the radar forecast only cover the US, so this location uses RainViewer.
        {onHelpOpen && (
          <>
            {' '}
            <button type="button" className="radar-coverage-link" onClick={onHelpOpen}>Learn why</button>
          </>
        )}
      </p>
    </div>
  )
}

function RadarSettingsView({ radarMode, onRadarModeChange, radarSource, onRadarSourceChange, radarOutsideUs, onRadarHelpOpen, radarEnhanced, onAccuracyOpen, onBack }) {
  return (
    <>
      {onBack && (
        <button className="back-btn color-coding-back" onClick={onBack} aria-label="Back to settings">
          <ArrowLeft size={18} />
          <span>Back</span>
        </button>
      )}
      <p className="color-coding-desc">Choose how the radar map plays back and where its data comes from.</p>
      <div className="card settings-card">
        <SettingRow label="Timeline">
          <SegmentedControl
            value={radarMode}
            onChange={onRadarModeChange}
            options={[
              { value: 'combined', label: 'Combined' },
              { value: 'split',    label: 'Split'    },
            ]}
          />
        </SettingRow>
        <button className="settings-row about-row" onClick={onAccuracyOpen}>
          <div className="settings-row-label">Enhanced accuracy</div>
          <span className="settings-row-trail">
            <span className="settings-row-value">{radarEnhanced ? 'On' : 'Off'}</span>
            <ChevronRight size={16} className="about-chevron" />
          </span>
        </button>
      </div>
      <p className="color-coding-desc">Radar source. Outside the US, RainViewer is always used.</p>
      <div className="card settings-card">
        <div className="settings-row radar-source-row">
          <SegmentedControl
            value={radarSource}
            onChange={onRadarSourceChange}
            options={[
              { value: 'auto',   label: 'Default' },
              { value: 'rainviewer', label: 'RainViewer' },
              { value: 'mrms',   label: 'MRMS'   },
              { value: 'nexrad', label: 'NEXRAD' },
            ]}
          />
        </div>
      </div>
      {radarOutsideUs && <RadarCoverageNote onHelpOpen={onRadarHelpOpen} />}
      <p className="color-coding-desc">{RADAR_SOURCE_DESC[radarSource]}</p>
    </>
  )
}

function AccuracySettingsView({ radarEnhanced, onRadarEnhancedChange, radarSensitivity, onRadarSensitivityChange, radarReading, radarPlace, radarOutsideUs, onBack }) {
  return (
    <>
      {onBack && (
        <button className="back-btn color-coding-back" onClick={onBack} aria-label="Back to settings">
          <ArrowLeft size={18} />
          <span>Back</span>
        </button>
      )}
      <p className="color-coding-desc">{ACCURACY_DESC}</p>
      <div className="card settings-card">
        <SettingRow label="Enhanced accuracy">
          <Toggle id="toggle-radar-enhanced" checked={radarEnhanced} onChange={onRadarEnhancedChange} />
        </SettingRow>
        {radarEnhanced && (
          <SettingRow label="Sensitivity">
            <SegmentedControl value={radarSensitivity} onChange={onRadarSensitivityChange} options={RADAR_SENSITIVITY_OPTIONS} />
          </SettingRow>
        )}
        {radarEnhanced && sensitivityNote(radarSensitivity, radarOutsideUs) && (
          <p className="settings-row-info">{sensitivityNote(radarSensitivity, radarOutsideUs)}</p>
        )}
      </div>
      {radarReading && (
        <div className="card settings-card">
          <RadarReadout reading={radarReading} place={radarPlace} />
        </div>
      )}
    </>
  )
}

// A line under the radar source picker saying what the selected one does.
const RADAR_SOURCE_DESC = {
  auto: 'NOAA radar throughout: the national mosaic zoomed out, the nearest radar station zoomed in, and the HRRR model for the forecast.',
  rainviewer: 'RainViewer\'s global radar, with NOAA\'s HRRR model for the forecast. Coarser and updated less often than NOAA\'s own radar.',
  mrms: 'NOAA\'s national radar mosaic, updated about every 5 minutes. Smooth coverage at any zoom.',
  nexrad: 'The nearest single radar station. The sharpest detail, but it only reaches about 230 km out.',
}

function radarViewProps(bodyProps) {
  return {
    radarMode: bodyProps.radarMode,
    onRadarModeChange: bodyProps.onRadarModeChange,
    radarSource: bodyProps.radarSource,
    onRadarSourceChange: bodyProps.onRadarSourceChange,
    radarOutsideUs: bodyProps.radarOutsideUs,
    onRadarHelpOpen: bodyProps.onRadarHelpOpen,
  }
}

function accuracyViewProps(bodyProps) {
  return {
    radarEnhanced: bodyProps.radarEnhanced,
    onRadarEnhancedChange: bodyProps.onRadarEnhancedChange,
    radarSensitivity: bodyProps.radarSensitivity,
    onRadarSensitivityChange: bodyProps.onRadarSensitivityChange,
    radarReading: bodyProps.radarReading,
    radarPlace: bodyProps.radarPlace,
    radarOutsideUs: bodyProps.radarOutsideUs,
  }
}

function SettingsBody({ onHelpOpen, onExploreOpen, darkMode, onDarkModeChange, unit, onUnitChange, onUnitGroupChange, nowcastMode, onNowcastModeChange, onColorCodingOpen, onRadarOpen, onWeatherEffectsOpen, onUnitsOpen, onThemeOpen, onNotificationsOpen, onDetailTilesOpen, platformTheme, weatherAnimations, onWeatherAnimationsChange, haptics, onHapticsChange, installPrompt, onInstall, openTo, onOpenToChange }) {
  const changeUnitSystem = (value) => {
    onUnitChange(value)
    for (const group of UNIT_GROUP_KEYS) onUnitGroupChange(group, UNIT_SYSTEMS[value][group])
  }
  return (
    <>
      <div className="settings-group-label">Appearance</div>
      <div className="card settings-card">
        <div className="settings-row settings-row--link" onClick={onThemeOpen}>
          <div className="settings-row-label">Theme</div>
          <div className="settings-row-controls">
            <div className="theme-seg-wrap" onClick={e => e.stopPropagation()}>
              <SegmentedControl
                value={darkMode}
                onChange={onDarkModeChange}
                options={[
                  { value: 'off',    label: 'Light'  },
                  { value: 'on',     label: 'Dark'   },
                  { value: 'system', label: 'System' },
                ]}
              />
            </div>
            {/* Deeper theme options (platform style) live on their own page. */}
            <button className="theme-chevron-btn" onClick={(e) => { e.stopPropagation(); onThemeOpen() }} aria-label="More theme options">
              <ChevronRight size={16} className="about-chevron" />
            </button>
          </div>
        </div>
        {/* A link to the Color Coding page, where it is switched on and off. */}
        <button className="settings-row about-row" onClick={onColorCodingOpen}>
          <div className="settings-row-label">Color Coding</div>
          <ChevronRight size={16} className="about-chevron" />
        </button>
        {isMobileDevice() ? (
          <button className="settings-row about-row" onClick={onWeatherEffectsOpen}>
            <div className="settings-row-label">Weather Effects</div>
            <ChevronRight size={16} className="about-chevron" />
          </button>
        ) : (
          <div className="settings-row">
            <div className="settings-row-label">Weather Effects</div>
            <div className="settings-row-controls">
              <Toggle id="toggle-weather-anim" checked={weatherAnimations} onChange={onWeatherAnimationsChange} />
            </div>
          </div>
        )}
        {/* One switch for every unit; the page sets any one apart. */}
        <div className="settings-row settings-row--link" onClick={onUnitsOpen}>
          <div className="settings-row-label">Units</div>
          <div className="settings-row-controls">
            <div className="theme-seg-wrap" onClick={e => e.stopPropagation()}>
              <SegmentedControl
                value={unit}
                onChange={changeUnitSystem}
                options={[
                  { value: 'F', label: '°F' },
                  { value: 'C', label: '°C' },
                ]}
              />
            </div>
            <button className="theme-chevron-btn" onClick={(e) => { e.stopPropagation(); onUnitsOpen() }} aria-label="All units">
              <ChevronRight size={16} className="about-chevron" />
            </button>
          </div>
        </div>
      </div>

      <div className="settings-group-label">Tiles</div>
      <div className="card settings-card">
        <SettingRow label="Precipitation">
          <SegmentedControl
            value={nowcastMode}
            onChange={onNowcastModeChange}
            options={[
              { value: 'on',   label: 'On'   },
              { value: 'auto', label: 'Auto' },
              { value: 'off',  label: 'Off'  },
            ]}
          />
        </SettingRow>
        <button className="settings-row about-row" onClick={onRadarOpen}>
          <div className="settings-row-label">Radar</div>
          <ChevronRight size={16} className="about-chevron" />
        </button>
        {/* The Web style lays Details out as its own page, with no tiles to order. */}
        {onDetailTilesOpen && platformTheme !== 'web' && (
          <button className="settings-row about-row" onClick={onDetailTilesOpen}>
            <div className="settings-row-label">Details</div>
            <ChevronRight size={16} className="about-chevron" />
          </button>
        )}
      </div>

      {openTo && (
        <>
          <div className="settings-group-label">Places</div>
          <div className="card settings-card">
            <SettingRow label="Open to">
              <SegmentedControl value={openTo} onChange={onOpenToChange} options={OPEN_TO_OPTIONS} />
            </SettingRow>
            <p className="notify-hint">{openToDesc(openTo)}</p>
          </div>
        </>
      )}

      {IS_ANDROID_APP && (
        <>
          <div className="settings-group-label">Notifications</div>
          <div className="card settings-card">
            <button className="settings-row about-row" onClick={onNotificationsOpen}>
              <div className="settings-row-label">Notifications</div>
              <ChevronRight size={16} className="about-chevron" />
            </button>
          </div>
        </>
      )}

      <div className="settings-group-label">Other</div>
      {IS_ANDROID_APP && (
        <div className="card settings-card">
          <SettingRow label="Haptics">
            <Toggle id="toggle-haptics" checked={haptics} onChange={onHapticsChange} />
          </SettingRow>
        </div>
      )}
      {IS_ANDROID_APP && <UpdateSection />}
      <ApkSection />
      <InstallSection installPrompt={installPrompt} onInstall={onInstall} />
      <ClearStorageSection />
      <AboutSection onHelpOpen={onHelpOpen} />

      <div className="settings-footer">
        <p className="settings-version">Version {APP_VERSION_LABEL}</p>
        {IS_ANDROID_APP && <p className="settings-version">Android {ANDROID_VERSION_LABEL}</p>}
        <StudioMark className="settings-studio" onExploreOpen={onExploreOpen} />
      </div>
    </>
  )
}

const SUB_VIEW_TITLES = { colorcoding: 'Color Coding', radar: 'Radar', accuracy: 'Enhanced Accuracy', effects: 'Weather Effects', units: 'Units', theme: 'Theme', notifications: 'Notifications', detailtiles: 'Details' }

const WEB_SECTION_KEY = 'alek-weather-web-settings-section'

function WebRow({ label, desc, children, danger, disabled }) {
  return (
    <div className={`ws-row${danger ? ' ws-row--danger' : ''}${disabled ? ' settings-row--disabled' : ''}`}>
      <div className="ws-row-text">
        <div className="ws-row-label">{label}</div>
        {desc && <div className="ws-row-desc">{desc}</div>}
      </div>
      <div className="ws-row-control">{children}</div>
    </div>
  )
}

function WebGroup({ title, children }) {
  return (
    <section className="card settings-card ws-group">
      {title && <h4 className="ws-group-title">{title}</h4>}
      {children}
    </section>
  )
}

function WebDataSection() {
  const { cleared, confirmDelete, setConfirmDelete, deleting, handleClear, handleDelete } = useClearStorage()
  return (
    <WebGroup>
      <WebRow label="Refresh app" desc="Reload the latest version of Alek Weather. Your places and settings are kept.">
        <button className="ws-btn" onClick={handleClear} disabled={cleared || deleting}>
          <RefreshCw size={15} aria-hidden="true" />
          {cleared ? 'Refreshing…' : 'Refresh'}
        </button>
      </WebRow>
      <WebRow label="Delete data" desc="Remove every saved place, recent search and setting from this browser. This can't be undone." danger>
        <button
          className={`ws-btn ws-btn--danger${confirmDelete ? ' confirming' : ''}`}
          onClick={handleDelete}
          onBlur={() => setConfirmDelete(false)}
          disabled={deleting || cleared}
        >
          <Trash2 size={15} aria-hidden="true" />
          {deleting ? 'Deleting…' : confirmDelete ? 'Click again to confirm' : 'Delete'}
        </button>
      </WebRow>
    </WebGroup>
  )
}

function WebSettings({
  darkMode, onDarkModeChange, platformTheme, onPlatformThemeChange,
  unit, onUnitChange, units, onUnitGroupChange,
  nowcastMode, onNowcastModeChange,
  radarMode, onRadarModeChange, radarSource, onRadarSourceChange, radarEnhanced, onRadarEnhancedChange,
  radarSensitivity, onRadarSensitivityChange, radarReading, radarPlace,
  radarOutsideUs, onRadarHelpOpen,
  weatherAnimations, onWeatherAnimationsChange, iconMotion, onIconMotionChange, iconSet, onIconSetChange,
  radarSweep, onRadarSweepChange,
  colorCoding, onColorCodingToggle, onHelpOpen, onExploreOpen,
  notifyEnabled, notifyTypes, notifyPermission, onNotifyEnabledChange, onNotifyTypeToggle, notifySummaryAt, onNotifySummaryAtChange, openTo, onOpenToChange,
}) {
  const sections = [
    { id: 'appearance', label: 'Appearance', Icon: Palette, desc: 'How the app looks, and what moves.' },
    { id: 'colors', label: 'Color Coding', Icon: Flame, desc: 'Color readings by how hot, cold or severe they are.' },
    { id: 'units', label: 'Units', Icon: Thermometer, desc: 'Switching is instant. The forecast is converted, not fetched again.' },
    { id: 'forecast', label: 'Forecast', Icon: CloudRain, desc: 'What the forecast pages show.' },
    { id: 'radar', label: 'Radar', Icon: RadarIcon, desc: 'How the radar map plays and where its data comes from.' },
    { id: 'accuracy', label: 'Enhanced Accuracy', Icon: Crosshair, desc: ACCURACY_DESC },
    ...(openTo ? [{ id: 'places', label: 'Places', Icon: MapPin, desc: 'Which place the app opens to.' }] : []),
    ...(IS_ANDROID_APP ? [{ id: 'notifications', label: 'Notifications', Icon: Bell, desc: 'Rain on the way, weather alerts and tomorrow’s outlook.' }] : []),
    { id: 'data', label: 'App & Data', Icon: Database, desc: 'Keep the app up to date, or start over.' },
    { id: 'about', label: 'About', Icon: Info, desc: 'Where the weather comes from.' },
  ]

  const [section, setSectionState] = useState(() => {
    try {
      const saved = localStorage.getItem(WEB_SECTION_KEY)
      if (sections.some(s => s.id === saved)) return saved
    } catch { /* storage unavailable: start at the top */ }
    return 'appearance'
  })
  const setSection = (id) => {
    setSectionState(id)
    try { localStorage.setItem(WEB_SECTION_KEY, id) } catch { /* not remembered, that's all */ }
  }
  const current = sections.find(s => s.id === section) ?? sections[0]

  const tiles = COLOR_CODING_TILES

  let content
  switch (current.id) {
    case 'appearance':
      content = (
        <>
          <WebGroup title="Theme">
            <WebRow label="Color scheme" desc="Light, dark, or follow your system setting.">
              <SegmentedControl
                value={darkMode}
                onChange={onDarkModeChange}
                options={[
                  { value: 'off', label: 'Light' },
                  { value: 'on', label: 'Dark' },
                  { value: 'system', label: 'System' },
                ]}
              />
            </WebRow>
            {!IS_DESKTOP && (
              <WebRow label="App style" desc="Web is this desktop layout. iOS and Android switch to the phone designs.">
                <SegmentedControl
                  value={platformTheme}
                  onChange={onPlatformThemeChange}
                  options={[
                    { value: 'ios', label: 'iOS' },
                    { value: 'android', label: 'Android' },
                    ...(IS_PHONE ? [] : [{ value: 'web', label: 'Web' }]),
                  ]}
                />
              </WebRow>
            )}
          </WebGroup>
          <WebGroup title="Motion">
            <WebRow label="Weather effects" desc="An animated sky behind the forecast, with rain, snow and fog to match the conditions.">
              <Toggle id="ws-weather-anim" checked={weatherAnimations} onChange={onWeatherAnimationsChange} />
            </WebRow>
            <WebRow label="Radar sweep" desc="A spinning beam while the radar loads, which paints the first frame in.">
              <Toggle id="ws-radar-sweep" checked={radarSweep} onChange={onRadarSweepChange} />
            </WebRow>
          </WebGroup>
          <WebGroup title="Icons">
            <WebRow label="Icon style">
              <SegmentedControl value={iconSet} onChange={onIconSetChange} options={ICON_SET_OPTIONS} />
            </WebRow>
            <IconSetPreview />
            <WebRow label="Animated icons">
              <Toggle id="ws-icon-motion" checked={iconMotion} onChange={onIconMotionChange} />
            </WebRow>
          </WebGroup>
        </>
      )
      break
    case 'colors':
      content = (
        <>
          <WebGroup title="Color-coded tiles">
            {tiles.map(({ key, label }) => (
              <WebRow key={key} label={label}>
                <Toggle id={`ws-cc-${key}`} checked={colorCoding[key]} onChange={() => onColorCodingToggle(key)} />
              </WebRow>
            ))}
          </WebGroup>
          <WebGroup title="Extremes">
            <WebRow label="Heat glow" desc="A warm glow on color-coded temperatures when it's very hot.">
              <Toggle id="ws-cc-glow" checked={colorCoding.glow} onChange={() => onColorCodingToggle('glow')} />
            </WebRow>
            <WebRow label="Frozen effect" desc="A frosty edge on color-coded temperatures when it's freezing.">
              <Toggle id="ws-cc-frost" checked={colorCoding.frost} onChange={() => onColorCodingToggle('frost')} />
            </WebRow>
          </WebGroup>
        </>
      )
      break
    case 'units':
      content = (
        <WebGroup>
          <WebRow label="Temperature">
            <SegmentedControl
              value={unit}
              onChange={onUnitChange}
              options={[{ value: 'F', label: '°F' }, { value: 'C', label: '°C' }]}
            />
          </WebRow>
          {UNIT_GROUP_KEYS.map((group) => (
            <WebRow key={group} label={UNIT_GROUPS[group].label}>
              <SegmentedControl
                value={units[group]}
                onChange={(value) => onUnitGroupChange(group, value)}
                options={UNIT_GROUPS[group].options}
              />
            </WebRow>
          ))}
        </WebGroup>
      )
      break
    case 'forecast':
      content = (
        <WebGroup>
          <WebRow label="Precipitation chart" desc="The minute-by-minute rain and snow chart. Auto shows it only when precipitation is on the way.">
            <SegmentedControl
              value={nowcastMode}
              onChange={onNowcastModeChange}
              options={[
                { value: 'on', label: 'On' },
                { value: 'auto', label: 'Auto' },
                { value: 'off', label: 'Off' },
              ]}
            />
          </WebRow>
        </WebGroup>
      )
      break
    case 'places':
      content = (
        <WebGroup>
          <WebRow label="Open to" desc={openToDesc(openTo)}>
            <SegmentedControl value={openTo} onChange={onOpenToChange} options={OPEN_TO_OPTIONS} />
          </WebRow>
        </WebGroup>
      )
      break
    case 'radar':
      content = (
        <WebGroup>
          <WebRow label="Timeline" desc="Play past and forecast radar on one scrubber, or switch between them on the map. Forecast frames are US only.">
            <SegmentedControl
              value={radarMode}
              onChange={onRadarModeChange}
              options={[
                { value: 'combined', label: 'Combined' },
                { value: 'split', label: 'Split' },
              ]}
            />
          </WebRow>
          <WebRow label="Radar source" desc={`US only. ${RADAR_SOURCE_DESC[radarSource]}`}>
            <SegmentedControl
              value={radarSource}
              onChange={onRadarSourceChange}
              options={[
                { value: 'auto', label: 'Default' },
                { value: 'rainviewer', label: 'RainViewer' },
                { value: 'mrms', label: 'MRMS' },
                { value: 'nexrad', label: 'NEXRAD' },
              ]}
            />
          </WebRow>
          {radarOutsideUs && <RadarCoverageNote onHelpOpen={onRadarHelpOpen} />}
        </WebGroup>
      )
      break
    case 'accuracy':
      content = (
        <>
          <WebGroup>
            <WebRow label="Enhanced accuracy" desc="Let the radar correct the current conditions.">
              <Toggle id="ws-radar-enhanced" checked={radarEnhanced} onChange={onRadarEnhancedChange} />
            </WebRow>
            {radarEnhanced && (
              <WebRow
                label="Sensitivity"
                desc={sensitivityNote(radarSensitivity, radarOutsideUs)}
              >
                <SegmentedControl value={radarSensitivity} onChange={onRadarSensitivityChange} options={RADAR_SENSITIVITY_OPTIONS} />
              </WebRow>
            )}
          </WebGroup>
          {radarReading && (
            <WebGroup>
              <RadarReadout reading={radarReading} place={radarPlace} />
            </WebGroup>
          )}
        </>
      )
      break
    case 'notifications':
      content = (
        <div className="ws-legacy">
          <NotificationsView
            notifyEnabled={notifyEnabled}
            notifyTypes={notifyTypes}
            permission={notifyPermission}
            summaryAt={notifySummaryAt}
            openTo={openTo}
            onEnabledChange={onNotifyEnabledChange}
            onTypeToggle={onNotifyTypeToggle}
            onSummaryAtChange={onNotifySummaryAtChange}
          />
        </div>
      )
      break
    case 'data':
      content = (
        <>
          {IS_ANDROID_APP && <div className="ws-legacy"><UpdateSection /></div>}
          {isAndroidWeb() && <div className="ws-legacy"><ApkSection /></div>}
          <WebDataSection />
        </>
      )
      break
    case 'about':
      content = (
        <>
          <WebGroup>
            <p className="ws-about-desc">{ABOUT_DESC}</p>
          </WebGroup>
          <WebGroup>
            <WebRow label="Version">
              <span className="ws-version">{APP_VERSION_LABEL}</span>
            </WebRow>
            {IS_ANDROID_APP && (
              <WebRow label="Android app">
                <span className="ws-version">{ANDROID_VERSION_LABEL}</span>
              </WebRow>
            )}
            {onHelpOpen && (
              <WebRow label="Help" desc="Answers for when something isn’t working, like forecasts that won’t load.">
                <button className="about-help-btn" onClick={onHelpOpen}>
                  <LifeBuoy size={15} aria-hidden="true" />
                  Open Help
                </button>
              </WebRow>
            )}
          </WebGroup>
          <WebGroup title="Data sources">
            {ABOUT_APIS.map(([name, url]) => (
              <WebRow key={name} label={name}>
                <span className="ws-api-url">{url}</span>
              </WebRow>
            ))}
          </WebGroup>
          <div className="ws-footer">
            <StudioMark as="span" className="ws-studio" onExploreOpen={onExploreOpen} />
          </div>
        </>
      )
      break
    default:
      content = null
  }

  return (
    <div className="web-page web-settings-page">
      <div className="ws-layout">
        <nav className="card settings-card ws-nav" aria-label="Settings sections">
          {sections.map(({ id, label, Icon }) => (
            <button
              key={id}
              className={`ws-nav-item${id === current.id ? ' ws-nav-item--active' : ''}`}
              aria-current={id === current.id ? 'page' : undefined}
              onClick={() => setSection(id)}
            >
              <Icon size={17} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        {/* Keyed so switching sections replays the entrance, like a tab change. */}
        <div className="ws-content" key={current.id}>
          <div className="ws-content-head">
            <h3 className="ws-content-title">{current.label}</h3>
            <p className="ws-content-desc">{current.desc}</p>
          </div>
          <div className="ws-groups">{content}</div>
        </div>
      </div>
    </div>
  )
}

export function SettingsPage({ onBack, onDismiss, inline, page, modal, closing, subView, onColorCodingOpen, onRadarOpen, onAccuracyOpen, onWeatherEffectsOpen, onUnitsOpen, onThemeOpen, onNotificationsOpen, onDetailTilesOpen, onSubViewBack, colorCoding, onColorCodingToggle, ...bodyProps }) {
  const [peeking, setPeeking] = useState(false)
  useEffect(() => {
    if (!peeking) return
    const end = () => setPeeking(false)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    return () => {
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
    }
  }, [peeking])

  const [settled, setSettled] = useState(false)
  const [prevClosing, setPrevClosing] = useState(closing)
  if (closing !== prevClosing) {
    setPrevClosing(closing)
    if (closing) setSettled(false)
  }
  useEffect(() => {
    if (closing) return
    const t = setTimeout(() => setSettled(true), 640)
    return () => clearTimeout(t)
  }, [closing])

  const [prevSubView, setPrevSubView] = useState(subView)
  const [navDir, setNavDir] = useState(null)
  if (subView !== prevSubView) {
    setPrevSubView(subView)
    setNavDir(subView ? 'push' : 'pop')
  }

  const panelRef = useRef(null)

  useLayoutEffect(() => armPageTransition(panelRef.current), [])

  useEffect(() => {
    if (modal) panelRef.current?.focus()
  }, [modal])

  const scrollTimer = useRef(0)
  const onScroll = () => {
    const el = panelRef.current
    if (!el) return
    el.classList.add('scrolling')
    clearTimeout(scrollTimer.current)
    scrollTimer.current = setTimeout(() => el.classList.remove('scrolling'), 140)
  }
  useEffect(() => () => clearTimeout(scrollTimer.current), [])

  useLayoutEffect(() => {
    const el = panelRef.current
    if (!navDir || !el) return
    el.classList.add('scrolling')
    clearTimeout(scrollTimer.current)
    scrollTimer.current = setTimeout(() => el.classList.remove('scrolling'), 520)
  }, [subView]) // eslint-disable-line react-hooks/exhaustive-deps

  let body
  if (subView === 'detailtiles') {
    body = (
      <DetailTilesView
        order={bodyProps.detailTileOrder}
        hidden={bodyProps.detailTilesHidden}
        onChange={bodyProps.onDetailTileOrderChange}
        onHiddenChange={bodyProps.onDetailTilesHiddenChange}
      />
    )
  } else if (subView === 'colorcoding') {
    body = <ColorCodingView colorCoding={colorCoding} onToggle={onColorCodingToggle} onSetAll={bodyProps.onColorCodingAll} />
  } else if (subView === 'theme') {
    body = <ThemeView {...themeViewProps(bodyProps)} onPeekChange={setPeeking} />
  } else if (subView === 'units') {
    body = <UnitsView {...unitsViewProps(bodyProps)} />
  } else if (subView === 'radar') {
    body = <RadarSettingsView {...radarViewProps(bodyProps)} radarEnhanced={bodyProps.radarEnhanced} onAccuracyOpen={onAccuracyOpen} />
  } else if (subView === 'accuracy') {
    body = <AccuracySettingsView {...accuracyViewProps(bodyProps)} />
  } else if (subView === 'effects') {
    body = (
      <WeatherEffectsView
        weatherAnimations={bodyProps.weatherAnimations}
        onWeatherAnimationsChange={bodyProps.onWeatherAnimationsChange}
        gyroscope={bodyProps.gyroscope}
        onGyroscopeChange={bodyProps.onGyroscopeChange}
      />
    )
  } else if (subView === 'notifications') {
    body = (
      <NotificationsView
        notifyEnabled={bodyProps.notifyEnabled}
        notifyTypes={bodyProps.notifyTypes}
        permission={bodyProps.notifyPermission}
        summaryAt={bodyProps.notifySummaryAt}
        openTo={bodyProps.openTo}
        onEnabledChange={bodyProps.onNotifyEnabledChange}
        onTypeToggle={bodyProps.onNotifyTypeToggle}
        onSummaryAtChange={bodyProps.onNotifySummaryAtChange}
      />
    )
  } else {
    body = <SettingsBody {...bodyProps} colorCoding={colorCoding} onColorCodingOpen={onColorCodingOpen} onRadarOpen={onRadarOpen} onWeatherEffectsOpen={onWeatherEffectsOpen} onUnitsOpen={onUnitsOpen} onThemeOpen={onThemeOpen} onNotificationsOpen={onNotificationsOpen} onDetailTilesOpen={onDetailTilesOpen} />
  }

  // The web app's Settings tab: its own desktop layout (see WebSettings).
  if (page) {
    return <WebSettings {...bodyProps} colorCoding={colorCoding} onColorCodingToggle={onColorCodingToggle} />
  }

  if (inline) {
    return (
      <div className="card settings-inline">
        <div className="settings-inline-header">
          {subView ? (
            <button className="back-btn settings-inline-back" onClick={onSubViewBack} aria-label="Back to settings">
              <ArrowLeft size={16} />
              <span>Back</span>
            </button>
          ) : (
            <span className="settings-inline-title">Settings</span>
          )}
          <button className="header-icon-btn" onClick={onBack} aria-label="Close settings">
            <X size={16} />
          </button>
        </div>
        <div className="settings-inline-body">
          {body}
        </div>
      </div>
    )
  }

  return (
    <div
      ref={panelRef}
      tabIndex={modal ? -1 : undefined}
      className={`settings-page${modal ? ' settings-page--modal' : ''}${closing ? ' closing' : ''}${peeking ? ' peeking' : ''}${settled ? ' settled' : ''}`}
      onScroll={onScroll}
      onAnimationEnd={(e) => {
        if (closing) return
        if ((e.animationName === 'pageRise' && !e.target.nextElementSibling) || (e.target === e.currentTarget && e.animationName !== 'pageBgIn')) setSettled(true)
      }}
      role={modal ? 'dialog' : undefined}
      aria-modal={modal ? 'true' : undefined}
      aria-label={modal ? 'Settings' : undefined}
    >
      <header className="settings-page-header">
        {(!modal || subView) && (
          <button className="back-btn" onClick={subView ? onSubViewBack : onBack} aria-label="Back">
            <ArrowLeft size={18} />
            <span>Back</span>
          </button>
        )}
        <span className="settings-page-title">{SUB_VIEW_TITLES[subView] ?? 'Settings'}</span>
        {modal && (
          <button className="header-icon-btn settings-modal-close" onClick={onDismiss ?? onBack} aria-label="Close settings">
            <X size={18} />
          </button>
        )}
      </header>
      <div className="settings-body" key={subView ?? 'main'} data-nav={navDir ?? undefined}>
        {body}
      </div>
    </div>
  )
}

export function SettingsPill({ expanded, onToggle, subView, onColorCodingOpen, onRadarOpen, onAccuracyOpen, onWeatherEffectsOpen, onUnitsOpen, onThemeOpen, onNotificationsOpen, onSubViewBack, colorCoding, onColorCodingToggle, ...bodyProps }) {
  let body
  if (subView === 'colorcoding') {
    body = <ColorCodingView colorCoding={colorCoding} onToggle={onColorCodingToggle} onSetAll={bodyProps.onColorCodingAll} onBack={onSubViewBack} />
  } else if (subView === 'theme') {
    body = <ThemeView {...themeViewProps(bodyProps)} onBack={onSubViewBack} />
  } else if (subView === 'units') {
    body = <UnitsView {...unitsViewProps(bodyProps)} onBack={onSubViewBack} />
  } else if (subView === 'radar') {
    body = <RadarSettingsView {...radarViewProps(bodyProps)} radarEnhanced={bodyProps.radarEnhanced} onAccuracyOpen={onAccuracyOpen} onBack={onSubViewBack} />
  } else if (subView === 'accuracy') {
    body = <AccuracySettingsView {...accuracyViewProps(bodyProps)} onBack={onSubViewBack} />
  } else if (subView === 'effects') {
    body = (
      <WeatherEffectsView
        weatherAnimations={bodyProps.weatherAnimations}
        onWeatherAnimationsChange={bodyProps.onWeatherAnimationsChange}
        gyroscope={bodyProps.gyroscope}
        onGyroscopeChange={bodyProps.onGyroscopeChange}
        onBack={onSubViewBack}
      />
    )
  } else if (subView === 'notifications') {
    body = (
      <NotificationsView
        notifyEnabled={bodyProps.notifyEnabled}
        notifyTypes={bodyProps.notifyTypes}
        permission={bodyProps.notifyPermission}
        summaryAt={bodyProps.notifySummaryAt}
        openTo={bodyProps.openTo}
        onEnabledChange={bodyProps.onNotifyEnabledChange}
        onTypeToggle={bodyProps.onNotifyTypeToggle}
        onSummaryAtChange={bodyProps.onNotifySummaryAtChange}
        onBack={onSubViewBack}
      />
    )
  } else {
    body = <SettingsBody {...bodyProps} colorCoding={colorCoding} onColorCodingOpen={onColorCodingOpen} onRadarOpen={onRadarOpen} onWeatherEffectsOpen={onWeatherEffectsOpen} onUnitsOpen={onUnitsOpen} onThemeOpen={onThemeOpen} onNotificationsOpen={onNotificationsOpen} />
  }

  return (
    <div className="card settings-pill">
      <button className="settings-pill-bar" onClick={onToggle} aria-expanded={expanded}>
        <span className="settings-pill-label">Settings</span>
        <ChevronDown size={16} className={`settings-pill-chevron${expanded ? ' open' : ''}`} />
      </button>
      {expanded && (
        <div className="settings-inline-body">
          {body}
        </div>
      )}
    </div>
  )
}
