import { useEffect, useRef, useState } from 'react'
import {
  Info, Layers, ScrollText, LifeBuoy, CircleHelp, Palette, CloudLightning, CloudRain, PaintBucket, Bell, RefreshCw, Trash2,
} from 'lucide-react'
import { SHOW_APP_SETTINGS, SHOW_UPDATE_SETTINGS } from '../../utils/devShell'
import { APP_VERSION_LABEL, ANDROID_VERSION_LABEL } from '../../utils/version'
import { BUILD_LABEL } from '../../utils/build'
import { showApkSetting } from '../../utils/apk'
import { IS_PHONE, IS_DESKTOP } from '../../utils/device'
import { UNIT_GROUPS, UNIT_GROUP_KEYS } from '../../utils/units'
import { colorsTemperatures } from '../../utils/colorCoding'
import { searchSettings, webSettingsIndex } from '../../utils/settingsSearch'
import { openBatterySettings, WIDGETS_HELD_NOTE } from '../../utils/notifications'
import { useWidgetsHeldBack } from '../../hooks/useWidgetsHeldBack'
import { pointAtSetting } from '../../utils/pointAtSetting'
import { setSchoolClosures, useSchoolClosures } from '../../utils/schoolSetting'
import { HELP_TOPICS } from '../../utils/helpTips'
import { SegmentedControl, Toggle, UnitSystemControl } from './controls'
import { SettingsSearchField, SettingsResults } from './SettingsSearch'
import { SourcesView } from './SourcesView'
import { StormBackground } from './StormView'
import { WhatsNewView } from './WhatsNewView'
import { StudioMark } from './StudioMark'
import { ApkSection, UpdateSection } from './sections'
import { RadarReadout, NotificationsView, IconSetPreview, ColorKey } from './subViews'
import {
  useClearStorage, ABOUT_DESC, ABOUT_SOURCES, RADAR_SENSITIVITY_OPTIONS, sensitivityNote,
  sourcesViewProps, ICON_SET_OPTIONS, STORM_CENTER_OPTIONS, STORM_CENTER_DESC,
  COLOR_TEMP_DESC, COLOR_TEMP_ROWS, COLOR_CONDITIONS_DESC, DETAIL_COLOR_OPTIONS,
} from './settingsData'

// Settings in the Web style: one page with sections down the side.

const WEB_SECTION_KEY = 'alek-weather-web-settings-section'

// Sections that have since moved into another, for whoever left Settings on one.
const MOVED_SECTIONS = { units: 'forecast', places: 'forecast', accuracy: 'sources', radar: 'sources', data: 'about' }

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

// One column of groups, no wider than a row reads well.
const WebPage = ({ children }) => <div className="ws-page">{children}</div>

// A card of rows with its name above it. `pair`: two short rows side by side where there's room.
function WebGroup({ title, desc, pair, children }) {
  return (
    <section className="ws-section">
      {title && <h4 className="ws-group-title">{title}</h4>}
      {desc && <p className="ws-row-desc ws-group-desc">{desc}</p>}
      <div className={`card settings-card ws-group${pair ? ' ws-group--pair' : ''}`}>{children}</div>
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
        {confirmDelete ? (
          <div className="ws-confirm">
            <button className="ws-btn" onClick={() => setConfirmDelete(false)} disabled={deleting} autoFocus>Cancel</button>
            <button className="ws-btn ws-btn--danger confirming" onClick={handleDelete} disabled={deleting}>
              <Trash2 size={15} aria-hidden="true" />
              {deleting ? 'Deleting…' : 'Delete everything'}
            </button>
          </div>
        ) : (
          <button className="ws-btn ws-btn--danger" onClick={() => setConfirmDelete(true)} disabled={cleared}>
            <Trash2 size={15} aria-hidden="true" />
            Delete
          </button>
        )}
      </WebRow>
    </>
  )
}

