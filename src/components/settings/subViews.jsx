import { useState, useEffect, useRef } from 'react'
import {
  ArrowLeft, ChevronRight, AlertTriangle, Plus,
  Umbrella, CalendarDays, Moon, Volume2, ThermometerSnowflake, ThermometerSun, Wind, Haze,
} from 'lucide-react'
import { IS_PHONE } from '../../utils/device'
import { UNIT_GROUPS, UNIT_GROUP_KEYS } from '../../utils/units'
import { MAX_CARD_TRANSPARENCY } from '../../utils/appearance'
import { systemSeed, SYSTEM_SEED } from '../../utils/materialTheme'
import { APP_ICONS, canChooseAppIcon, currentAppIcon, setAppIcon } from '../../utils/appIcons'
import { WeatherIcon } from '../WeatherIcon'
import { ReorderList } from '../ReorderListLazy'
import { tileMeta } from '../detailTileMeta'
import { DEFAULT_TILE_ORDER, isDefaultTileOrder, moveTile } from '../../utils/detailTiles'
import { colorsTemperatures } from '../../utils/colorCoding'
import { haptic } from '../../utils/haptics'
import {
  SUMMARY_TIMES, summaryTimeLabel, RAIN_LEVELS, minutesToTime, timeToMinutes, openNotificationSettings, openSoundSettings, sendTestNotification,
} from '../../utils/notifications'
import { SettingRow, SegmentedControl, Toggle } from './controls'
import {
  isMobileDevice, RADAR_SENSITIVITY_OPTIONS, ACCURACY_DESC, sensitivityNote,
  COLOR_TEMP_DESC, COLOR_TEMP_ROWS, COLOR_CONDITIONS_DESC, DETAIL_COLOR_OPTIONS, COLOR_KEY,
  ICON_SET_OPTIONS, RADAR_SOURCE_DESC,
} from './settingsData'

// The pages under Settings (Notifications, Theme, Units, Radar and the rest).

// Enhanced accuracy at work for the place being viewed: forecast, radar, result.
export function RadarReadout({ reading, place }) {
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

// A drop and a clock, drawn like the Lucide icons around it (ic_note_soon.xml).
function RainSoonIcon({ size = 24, ...rest }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...rest}>
      <path d="M9 2.5C8.3 5.2 3.5 7.6 3.5 12a5.5 5.5 0 0 0 5 5.5M9 2.5c.6 2.3 2.6 3.9 4 5.7M17.5 14v2.5l1.7 1" />
      <circle cx="17.5" cy="16.5" r="5" />
    </svg>
  )
}

// The icons match the ones on the notifications themselves (ic_note_*.xml), and `short`
// names the type in its category's one-line summary.
const NOTIFY_RAIN = [
  { type: 'rain', label: 'Rain, Snow & Storms', short: 'On the way',    Icon: Umbrella },
  { type: 'soon', label: 'Rain Starting Soon',  short: 'Starting soon', Icon: RainSoonIcon },
]
const NOTIFY_ALERTS = [
  { type: 'alerts', label: 'Weather Alerts',   short: 'Alerts', Icon: AlertTriangle, desc: 'US, Canada, Germany and Norway' },
  { type: 'freeze', label: 'First Freeze',     short: 'Freeze', Icon: ThermometerSnowflake, desc: 'First in two months' },
  { type: 'heat',   label: 'Extreme Heat',     short: 'Heat',   Icon: ThermometerSun, desc: 'Feels like 100°F (38°C) or more' },
  { type: 'wind',   label: 'High Wind',        short: 'Wind',   Icon: Wind, desc: 'Gusts of 45 mph (72 km/h) or more' },
  { type: 'air',    label: 'Poor Air Quality', short: 'Air',    Icon: Haze, desc: 'Air quality index over 100' },
]
const NOTIFY_DAILY = [{ type: 'tomorrow', label: 'Weather Tomorrow', Icon: CalendarDays }]

// One row for each kind Android keeps a sound for (WeatherNotifier.channelFor).
const NOTIFY_SOUNDS = [
  { kind: 'severe',     label: 'Severe Weather Alerts' },
  { kind: 'alerts',     label: 'Weather Alerts' },
  { kind: 'rain',       label: 'Rain, Snow & Storms' },
  { kind: 'soon',       label: 'Rain Starting Soon' },
  { kind: 'conditions', label: 'Freeze, Heat, Wind & Air' },
  { kind: 'tomorrow',   label: 'Weather Tomorrow' },
]

// "Alerts, heat, wind", or "Off".
function onSummary(types, chosen) {
  const text = types.filter(({ type }) => chosen.includes(type)).map(({ short }) => short.toLowerCase()).join(', ')
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : 'Off'
}

// An icon, a name and a line under it.
export function NotifyLabel({ Icon, desc, children }) {
  return (
    <span className="notify-type-label">
      {Icon && <Icon size={18} aria-hidden="true" />}
      <span>
        {children}
        {desc && <span className="notify-type-desc">{desc}</span>}
      </span>
    </span>
  )
}

