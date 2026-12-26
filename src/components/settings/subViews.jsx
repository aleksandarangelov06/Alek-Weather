import { Fragment, useState } from 'react'
import { AlertTriangle, ArrowLeft, Check, ChevronDown, ChevronRight, Pause, Play, Plus } from 'lucide-react'
import { IS_PHONE } from '../../utils/device'
import { UNIT_GROUPS, UNIT_GROUP_KEYS } from '../../utils/units'
import { MAX_CARD_TRANSPARENCY } from '../../utils/appearance'
import { systemSeed, SYSTEM_SEED } from '../../utils/materialTheme'
import { APP_ICONS, canChooseAppIcon, currentAppIcon, setAppIcon } from '../../utils/appIcons'
import { WeatherIcon } from '../WeatherIcon'
import { useIconStop } from '../../hooks/useIconStop'
import { ReorderList } from '../ReorderListLazy'
import { tileMeta } from '../detailTileMeta'
import { DEFAULT_TILE_ORDER, isDefaultTileOrder, moveTile } from '../../utils/detailTiles'
import { colorsTemperatures } from '../../utils/colorCoding'
import { haptic } from '../../utils/haptics'
import {
  SUMMARY_TIMES, summaryTimeLabel, RAIN_LEVELS, minutesToTime, timeToMinutes, openNotificationSettings, openSoundSettings, testNotificationSound,
} from '../../utils/notifications'
import { InfoRow, SettingRow, SegmentedControl, Toggle, UnitSystemControl } from './controls'
import {
  isMobileDevice, RADAR_SENSITIVITY_OPTIONS, ACCURACY_DESC, RADAR_SENSITIVITY_DESC, RADAR_SENSITIVITY_OUTSIDE_US, RADAR_SOURCES,
  COLOR_TEMP_DESC, COLOR_TEMP_ROWS, COLOR_CONDITIONS_DESC, DETAIL_COLOR_OPTIONS, COLOR_KEY,
  ICON_SET_OPTIONS,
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

// What each switch turns on. It shows as on while any of its types are.
const NOTIFY_RAIN = ['rain', 'soon']
const NOTIFY_ALERTS = ['alerts']
const NOTIFY_EXTREMES = ['freeze', 'heat', 'wind', 'air']
const NOTIFY_SUMMARY = ['tomorrow']

// One row for each kind that makes a sound (WeatherNotifier.channelFor).
const NOTIFY_SOUNDS = [
  { kind: 'severe',     label: 'Severe Weather Alerts' },
  { kind: 'alerts',     label: 'Weather Alerts' },
  { kind: 'rain',       label: 'Rain, Snow & Storms' },
  { kind: 'soon',       label: 'Rain Starting Soon' },
  { kind: 'conditions', label: 'Freeze, Heat, Wind & Air' },
]

// A name and a line under it.
export function NotifyLabel({ desc, children }) {
  return (
    <span className="notify-type-label">
      <span>
        {children}
        {desc && <span className="notify-type-desc">{desc}</span>}
      </span>
    </span>
  )
}

const SUMMARY_TIME_OPTIONS = SUMMARY_TIMES.map(value => ({ value, label: summaryTimeLabel(value) }))

export function NotificationsView({ notifyEnabled, notifyTypes, permission, summaryAt, openTo, rainLevel, notifyAt, placeName, quiet, onQuietChange, onEnabledChange, onTypeToggle, onSummaryAtChange, onRainLevelChange, onNotifyAtChange, onBack }) {
  const unsupported = permission === 'unsupported'
  const denied = permission === 'denied'
  const active = notifyEnabled && permission === 'granted'
  const [soundsOpen, setSoundsOpen] = useState(false)
  const [tested, setTested] = useState(null) // { kind, result } of the last sound tried

  const isOn = (types) => types.some((type) => notifyTypes.includes(type))
  const typeRow = (types, label, desc) => (
    <SettingRow label={desc ? <NotifyLabel desc={desc}>{label}</NotifyLabel> : label}>
      <Toggle id={`toggle-notify-${types[0]}`} checked={isOn(types)} onChange={(on) => onTypeToggle(types, on)} />
    </SettingRow>
  )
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
      {active && (
        <>
          <div className="card settings-card notify-system">
            {typeRow(NOTIFY_RAIN, 'Rain & Snow')}
            {isOn(NOTIFY_RAIN) && (
              <SettingRow label="Amount">
                <SegmentedControl value={rainLevel} onChange={onRainLevelChange} options={RAIN_LEVELS} />
              </SettingRow>
            )}
            {typeRow(NOTIFY_ALERTS, 'Weather Alerts', 'US, Canada, Germany and Norway')}
            {typeRow(NOTIFY_EXTREMES, 'Extreme Conditions', 'First freeze, heat, wind and poor air')}
            {typeRow(NOTIFY_SUMMARY, 'Weather Tomorrow')}
            {isOn(NOTIFY_SUMMARY) && (
              <SettingRow label="Time">
                <SegmentedControl value={summaryAt} onChange={onSummaryAtChange} options={SUMMARY_TIME_OPTIONS} />
              </SettingRow>
            )}
          </div>
          <div className="card settings-card notify-system">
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
            {quiet.on && (
              <SettingRow label="Hours">
                <div className="notify-times">
                  {quietTime('start', 'Quiet hours start')}
                  <span>to</span>
                  {quietTime('end', 'Quiet hours end')}
                </div>
              </SettingRow>
            )}
            <button type="button" className="settings-row about-row" aria-expanded={soundsOpen} onClick={() => setSoundsOpen(!soundsOpen)}>
              <div className="settings-row-label">Sounds</div>
              <ChevronDown size={16} className="about-chevron" aria-hidden="true" />
            </button>
            {soundsOpen && NOTIFY_SOUNDS.map(({ kind, label }) => (
              <Fragment key={kind}>
                <div className="settings-row">
                  <button className="notify-sound-name" onClick={() => openSoundSettings(kind)}>
                    <span className="settings-row-label">{label}</span>
                    <ChevronRight size={16} className="about-chevron" aria-hidden="true" />
                  </button>
                  <button
                    className="install-btn"
                    onClick={() => setTested({ kind, result: testNotificationSound(kind) })}
                    aria-label={`Test the sound for ${label}`}
                  >
                    Test
                  </button>
                </div>
                {tested?.kind === kind && <p className="settings-row-info" role="status">{tested.result}</p>}
              </Fragment>
            ))}
          </div>
          <p className="color-coding-desc">Alerts can arrive late, so keep your phone's emergency alerts on.</p>
        </>
      )}
      {!unsupported && (
        <div className="card settings-card notify-system">
          <button className="settings-row about-row" onClick={openNotificationSettings}>
            <div className="settings-row-label">System Notification Settings</div>
            <ChevronRight size={16} className="about-chevron" />
          </button>
        </div>
      )}
    </>
  )
}

