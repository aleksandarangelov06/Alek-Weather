import { useState } from 'react'
import {
  Info, LifeBuoy, CircleHelp, Palette, Flame, Thermometer, CloudRain, Radar as RadarIcon, Crosshair,
  Bell, Database, RefreshCw, Trash2, MapPin,
} from 'lucide-react'
import { APP_VERSION_LABEL, ANDROID_VERSION_LABEL, IS_ANDROID_APP, SELF_UPDATES } from '../../utils/version'
import { isAndroidWeb } from '../../utils/apk'
import { IS_PHONE, IS_DESKTOP } from '../../utils/device'
import { UNIT_GROUPS, UNIT_GROUP_KEYS } from '../../utils/units'
import { HELP_TOPICS } from '../../utils/helpTips'
import { SegmentedControl, Toggle } from './controls'
import { StudioMark } from './StudioMark'
import { ApkSection, UpdateSection } from './sections'
import { RadarReadout, NotificationsView, IconSetPreview, RadarCoverageNote } from './subViews'
import {
  useClearStorage, ABOUT_DESC, ABOUT_APIS, RADAR_SENSITIVITY_OPTIONS, ACCURACY_DESC, sensitivityNote,
  OPEN_TO_OPTIONS, openToDesc, COLOR_CODING_TILES, ICON_SET_OPTIONS, RADAR_SOURCE_DESC,
} from './settingsData'

// Settings in the Web style: one page with sections down the side.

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

export function WebSettings({
  darkMode, onDarkModeChange, platformTheme, onPlatformThemeChange,
  unit, onUnitChange, units, onUnitGroupChange,
  nowcastMode, onNowcastModeChange,
  radarMode, onRadarModeChange, radarSource, onRadarSourceChange, radarEnhanced, onRadarEnhancedChange,
  radarSensitivity, onRadarSensitivityChange, radarReading, radarPlace,
  radarOutsideUs, onRadarHelpOpen,
  weatherAnimations, onWeatherAnimationsChange, iconMotion, onIconMotionChange, iconSet, onIconSetChange,
  radarSweep, onRadarSweepChange,
  colorCoding, onColorCodingToggle, onHelpOpen, onHelpTipOpen,
  notifyEnabled, notifyTypes, notifyPermission, onNotifyEnabledChange, onNotifyTypeToggle, notifySummaryAt, onNotifySummaryAtChange, openTo, onOpenToChange,
  onSecret,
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
          {SELF_UPDATES && <div className="ws-legacy"><UpdateSection /></div>}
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
          <WebGroup title="Data sources">
            {ABOUT_APIS.map(([name, url]) => (
              <WebRow key={name} label={name}>
                <span className="ws-api-url">{url}</span>
              </WebRow>
            ))}
          </WebGroup>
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
          <div className="ws-groups">{content}</div>
        </div>
      </div>
    </div>
  )
}