// A category: one row that says what's on, and opens to its settings.
function NotifyCategory({ label, summary, Icon, children }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="settings-row about-row" onClick={() => setOpen(v => !v)} aria-expanded={open}>
        <div className="settings-row-label"><NotifyLabel Icon={Icon} desc={summary}>{label}</NotifyLabel></div>
        <ChevronRight size={16} className={`about-chevron ${open ? 'open' : ''}`} />
      </button>
      {open && <div className="notify-category">{children}</div>}
    </>
  )
}

const SUMMARY_TIME_OPTIONS = SUMMARY_TIMES.map(value => ({ value, label: summaryTimeLabel(value) }))

export function NotificationsView({ notifyEnabled, notifyTypes, permission, summaryAt, openTo, rainLevel, notifyAt, placeName, quiet, onQuietChange, onEnabledChange, onTypeToggle, onSummaryAtChange, onRainLevelChange, onNotifyAtChange, onBack }) {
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

  const rainOn = notifyTypes.includes('rain') || notifyTypes.includes('soon')
  const typeRow = ({ type, label, Icon, desc }) => (
    <SettingRow key={type} label={<NotifyLabel Icon={Icon} desc={desc}>{label}</NotifyLabel>}>
      <Toggle id={`toggle-notify-${type}`} checked={notifyTypes.includes(type)} onChange={() => onTypeToggle(type)} />
    </SettingRow>
  )
  const quietText = quiet.on ? `quiet ${summaryTimeLabel(quiet.start)} to ${summaryTimeLabel(quiet.end)}` : null
  const quietTime = (key, label) => (
    <input
      type="time"
      className="notify-time"
      aria-label={label}
      value={minutesToTime(quiet[key])}
      onChange={(e) => {
        const minutes = timeToMinutes(e.target.value)
        if (minutes != null) onQuietChange({ ...quiet, [key]: minutes })
      }}
    />
  )

  return (
    <>
      {onBack && (
        <button className="back-btn color-coding-back" onClick={onBack} aria-label="Back to settings">
          <ArrowLeft size={18} />
          <span>Back</span>
        </button>
      )}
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
      <div className={`card settings-card${active ? '' : ' settings-card--disabled'}`}>
        <NotifyCategory label="Rain & Snow" Icon={Umbrella} summary={onSummary(NOTIFY_RAIN, notifyTypes)}>
          {NOTIFY_RAIN.map(typeRow)}
          <div className={`settings-row settings-row--nested${rainOn ? '' : ' settings-row--nested-off'}`}>
            <div className="settings-row-label">Amount</div>
            <SegmentedControl value={rainLevel} onChange={onRainLevelChange} options={RAIN_LEVELS} />
          </div>
        </NotifyCategory>
        <NotifyCategory label="Alerts & Extremes" Icon={AlertTriangle} summary={onSummary(NOTIFY_ALERTS, notifyTypes)}>
          {NOTIFY_ALERTS.map(typeRow)}
        </NotifyCategory>
        <NotifyCategory
          label="Daily Summary"
          Icon={CalendarDays}
          summary={notifyTypes.includes('tomorrow') ? `Tomorrow's weather at ${summaryTimeLabel(summaryAt)}` : 'Off'}
        >
          {NOTIFY_DAILY.map(typeRow)}
          <div className={`settings-row settings-row--nested${notifyTypes.includes('tomorrow') ? '' : ' settings-row--nested-off'}`}>
            <div className="settings-row-label">Time</div>
            <SegmentedControl value={summaryAt} onChange={onSummaryAtChange} options={SUMMARY_TIME_OPTIONS} />
          </div>
        </NotifyCategory>
        <NotifyCategory label="Sounds" Icon={Volume2} summary="Change them in system settings">
          {NOTIFY_SOUNDS.map(({ kind, label }) => (
            <button key={kind} className="settings-row about-row" onClick={() => openSoundSettings(kind)}>
              <div className="settings-row-label">{label}</div>
              <ChevronRight size={16} className="about-chevron" />
            </button>
          ))}
        </NotifyCategory>
        <NotifyCategory
          label="Location & Quiet Hours"
          Icon={Moon}
          summary={[placeName ?? 'No place set yet', quietText].filter(Boolean).join(', ')}
        >
          <SettingRow label={<NotifyLabel desc={placeName ?? 'No place set yet'}>Location</NotifyLabel>}>
            <SegmentedControl
              value={notifyAt}
              onChange={onNotifyAtChange}
              options={[
                { value: 'home', label: openTo === 'nearest' ? 'Saved place' : 'Home' },
                { value: 'here', label: 'Current' },
              ]}
            />
          </SettingRow>
          <SettingRow label={<NotifyLabel desc="Only severe weather comes through">Quiet Hours</NotifyLabel>}>
            <Toggle id="toggle-notify-quiet" checked={quiet.on} onChange={(on) => onQuietChange({ ...quiet, on })} />
          </SettingRow>
          <div className={`settings-row settings-row--nested${quiet.on ? '' : ' settings-row--nested-off'}`}>
            <div className="settings-row-label">Hours</div>
            <div className="notify-times">
              {quietTime('start', 'Quiet hours start')}
              <span>to</span>
              {quietTime('end', 'Quiet hours end')}
            </div>
          </div>
        </NotifyCategory>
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
      <p className="color-coding-desc">Alerts can arrive late, so keep your phone's emergency alerts on.</p>
    </>
  )
}