// Settings > Detail tiles: which tiles the Details card shows, and in what order. Laid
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
            {COLOR_TEMP_ROWS.filter(({ needsTemps }) => temps || !needsTemps).map(({ key, label }) => (
              <SettingRow key={key} label={label}>
                <Toggle id={`toggle-cc-${key}`} checked={settings[key]} onChange={(on) => onChange(key, on)} />
              </SettingRow>
            ))}
          </div>
          <div className="settings-group-label">Weather</div>
          <div className="card settings-card">
            <SettingRow label="Hourly Blocks">
              <Toggle id="toggle-cc-sky" checked={settings.sky} onChange={(on) => onChange('sky', on)} />
            </SettingRow>
          </div>
          <div className="settings-group-label">Conditions</div>
          <p className="color-coding-desc">{COLOR_CONDITIONS_DESC} The pages they open are always in color.</p>
          <div className="card settings-card">
            <SettingRow label="Hazards">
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

function EffectsSection({ weatherAnimations, onWeatherAnimationsChange, gyroscope, onGyroscopeChange }) {
  return (
    <div className="card settings-card">
      <InfoRow label="Weather Effects" info="An animated sky that matches the weather.">
        <Toggle id="toggle-weather-anim" checked={weatherAnimations} onChange={onWeatherAnimationsChange} />
      </InfoRow>
      {weatherAnimations && isMobileDevice() && (
        <InfoRow label="Gyroscope Tilt" info="Rain and snow lean as you tilt your phone.">
          <Toggle id="toggle-gyroscope" checked={gyroscope} onChange={onGyroscopeChange} />
        </InfoRow>
      )}
    </div>
  )
}