function WebColorSettings({ settings, onChange }) {
  const temps = colorsTemperatures(settings)
  return (
    <>
      <WebGroup>
        <WebRow label="Color coding" toggle="ws-cc-all">
          <Toggle id="ws-cc-all" checked={settings.on} onChange={(on) => onChange('on', on)} />
        </WebRow>
      </WebGroup>
      {settings.on && (
        <>
          <WebGroup title="Temperatures" desc={COLOR_TEMP_DESC}>
            {COLOR_TEMP_ROWS.filter(({ needsTemps }) => temps || !needsTemps).map(({ key, label }) => (
              <WebRow key={key} label={label} toggle={`ws-cc-${key}`}>
                <Toggle id={`ws-cc-${key}`} checked={settings[key]} onChange={(on) => onChange(key, on)} />
              </WebRow>
            ))}
          </WebGroup>
          <WebGroup title="Conditions" desc={COLOR_CONDITIONS_DESC}>
            <WebRow label="Briefing" toggle="ws-cc-glance">
              <Toggle id="ws-cc-glance" checked={settings.glance} onChange={(on) => onChange('glance', on)} />
            </WebRow>
            <WebRow label="Details">
              <SegmentedControl options={DETAIL_COLOR_OPTIONS} value={settings.details} onChange={(mode) => onChange('details', mode)} />
            </WebRow>
            {(settings.glance || settings.details !== 'off') && <ColorKey />}
          </WebGroup>
        </>
      )}
    </>
  )
}

function SchoolsRow() {
  const on = useSchoolClosures()
  return (
    <WebRow label="School closures" desc="Storm Center’s guess at whether schools will close." toggle="ws-schools">
      <Toggle id="ws-schools" checked={on} onChange={setSchoolClosures} />
    </WebRow>
  )
}

