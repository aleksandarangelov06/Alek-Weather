import { useState } from 'react'
import {
  Info, LifeBuoy, CircleHelp, Palette, Flame, CloudRain, Radar as RadarIcon, Bell, RefreshCw, Trash2,
} from 'lucide-react'
import { SHOW_APP_SETTINGS, SHOW_UPDATE_SETTINGS } from '../../utils/devShell'
import { APP_VERSION_LABEL, ANDROID_VERSION_LABEL } from '../../utils/version'
import { showApkSetting } from '../../utils/apk'
import { IS_PHONE, IS_DESKTOP } from '../../utils/device'
import { UNIT_GROUPS, UNIT_GROUP_KEYS } from '../../utils/units'
import { colorsTemperatures } from '../../utils/colorCoding'
import { HELP_TOPICS } from '../../utils/helpTips'
import { SegmentedControl, Toggle } from './controls'
import { StudioMark } from './StudioMark'
import { ApkSection, UpdateSection } from './sections'
import { RadarReadout, NotificationsView, IconSetPreview, RadarCoverageNote, ColorKey } from './subViews'
import {
  useClearStorage, ABOUT_DESC, ABOUT_APIS, RADAR_SENSITIVITY_OPTIONS, sensitivityNote,
  OPEN_TO_OPTIONS, openToDesc, ICON_SET_OPTIONS, RADAR_SOURCE_DESC,
  COLOR_TEMP_DESC, COLOR_TEMP_ROWS, COLOR_CONDITIONS_DESC, DETAIL_COLOR_OPTIONS,
} from './settingsData'

// Settings in the Web style: one page with sections down the side.

const WEB_SECTION_KEY = 'alek-weather-web-settings-section'

// Sections that have since moved into another, for whoever left Settings on one.
const MOVED_SECTIONS = { units: 'forecast', places: 'forecast', accuracy: 'radar', data: 'about' }

// `toggle`: the id of the row's switch, which clicking the words flips too. `stack`: the control
// goes under the words, for one too wide to sit beside them.
function WebRow({ label, desc, children, toggle, stack, danger, disabled }) {
  const Text = toggle ? 'label' : 'div'
  return (
    <div className={`ws-row${toggle ? ' ws-row--toggle' : ''}${stack ? ' ws-row--stack' : ''}${danger ? ' ws-row--danger' : ''}${disabled ? ' settings-row--disabled' : ''}`}>
      <Text className="ws-row-text" htmlFor={toggle}>
        <span className="ws-row-label">{label}</span>
        {desc && <span className="ws-row-desc">{desc}</span>}
      </Text>
      <div className="ws-row-control" role={toggle ? undefined : 'group'} aria-label={toggle ? undefined : label}>{children}</div>
    </div>
  )
}

// Two fixed columns, so a card never changes sides when a setting opens up more of them.
function WebColumns({ left, right }) {
  return (
    <div className="ws-cols">
      <div className="ws-col">{left}</div>
      {right && <div className="ws-col">{right}</div>}
    </div>
  )
}

function WebGroup({ title, desc, children }) {
  return (
    <section className="card settings-card ws-group">
      {title && <h4 className="ws-group-title">{title}</h4>}
      {desc && <p className="ws-row-desc ws-group-desc">{desc}</p>}
      {children}
    </section>
  )
}

function WebDataRows() {
  const { cleared, confirmDelete, setConfirmDelete, deleting, handleClear, handleDelete } = useClearStorage()
  return (
    <>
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
    </>
  )
}