const ICON_PREVIEW_IDS = [
  ['sun', 'Clear'], ['sunCloud', 'Partly cloudy'], ['rain', 'Rain'],
  ['snow', 'Snow'], ['storm', 'Thunderstorm'], ['moon', 'Clear night'],
]

export function IconSetPreview({ playing }) {
  const { ref, cell } = useIconStop(playing)
  return (
    <div className="icon-set-preview" aria-hidden="true" ref={ref}>
      {ICON_PREVIEW_IDS.map(([id, label]) => (
        <span key={id} {...cell} title={label}>
          <WeatherIcon id={id} />
        </span>
      ))}
    </div>
  )
}

const ALL_ICONS = [
  ['sun', 'Clear'], ['sunSmall', 'Mostly Clear'], ['moon', 'Clear Night'],
  ['sunCloud', 'Partly Cloudy'], ['cloud', 'Overcast'], ['fog', 'Fog'],
  ['sunRain', 'Showers'], ['rainLight', 'Light Rain'], ['rain', 'Rain'],
  ['rainHeavy', 'Heavy Rain'], ['storm', 'Thunderstorm'], ['stormStrong', 'Heavy Thunderstorm'],
  ['snowLight', 'Light Snow'], ['snow', 'Snow'], ['snowHeavy', 'Heavy Snow'],
]