// Settings > Tiles > Details: which tiles the Details card shows, and in what order. Laid
// out in two columns like the card itself.
export function DetailTilesView({ order, hidden, onChange, onHiddenChange }) {
  const shown = order.filter((id) => !hidden.includes(id))
  const off = order.filter((id) => hidden.includes(id))
  const untouched = isDefaultTileOrder(order) && !hidden.length
  return (
    <>
      <div className="card settings-card reorder-card">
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
      </div>
      {off.length > 0 && (
        <>
          <div className="settings-group-label">Hidden</div>
          <div className="card settings-card reorder-card">
            <div className="reorder-grid">
              {off.map((id) => {
                const { label, note } = tileMeta(id)
                return (
                  <button
                    key={id}
                    type="button"
                    className="reorder-tile reorder-tile--hidden"
                    onClick={() => onHiddenChange(hidden.filter((h) => h !== id))}
                    aria-label={`Show ${label}`}
                  >
                    <span className="reorder-tile-handle">
                      <span className="reorder-tile-label">
                        {label}
                        {note && <span className="reorder-tile-note">{note}</span>}
                      </span>
                    </span>
                    <span className="reorder-row-action reorder-row-action--add reorder-tile-badge" aria-hidden="true">
                      <Plus size={14} strokeWidth={3} />
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </>
      )}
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

// What the colors on conditions mean.
export function ColorKey() {
  return (
    <ul className="color-key" aria-label="What the colors mean">
      {COLOR_KEY.map(({ label, color }) => (
        <li key={label}><i style={{ background: color }} aria-hidden="true" />{label}</li>
      ))}
    </ul>
  )
}

export function ColorCodingView({ settings, onChange, onBack }) {
  const temps = colorsTemperatures(settings)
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
          <Toggle id="toggle-cc-all" checked={settings.on} onChange={(on) => onChange('on', on)} />
        </SettingRow>
      </div>
      {settings.on && (
        <>
          <div className="settings-group-label">Temperatures</div>
          <p className="color-coding-desc">{COLOR_TEMP_DESC}</p>
          <div className="card settings-card">
            {COLOR_TEMP_ROWS.map(({ key, label, needsTemps }) => {
              const disabled = needsTemps && !temps
              return (
                <SettingRow key={key} label={label} disabled={disabled}>
                  <Toggle id={`toggle-cc-${key}`} checked={settings[key]} disabled={disabled} onChange={(on) => onChange(key, on)} />
                </SettingRow>
              )
            })}
          </div>
          <div className="settings-group-label">Conditions</div>
          <p className="color-coding-desc">{COLOR_CONDITIONS_DESC}</p>
          <div className="card settings-card">
            <SettingRow label="Briefing">
              <Toggle id="toggle-cc-glance" checked={settings.glance} onChange={(on) => onChange('glance', on)} />
            </SettingRow>
            <SettingRow label="Details">
              <SegmentedControl options={DETAIL_COLOR_OPTIONS} value={settings.details} onChange={(mode) => onChange('details', mode)} />
            </SettingRow>
            {(settings.glance || settings.details !== 'off') && <ColorKey />}
          </div>
        </>
      )}
    </>
  )
}

export function WeatherEffectsView({ weatherAnimations, onWeatherAnimationsChange, gyroscope, onGyroscopeChange, onBack }) {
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

const ICON_PREVIEW_IDS = [
  ['sun', 'Clear'], ['sunCloud', 'Partly cloudy'], ['rain', 'Rain'],
  ['snow', 'Snow'], ['storm', 'Thunderstorm'], ['moon', 'Clear night'],
]

export function IconSetPreview() {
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

export function ThemeView({ darkMode, onDarkModeChange, platformTheme, onPlatformThemeChange, materialColor, onMaterialColorChange, cardTransparency, onCardTransparencyChange, onPeekChange, weatherAnimations, iconSet, onIconSetChange, iconMotion, onIconMotionChange, onBack }) {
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
              { value: 'default', label: 'Default' },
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

export function UnitsView({ unit, onUnitChange, units, onUnitGroupChange, onBack }) {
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

export function RadarCoverageNote({ onHelpOpen }) {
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

export function RadarSettingsView({ radarSource, onRadarSourceChange, radarOutsideUs, onRadarHelpOpen, radarEnhanced, onAccuracyOpen, onBack }) {
  return (
    <>
      {onBack && (
        <button className="back-btn color-coding-back" onClick={onBack} aria-label="Back to settings">
          <ArrowLeft size={18} />
          <span>Back</span>
        </button>
      )}
      <div className="card settings-card">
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

export function AccuracySettingsView({ radarEnhanced, onRadarEnhancedChange, radarSensitivity, onRadarSensitivityChange, radarReading, radarPlace, radarOutsideUs, onBack }) {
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