function WebColorSettings({ settings, onChange }) {
  const temps = colorsTemperatures(settings)
  return (
    <WebColumns
      left={
        <>
          <WebGroup>
            <WebRow label="Color coding" toggle="ws-cc-all">
              <Toggle id="ws-cc-all" checked={settings.on} onChange={(on) => onChange('on', on)} />
            </WebRow>
          </WebGroup>
          {settings.on && (
            <WebGroup title="Temperatures" desc={COLOR_TEMP_DESC}>
              {COLOR_TEMP_ROWS.map(({ key, label, needsTemps }) => {
                const disabled = needsTemps && !temps
                return (
                  <WebRow key={key} label={label} disabled={disabled} toggle={`ws-cc-${key}`}>
                    <Toggle id={`ws-cc-${key}`} checked={settings[key]} disabled={disabled} onChange={(on) => onChange(key, on)} />
                  </WebRow>
                )
              })}
            </WebGroup>
          )}
        </>
      }
      right={settings.on && (
        <WebGroup title="Conditions" desc={COLOR_CONDITIONS_DESC}>
          <WebRow label="Briefing" toggle="ws-cc-glance">
            <Toggle id="ws-cc-glance" checked={settings.glance} onChange={(on) => onChange('glance', on)} />
          </WebRow>
          <WebRow label="Details">
            <SegmentedControl options={DETAIL_COLOR_OPTIONS} value={settings.details} onChange={(mode) => onChange('details', mode)} />
          </WebRow>
          {(settings.glance || settings.details !== 'off') && <ColorKey />}
        </WebGroup>
      )}
    />
  )
}