// Every weather icon in the chosen style, large and by name. The button only plays or pauses
// them here: Animated Icons is the setting.
export function IconStyleView({ iconSet, onIconSetChange, iconMotion }) {
  const [canMove] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [playing, setPlaying] = useState(iconMotion && canMove)
  const { ref, cell } = useIconStop(playing)
  return (
    <div className="card settings-card">
      <SettingRow label="Icon Style">
        {canMove && (
          <button type="button" className="icon-play-btn" onClick={() => { haptic('tap'); setPlaying(!playing) }} aria-label={playing ? 'Pause icons' : 'Play icons'}>
            {playing ? <Pause size={16} fill="currentColor" strokeWidth={0} aria-hidden="true" /> : <Play size={16} fill="currentColor" strokeWidth={0} aria-hidden="true" />}
          </button>
        )}
        <SegmentedControl value={iconSet} onChange={onIconSetChange} options={ICON_SET_OPTIONS} />
      </SettingRow>
      <div className="icon-gallery" ref={ref}>
        {ALL_ICONS.map(([id, label]) => (
          <div key={id} className="icon-gallery-item">
            <span {...cell}><WeatherIcon id={id} /></span>
            <span>{label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function IconsSection({ iconSet, onIconSetChange, iconMotion, onIconMotionChange, onIconStyleOpen }) {
  return (
    <>
      <div className="card settings-card">
        <div className={`settings-row${onIconStyleOpen ? ' settings-row--link' : ''}`} onClick={onIconStyleOpen}>
          <div className="settings-row-label">Icon Style</div>
          <div className="settings-row-controls">
            <div className="theme-seg-wrap" onClick={(e) => e.stopPropagation()}>
              <SegmentedControl value={iconSet} onChange={onIconSetChange} options={ICON_SET_OPTIONS} />
            </div>
            {onIconStyleOpen && (
              <button className="theme-chevron-btn" onClick={(e) => { e.stopPropagation(); onIconStyleOpen() }} aria-label="See all icons">
                <ChevronRight size={16} className="about-chevron" />
              </button>
            )}
          </div>
        </div>
        <IconSetPreview playing={iconMotion} />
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
      <p className="color-coding-desc">For an icon that shows the live weather, add the Weather icon widget.</p>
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

// Only of use over the animated sky, so it's only offered with Weather Effects on.
function CardTransparencyRow({ transparency, onTransparencyChange, onPeekChange }) {
  return (
    <div className="settings-row md-slider-row">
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

function GlassSection({ transparency, onTransparencyChange, onPeekChange }) {
  return (
    <div className="card settings-card md-peek-host">
      <CardTransparencyRow transparency={transparency} onTransparencyChange={onTransparencyChange} onPeekChange={onPeekChange} />
    </div>
  )
}

function MaterialYouSection({ color, onColorChange, transparency, onTransparencyChange, onPeekChange, weatherAnimations }) {
  const wallpaper = systemSeed()
  const following = color === SYSTEM_SEED
  const custom = !following && !MATERIAL_SEEDS.some(seed => seed.value === color)
  return (
    <>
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
        {weatherAnimations && (
          <CardTransparencyRow transparency={transparency} onTransparencyChange={onTransparencyChange} onPeekChange={onPeekChange} />
        )}
      </div>
    </>
  )
}

export function ThemeView({ darkMode, onDarkModeChange, platformTheme, onPlatformThemeChange, materialColor, onMaterialColorChange, cardTransparency, onCardTransparencyChange, onPeekChange, weatherAnimations, onWeatherAnimationsChange, gyroscope, onGyroscopeChange, iconSet, onIconSetChange, iconMotion, onIconMotionChange, onIconStyleOpen, onBack }) {
  return (
    <>
      {onBack && (
        <button className="back-btn color-coding-back" onClick={onBack} aria-label="Back to settings">
          <ArrowLeft size={18} />
          <span>Back</span>
        </button>
      )}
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
      <EffectsSection
        weatherAnimations={weatherAnimations}
        onWeatherAnimationsChange={onWeatherAnimationsChange}
        gyroscope={gyroscope}
        onGyroscopeChange={onGyroscopeChange}
      />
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
      {platformTheme === 'ios' && weatherAnimations && (
        <GlassSection
          transparency={cardTransparency}
          onTransparencyChange={onCardTransparencyChange}
          onPeekChange={onPeekChange}
        />
      )}
      {onIconSetChange && (
        <IconsSection
          iconSet={iconSet}
          onIconSetChange={onIconSetChange}
          iconMotion={iconMotion}
          onIconMotionChange={onIconMotionChange}
          onIconStyleOpen={onIconStyleOpen}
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
        <SettingRow label="All Units">
          <UnitSystemControl unit={unit} units={units} onUnitChange={onUnitChange} onUnitGroupChange={onUnitGroupChange} />
        </SettingRow>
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

/** Every radar source with what it does, one of them chosen. */
export function RadarSourceList({ value, onChange }) {
  return (
    <div role="radiogroup" aria-label="Radar source">
      {RADAR_SOURCES.map(({ id, name, desc }) => (
        <button key={id} type="button" role="radio" aria-checked={id === value} className="source-row source-row--plain" onClick={() => onChange(id)}>
          <span className="source-check" aria-hidden="true">{id === value && <Check size={14} strokeWidth={3} />}</span>
          <span className="source-name">
            {name}
            <span className="notify-type-desc">{desc}</span>
          </span>
        </button>
      ))}
    </div>
  )
}

export function RadarSettingsView({ radarSource, onRadarSourceChange, radarOutsideUs, onRadarHelpOpen, radarEnhanced, onRadarEnhancedChange, radarSensitivity, onRadarSensitivityChange, radarReading, radarPlace, onBack }) {
  return (
    <>
      {onBack && (
        <button className="back-btn color-coding-back" onClick={onBack} aria-label="Back to settings">
          <ArrowLeft size={18} />
          <span>Back</span>
        </button>
      )}
      <div className="card settings-card">
        <InfoRow label="Enhanced Accuracy" info={`${ACCURACY_DESC}.`}>
          <Toggle id="toggle-radar-enhanced" checked={radarEnhanced} onChange={onRadarEnhancedChange} />
        </InfoRow>
        {radarEnhanced && (
          <>
            <InfoRow
              label="Sensitivity"
              info={RADAR_SENSITIVITY_OPTIONS.map(({ value, label }) => (
                <span key={value} className="settings-info-line"><b>{label}:</b> {RADAR_SENSITIVITY_DESC[value]}</span>
              ))}
            >
              <SegmentedControl value={radarSensitivity} onChange={onRadarSensitivityChange} options={RADAR_SENSITIVITY_OPTIONS} />
            </InfoRow>
            {radarOutsideUs && <p className="settings-row-info">{RADAR_SENSITIVITY_OUTSIDE_US}</p>}
          </>
        )}
        <RadarReadout reading={radarReading} place={radarPlace} />
      </div>
      <div className="settings-group-label">Source</div>
      {/* Outside the US it's always RainViewer, so there's nothing to choose. */}
      {radarOutsideUs ? <RadarCoverageNote onHelpOpen={onRadarHelpOpen} /> : (
        <div className="card settings-card">
          <RadarSourceList value={radarSource} onChange={onRadarSourceChange} />
        </div>
      )}
    </>
  )
}
