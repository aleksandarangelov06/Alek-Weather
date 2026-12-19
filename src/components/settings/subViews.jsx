import { useState, useEffect, useRef } from 'react'
import { ArrowLeft, ChevronRight, AlertTriangle, Plus } from 'lucide-react'
import { IS_PHONE } from '../../utils/device'
import { UNIT_GROUPS, UNIT_GROUP_KEYS } from '../../utils/units'
import { MAX_CARD_TRANSPARENCY } from '../../utils/appearance'
import { systemSeed, SYSTEM_SEED } from '../../utils/materialTheme'
import { APP_ICONS, canChooseAppIcon, currentAppIcon, setAppIcon } from '../../utils/appIcons'
import { WeatherIcon } from '../WeatherIcon'
import { ReorderList } from '../ReorderListLazy'
import { tileMeta } from '../detailTileMeta'
import { DEFAULT_TILE_ORDER, isDefaultTileOrder, moveTile } from '../../utils/detailTiles'
import { haptic } from '../../utils/haptics'
import {
  SUMMARY_TIMES, summaryTimeLabel, openNotificationSettings, sendTestNotification,
} from '../../utils/notifications'
import { SettingRow, SegmentedControl, Toggle } from './controls'
import {
  isMobileDevice, RADAR_SENSITIVITY_OPTIONS, ACCURACY_DESC, sensitivityNote, COLOR_CODING_TILES,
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

const NOTIFY_TYPE_LABELS = {
  rain:     'Rain, Snow & Storms',
  soon:     'Rain Starting Soon',
  alerts:   'Weather Alerts',
  tomorrow: 'Weather Tomorrow',
}

const SUMMARY_TIME_OPTIONS = SUMMARY_TIMES.map(value => ({ value, label: summaryTimeLabel(value) }))

export function NotificationsView({ notifyEnabled, notifyTypes, permission, summaryAt, openTo, onEnabledChange, onTypeToggle, onSummaryAtChange, onBack }) {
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
      <p className="color-coding-desc">Get notified about rain on the way, rain about to start where you are, weather alerts for your area, and what tomorrow looks like.</p>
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

// Whether any colour coding is on: what the one switch for all of it shows.
const anyColorCoding = (colorCoding) => COLOR_CODING_TILES.some(({ key }) => colorCoding[key])

// Settings > Tiles > Details: which tiles the Details card shows, and in what order. Laid
// out two by two like the card itself.
export function DetailTilesView({ order, hidden, onChange, onHiddenChange }) {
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

export function ColorCodingView({ colorCoding, onToggle, onSetAll, onBack }) {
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

export function ThemeView({ darkMode, onDarkModeChange, platformTheme, onPlatformThemeChange, materialColor, onMaterialColorChange, cardTransparency, onCardTransparencyChange, onPeekChange, weatherAnimations, cardLayout, onCardLayoutChange, iconSet, onIconSetChange, iconMotion, onIconMotionChange, onBack }) {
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

export function RadarSettingsView({ radarMode, onRadarModeChange, radarSource, onRadarSourceChange, radarOutsideUs, onRadarHelpOpen, radarEnhanced, onAccuracyOpen, onBack }) {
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