export function WebSettings({
  darkMode, onDarkModeChange, platformTheme, onPlatformThemeChange,
  unit, onUnitChange, units, onUnitGroupChange,
  nowcastMode, onNowcastModeChange, webHome, onWebHomeChange,
  radarSource, onRadarSourceChange, radarEnhanced, onRadarEnhancedChange,
  radarSensitivity, onRadarSensitivityChange, radarReading, radarPlace,
  radarOutsideUs, onRadarHelpOpen,
  weatherAnimations, onWeatherAnimationsChange, iconMotion, onIconMotionChange, iconSet, onIconSetChange,
  colorSettings, onColorSettingChange, onHelpOpen, onHelpTipOpen,
  notifyEnabled, notifyTypes, notifyPermission, onNotifyEnabledChange, onNotifyTypeToggle, notifySummaryAt, onNotifySummaryAtChange, notifyRainLevel, onNotifyRainLevelChange, notifyAt, onNotifyAtChange, notifyPlaceName, notifyQuiet, onNotifyQuietChange, openTo, openToPlaceName, onOpenToChange,
  onSecret,
}) {
  const sections = [
    { id: 'appearance', label: 'Appearance', Icon: Palette, desc: 'How the app looks, and what moves.' },
    { id: 'colors', label: 'Color Coding', Icon: Flame, desc: 'Which temperatures and conditions are shown in color.' },
    { id: 'forecast', label: 'Units & Forecast', Icon: CloudRain, desc: 'How the forecast reads, and where it opens.' },
    { id: 'radar', label: 'Radar', Icon: RadarIcon, desc: 'Where the radar gets its data, and how it helps the forecast.' },
    ...(SHOW_APP_SETTINGS ? [{ id: 'notifications', label: 'Notifications', Icon: Bell, desc: 'Rain on the way, weather alerts and tomorrow’s outlook.' }] : []),
    { id: 'about', label: 'App & About', Icon: Info, desc: 'Help, your data, and where the weather comes from.' },
  ]

  const [section, setSectionState] = useState(() => {
    try {
      const stored = localStorage.getItem(WEB_SECTION_KEY)
      const saved = MOVED_SECTIONS[stored] ?? stored
      if (sections.some(s => s.id === saved)) return saved
    } catch { /* storage unavailable: start at the top */ }
    return 'appearance'
  })
  const setSection = (id) => {
    setSectionState(id)
    try { localStorage.setItem(WEB_SECTION_KEY, id) } catch { /* not remembered, that's all */ }
  }
  const current = sections.find(s => s.id === section) ?? sections[0]

  let content
  switch (current.id) {
    case 'appearance':
      content = (
        <WebColumns
          left={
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
                  <WebRow label="App style" desc="Web is this desktop layout. Default, iOS and Android switch to the phone designs.">
                    <SegmentedControl
                      value={platformTheme}
                      onChange={onPlatformThemeChange}
                      options={[
                        { value: 'default', label: 'Default' },
                        { value: 'ios', label: 'iOS' },
                        { value: 'android', label: 'Android' },
                        ...(IS_PHONE ? [] : [{ value: 'web', label: 'Web' }]),
                      ]}
                    />
                  </WebRow>
                )}
                <WebRow label="Home layout" desc="Forecast puts the weather first, with the radar in its own tab. Map fills Home with the radar and sets the forecast beside it.">
                  <SegmentedControl
                    value={webHome}
                    onChange={onWebHomeChange}
                    options={[{ value: 'forecast', label: 'Forecast' }, { value: 'map', label: 'Map' }]}
                  />
                </WebRow>
              </WebGroup>
              <WebGroup title="Motion">
                <WebRow label="Weather effects" desc="An animated sky behind the forecast, with rain, snow and fog to match the conditions." toggle="ws-weather-anim">
                  <Toggle id="ws-weather-anim" checked={weatherAnimations} onChange={onWeatherAnimationsChange} />
                </WebRow>
              </WebGroup>
            </>
          }
          right={
            <WebGroup title="Icons">
              <WebRow label="Icon style">
                <SegmentedControl value={iconSet} onChange={onIconSetChange} options={ICON_SET_OPTIONS} />
              </WebRow>
              <IconSetPreview />
              <WebRow label="Animated icons" toggle="ws-icon-motion">
                <Toggle id="ws-icon-motion" checked={iconMotion} onChange={onIconMotionChange} />
              </WebRow>
            </WebGroup>
          }
        />
      )
      break
    case 'colors':
      content = <WebColorSettings settings={colorSettings} onChange={onColorSettingChange} />
      break
    case 'forecast':
      content = (
        <WebColumns
          left={
            <WebGroup title="Units">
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
          }
          right={
            <WebGroup title="Forecast">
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
              {openTo && (
                <WebRow label="Open to" desc={`${openToPlaceName ? `Currently ${openToPlaceName}` : 'No saved places yet'}. ${openToDesc(openTo)}`}>
                  <SegmentedControl value={openTo} onChange={onOpenToChange} options={OPEN_TO_OPTIONS} />
                </WebRow>
              )}
            </WebGroup>
          }
        />
      )
      break
    case 'radar':
      content = (
        <WebColumns
          left={
            <WebGroup title="Source">
              <WebRow stack label="Radar source" desc={`US only. ${RADAR_SOURCE_DESC[radarSource]}`}>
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
          }
          right={
            <WebGroup title="Accuracy">
              <WebRow label="Enhanced accuracy" desc="Let the radar correct the current conditions for your area." toggle="ws-radar-enhanced">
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
              {radarReading && <RadarReadout reading={radarReading} place={radarPlace} />}
            </WebGroup>
          }
        />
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
            rainLevel={notifyRainLevel}
            onRainLevelChange={onNotifyRainLevelChange}
            notifyAt={notifyAt}
            onNotifyAtChange={onNotifyAtChange}
            placeName={notifyPlaceName}
            quiet={notifyQuiet}
            onQuietChange={onNotifyQuietChange}
          />
        </div>
      )
      break
    case 'about':
      content = (
        <>
          <WebColumns
            left={
              <>
                {SHOW_UPDATE_SETTINGS && <div className="ws-legacy"><UpdateSection /></div>}
                {showApkSetting() && <div className="ws-legacy"><ApkSection /></div>}
                <WebGroup title="App">
                  <WebRow label="Version">
                    <span className="ws-version">{APP_VERSION_LABEL}</span>
                  </WebRow>
                  {SHOW_APP_SETTINGS && (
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
                  <WebDataRows />
                </WebGroup>
                {onHelpTipOpen && (
                  <WebGroup title="Quick guides">
                    {HELP_TOPICS.map(({ id, title, desc }) => (
                      <WebRow key={id} label={title} desc={desc}>
                        <button className="about-help-btn" onClick={() => onHelpTipOpen(id)}>
                          <CircleHelp size={15} aria-hidden="true" />
                          Show
                        </button>
                      </WebRow>
                    ))}
                  </WebGroup>
                )}
              </>
            }
            right={
              <WebGroup title="Data sources" desc={ABOUT_DESC}>
                <dl className="ws-sources">
                  {ABOUT_APIS.map(([name, url]) => (
                    <div key={name}>
                      <dt>{name}</dt>
                      <dd className="ws-api-url">{url}</dd>
                    </div>
                  ))}
                </dl>
              </WebGroup>
            }
          />
          <div className="ws-footer">
            <StudioMark className="ws-studio" onSecret={onSecret} />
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
          {content}
        </div>
      </div>
    </div>
  )
}