export function WebSettings({
  darkMode, onDarkModeChange, platformTheme, onPlatformThemeChange,
  unit, onUnitChange, units, onUnitGroupChange,
  nowcastMode, onNowcastModeChange, stormCenter, onStormCenterChange, webHome, onWebHomeChange,
  radarEnhanced, onRadarEnhancedChange,
  radarSensitivity, onRadarSensitivityChange, radarReading, radarPlace,
  radarOutsideUs,
  weatherAnimations, onWeatherAnimationsChange, radarAnimations, onRadarAnimationsChange, iconMotion, onIconMotionChange, iconSet, onIconSetChange,
  colorSettings, onColorSettingChange, onHelpOpen, onHelpTipOpen,
  notifyEnabled, notifyTypes, notifyPermission, onNotifyEnabledChange, onNotifyTypeToggle, notifySummaryAt, onNotifySummaryAtChange, notifyRainLevel, onNotifyRainLevelChange, notifyAt, onNotifyAtChange, notifyPlaceName, notifyQuiet, onNotifyQuietChange, openTo, openToNote, onOpenToChange,
  onSecret, startSection, ...rest
}) {
  const sections = [
    { id: 'appearance', label: 'Appearance', Icon: Palette },
    { id: 'colors', label: 'Colors', Icon: PaintBucket },
    { id: 'forecast', label: 'Units & Forecast', Icon: CloudRain },
    { id: 'sources', label: 'Sources', Icon: Layers },
    { id: 'storm', label: 'Storm Center', Icon: CloudLightning },
    ...(SHOW_APP_SETTINGS ? [{ id: 'notifications', label: 'Notifications', Icon: Bell }] : []),
    { id: 'about', label: 'App & About', Icon: Info },
    { id: 'whatsnew', label: 'What’s New', Icon: ScrollText },
  ]

  const [section, setSectionState] = useState(() => {
    if (startSection) return startSection
    try {
      const stored = localStorage.getItem(WEB_SECTION_KEY)
      const saved = MOVED_SECTIONS[stored] ?? stored
      if (sections.some(s => s.id === saved)) return saved
    } catch { /* storage unavailable: start at the top */ }
    return 'appearance'
  })
  const setSection = (id) => {
    setSectionState(id)
    window.scrollTo(0, 0)
    setQuery('')
    if (id === 'whatsnew') return // not somewhere to come back to
    try { localStorage.setItem(WEB_SECTION_KEY, id) } catch { /* not remembered, that's all */ }
  }
  const current = sections.find(s => s.id === section) ?? sections[0]

  // Typing in the side list's search puts what it finds in place of the section.
  const [query, setQuery] = useState('')
  const searching = !!query.trim()
  // The setting picked from the results, until its section is up.
  const picked = useRef(null)
  const contentRef = useRef(null)
  const widgetsHeld = useWidgetsHeldBack()
  const index = webSettingsIndex({
    widgetsHeld,
    app: SHOW_APP_SETTINGS,
    notifying: notifyEnabled && notifyPermission === 'granted',
    nearby: !!openTo,
    styles: !IS_DESKTOP,
    coloring: colorSettings.on,
    colorTemps: colorsTemperatures(colorSettings),
    enhanced: radarEnhanced,
    effects: weatherAnimations,
    stormOff: stormCenter === 'off',
    updates: SHOW_UPDATE_SETTINGS,
    help: !!onHelpOpen,
    guides: !!onHelpTipOpen,
  })
  const pick = (entry) => {
    picked.current = entry
    setSection(entry.view)
  }
  useEffect(() => {
    const entry = picked.current
    picked.current = null
    if (searching || entry?.view !== section || !contentRef.current) return
    return pointAtSetting(contentRef.current, entry)
  }, [section, searching])

  let content
  switch (searching ? 'search' : current.id) {
    case 'search':
      content = <SettingsResults index={index} query={query} onPick={pick} titles={Object.fromEntries(sections.map(s => [s.id, s.label]))} />
      break
    case 'appearance':
      content = (
        <WebPage>
          <WebGroup title="Theme">
            <WebRow label="Color scheme">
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
          <WebGroup title="Icons">
            <WebRow label="Icon style">
              <SegmentedControl value={iconSet} onChange={onIconSetChange} options={ICON_SET_OPTIONS} />
            </WebRow>
            <IconSetPreview playing={iconMotion} />
          </WebGroup>
          <WebGroup title="Motion">
            <WebRow label="Weather effects" desc="An animated sky behind the forecast, with rain, snow and fog to match the conditions." toggle="ws-weather-anim">
              <Toggle id="ws-weather-anim" checked={weatherAnimations} onChange={onWeatherAnimationsChange} />
            </WebRow>
            {weatherAnimations && (
              <WebRow label="Radar effects" desc="Rain and snow falling on the radar map." toggle="ws-radar-anim">
                <Toggle id="ws-radar-anim" checked={radarAnimations} onChange={onRadarAnimationsChange} />
              </WebRow>
            )}
            <WebRow label="Animated icons" toggle="ws-icon-motion">
              <Toggle id="ws-icon-motion" checked={iconMotion} onChange={onIconMotionChange} />
            </WebRow>
          </WebGroup>
        </WebPage>
      )
      break
    case 'colors':
      content = <WebPage><WebColorSettings settings={colorSettings} onChange={onColorSettingChange} /></WebPage>
      break
    case 'forecast':
      content = (
        <WebPage>
          <WebGroup title="Units">
            <WebRow label="All units">
              <UnitSystemControl unit={unit} units={units} onUnitChange={onUnitChange} onUnitGroupChange={onUnitGroupChange} />
            </WebRow>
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
              <WebRow label="Open to nearby place" desc={openToNote} toggle="ws-open-nearby">
                <Toggle id="ws-open-nearby" checked={openTo === 'nearest'} onChange={(on) => onOpenToChange(on ? 'nearest' : 'home')} />
              </WebRow>
            )}
          </WebGroup>
        </WebPage>
      )
      break
    case 'sources':
      content = (
        <SourcesView {...sourcesViewProps({ ...rest, unit })} columns>
          <WebGroup title="Current weather">
            <WebRow label="Enhanced accuracy" desc="Let the radar correct the current conditions for your area." toggle="ws-radar-enhanced">
              <Toggle id="ws-radar-enhanced" checked={radarEnhanced} onChange={onRadarEnhancedChange} />
            </WebRow>
            {radarEnhanced && (
              <WebRow label="Sensitivity" desc={sensitivityNote(radarSensitivity, radarOutsideUs)} stack>
                <SegmentedControl value={radarSensitivity} onChange={onRadarSensitivityChange} options={RADAR_SENSITIVITY_OPTIONS} />
              </WebRow>
            )}
            {radarReading && <RadarReadout reading={radarReading} place={radarPlace} />}
          </WebGroup>
        </SourcesView>
      )
      break
    case 'storm':
      // The full width, so the scene and the list that changes it are on screen together.
      content = (
        <>
          <WebGroup pair={stormCenter !== 'off'}>
            <WebRow label="Show Storm Center" desc={STORM_CENTER_DESC}>
              <SegmentedControl value={stormCenter} onChange={onStormCenterChange} options={STORM_CENTER_OPTIONS} />
            </WebRow>
            {stormCenter !== 'off' && <SchoolsRow />}
          </WebGroup>
          {stormCenter !== 'off' && (
            <WebGroup title="Background">
              <StormBackground location={rest.sourceLocation} animations={weatherAnimations} wide />
            </WebGroup>
          )}
        </>
      )
      break
    case 'notifications':
      content = (
        <div className="ws-legacy ws-page">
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
    case 'about': {
      const credits = (
        <WebGroup title="Credits" desc={ABOUT_DESC}>
          <dl className="ws-sources">
            {ABOUT_SOURCES.map(([name, from]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{from}</dd>
              </div>
            ))}
          </dl>
        </WebGroup>
      )
      const guides = onHelpTipOpen ? (
        <WebGroup title="Quick guides">
          {HELP_TOPICS.map(({ id, title, desc }) => (
            <WebRow key={id} label={title} desc={desc}>
              <button className="ws-btn" onClick={() => onHelpTipOpen(id)}>
                <CircleHelp size={15} aria-hidden="true" />
                Show
              </button>
            </WebRow>
          ))}
        </WebGroup>
      ) : null
      content = (
        <>
          <WebPage>
            {SHOW_UPDATE_SETTINGS && <div className="ws-legacy"><UpdateSection /></div>}
            {showApkSetting() && <div className="ws-legacy"><ApkSection /></div>}
            <WebGroup title="App">
              <WebRow label="Version">
                <span className="ws-version">{APP_VERSION_LABEL}</span>
                <button className="ws-btn" onClick={() => setSection('whatsnew')}>
                  <ScrollText size={15} aria-hidden="true" />
                  What’s new
                </button>
              </WebRow>
              <WebRow label="Build">
                <span className="ws-version ws-build">{BUILD_LABEL}</span>
              </WebRow>
              {SHOW_APP_SETTINGS && (
                <WebRow label="Android app">
                  <span className="ws-version">{ANDROID_VERSION_LABEL}</span>
                </WebRow>
              )}
              {widgetsHeld && (
                <WebRow label="Keep widgets updated" desc={WIDGETS_HELD_NOTE}>
                  <button className="ws-btn" onClick={openBatterySettings}>Open</button>
                </WebRow>
              )}
              {onHelpOpen && (
                <WebRow label="Help" desc="Answers for when something isn’t working, like forecasts that won’t load.">
                  <button className="ws-btn" onClick={onHelpOpen}>
                    <LifeBuoy size={15} aria-hidden="true" />
                    Open Help
                  </button>
                </WebRow>
              )}
              <WebDataRows />
            </WebGroup>
            {guides}
            {credits}
          </WebPage>
          <div className="ws-footer">
            <StudioMark className="ws-studio" onSecret={onSecret} />
          </div>
        </>
      )
      break
    }
    case 'whatsnew':
      content = <div className="ws-legacy ws-page"><WhatsNewView /></div>
      break
    default:
      content = null
  }

  return (
    <div className="web-page web-settings-page">
      <div className="ws-layout">
        <nav className="card settings-card ws-nav" aria-label="Settings sections">
          <SettingsSearchField
            query={query}
            onQuery={setQuery}
            onEnter={() => { const [first] = searchSettings(index, query); if (first) pick(first) }}
            focused={false}
          />
          <div className="ws-nav-list">
            {sections.map(({ id, label, Icon }) => {
              const on = !searching && id === current.id
              return (
                <button
                  key={id}
                  className={`ws-nav-item${on ? ' ws-nav-item--active' : ''}`}
                  aria-current={on ? 'page' : undefined}
                  onClick={() => setSection(id)}
                >
                  <Icon size={17} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              )
            })}
          </div>
        </nav>
        {/* Keyed so switching sections replays the entrance, like a tab change. */}
        <div className="ws-content" key={searching ? 'search' : current.id} ref={contentRef}>
          <div className="ws-content-head">
            <h3 className="ws-content-title">{searching ? 'Results' : current.label}</h3>
          </div>
          {content}
        </div>
      </div>
    </div>
  )
}
