import { useEffect, useRef, useState } from 'react'
import {
  Info, Layers, ScrollText, LifeBuoy, CircleHelp, Palette, CloudLightning, CloudRain, Radar as RadarIcon, Bell, RefreshCw, Search, Trash2,
} from 'lucide-react'
import { SHOW_APP_SETTINGS, SHOW_UPDATE_SETTINGS } from '../../utils/devShell'
import { APP_VERSION_LABEL, ANDROID_VERSION_LABEL } from '../../utils/version'
import { showApkSetting } from '../../utils/apk'
import { IS_PHONE, IS_DESKTOP } from '../../utils/device'
import { UNIT_GROUPS, UNIT_GROUP_KEYS } from '../../utils/units'
import { colorsTemperatures } from '../../utils/colorCoding'
import { searchSettings, webSettingsIndex } from '../../utils/settingsSearch'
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
import { RadarReadout, NotificationsView, IconSetPreview, RadarCoverageNote, RadarSourceList, ColorKey } from './subViews'
import {
  useClearStorage, ABOUT_DESC, ABOUT_SOURCES, RADAR_SENSITIVITY_OPTIONS, sensitivityNote,
  sourcesViewProps, ICON_SET_OPTIONS, STORM_CENTER_OPTIONS, STORM_CENTER_DESC,
  COLOR_TEMP_DESC, COLOR_TEMP_ROWS, COLOR_CONDITIONS_DESC, DETAIL_COLOR_OPTIONS,
} from './settingsData'

// Settings in the Web style: one page with sections down the side.

const WEB_SECTION_KEY = 'alek-weather-web-settings-section'

// Sections that have since moved into another, for whoever left Settings on one.
const MOVED_SECTIONS = { colors: 'appearance', units: 'forecast', places: 'forecast', accuracy: 'radar', data: 'about' }

const SEARCH_SECTION = { id: 'search', label: 'Search', Icon: Search, desc: 'Find any setting by its name or what it does.' }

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

// `action`: a control for the whole card, on its title's line.
function WebGroup({ title, desc, action, children }) {
  return (
    <section className="card settings-card ws-group">
      {action ? (
        <div className="ws-group-head">
          <h4 className="ws-group-title">{title}</h4>
          <div className="ws-row-control">{action}</div>
        </div>
      ) : title && <h4 className="ws-group-title">{title}</h4>}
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
  radarSource, onRadarSourceChange, radarEnhanced, onRadarEnhancedChange,
  radarSensitivity, onRadarSensitivityChange, radarReading, radarPlace,
  radarOutsideUs, onRadarHelpOpen,
  weatherAnimations, onWeatherAnimationsChange, iconMotion, onIconMotionChange, iconSet, onIconSetChange,
  colorSettings, onColorSettingChange, onHelpOpen, onHelpTipOpen,
  notifyEnabled, notifyTypes, notifyPermission, onNotifyEnabledChange, onNotifyTypeToggle, notifySummaryAt, onNotifySummaryAtChange, notifyRainLevel, onNotifyRainLevelChange, notifyAt, onNotifyAtChange, notifyPlaceName, notifyQuiet, onNotifyQuietChange, openTo, openToNote, onOpenToChange,
  onSecret, startSection, ...rest
}) {
  const sections = [
    { id: 'appearance', label: 'Appearance', Icon: Palette, desc: 'How the app looks, what moves, and what’s shown in color.' },
    { id: 'forecast', label: 'Units & Forecast', Icon: CloudRain, desc: 'How the forecast reads, and where it opens.' },
    { id: 'sources', label: 'Forecast Source', Icon: Layers, desc: 'Whose forecast the app shows, and what each one says for this place.' },
    { id: 'radar', label: 'Radar', Icon: RadarIcon, desc: 'Where the radar gets its data, and how it helps the forecast.' },
    { id: 'storm', label: 'Storm Center', Icon: CloudLightning, desc: 'When it shows, and the scene behind it.' },
    ...(SHOW_APP_SETTINGS ? [{ id: 'notifications', label: 'Notifications', Icon: Bell, desc: 'Rain on the way, weather alerts and tomorrow’s outlook.' }] : []),
    { id: 'about', label: 'App & About', Icon: Info, desc: 'Help, your data, and where the weather comes from.' },
    { id: 'whatsnew', label: 'What’s New', Icon: ScrollText, desc: 'The main changes in each version.' },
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
    if (id === 'whatsnew' || id === 'search') return // not somewhere to come back to
    try { localStorage.setItem(WEB_SECTION_KEY, id) } catch { /* not remembered, that's all */ }
  }
  const current = section === 'search' ? SEARCH_SECTION : sections.find(s => s.id === section) ?? sections[0]

  const [query, setQuery] = useState('')
  // The setting picked from the results, until its section is up.
  const picked = useRef(null)
  const contentRef = useRef(null)
  const index = webSettingsIndex({
    app: SHOW_APP_SETTINGS,
    notifying: notifyEnabled && notifyPermission === 'granted',
    nearby: !!openTo,
    styles: !IS_DESKTOP,
    coloring: colorSettings.on,
    colorTemps: colorsTemperatures(colorSettings),
    enhanced: radarEnhanced,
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
    if (entry?.view !== section || !contentRef.current) return
    return pointAtSetting(contentRef.current, entry)
  }, [section])

  let content
  switch (current.id) {
    case 'search':
      content = (
        <div className="ws-search">
          <SettingsSearchField
            query={query}
            onQuery={setQuery}
            onEnter={() => { const [first] = searchSettings(index, query); if (first) pick(first) }}
          />
          {query.trim() && (
            <SettingsResults index={index} query={query} onPick={pick} titles={Object.fromEntries(sections.map(s => [s.id, s.label]))} />
          )}
        </div>
      )
      break
    case 'appearance':
      content = (
        <WebColumns
          left={
            <>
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
                <IconSetPreview />
              </WebGroup>
              <WebGroup title="Motion">
                <WebRow label="Weather effects" desc="An animated sky behind the forecast, with rain, snow and fog to match the conditions." toggle="ws-weather-anim">
                  <Toggle id="ws-weather-anim" checked={weatherAnimations} onChange={onWeatherAnimationsChange} />
                </WebRow>
                <WebRow label="Animated icons" toggle="ws-icon-motion">
                  <Toggle id="ws-icon-motion" checked={iconMotion} onChange={onIconMotionChange} />
                </WebRow>
              </WebGroup>
            </>
          }
          right={<WebColorSettings settings={colorSettings} onChange={onColorSettingChange} />}
        />
      )
      break
    case 'forecast':
      content = (
        <WebColumns
          left={
            <WebGroup
              title="Units"
              action={
                <div role="group" aria-label="All units">
                  <UnitSystemControl unit={unit} units={units} onUnitChange={onUnitChange} onUnitGroupChange={onUnitGroupChange} />
                </div>
              }
            >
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
                <WebRow label="Open to nearby place" desc={openToNote} toggle="ws-open-nearby">
                  <Toggle id="ws-open-nearby" checked={openTo === 'nearest'} onChange={(on) => onOpenToChange(on ? 'nearest' : 'home')} />
                </WebRow>
              )}
            </WebGroup>
          }
        />
      )
      break
    case 'sources':
      content = (
        <SourcesView {...sourcesViewProps({ ...rest, unit })} columns />
      )
      break
    case 'radar':
      content = (
        <WebColumns
          left={
            <WebGroup title="Radar source">
              {radarOutsideUs
                ? <RadarCoverageNote onHelpOpen={onRadarHelpOpen} />
                : <RadarSourceList value={radarSource} onChange={onRadarSourceChange} />}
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
    case 'storm':
      content = (
        <WebColumns
          left={
            <WebGroup title="Display">
              <WebRow label="Show Storm Center" desc={STORM_CENTER_DESC}>
                <SegmentedControl value={stormCenter} onChange={onStormCenterChange} options={STORM_CENTER_OPTIONS} />
              </WebRow>
              {stormCenter !== 'off' && <SchoolsRow />}
            </WebGroup>
          }
          right={stormCenter !== 'off' && (
            <WebGroup title="Background">
              <StormBackground location={rest.sourceLocation} animations={weatherAnimations} wide />
            </WebGroup>
          )}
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
          <WebColumns
            left={
              <>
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
                  {SHOW_APP_SETTINGS && (
                    <WebRow label="Android app">
                      <span className="ws-version">{ANDROID_VERSION_LABEL}</span>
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
                {guides && credits}
              </>
            }
            right={guides ?? credits}
          />
          <div className="ws-footer">
            <StudioMark className="ws-studio" onSecret={onSecret} />
          </div>
        </>
      )
      break
    }
    case 'whatsnew':
      content = <div className="ws-legacy"><WhatsNewView /></div>
      break
    default:
      content = null
  }

  return (
    <div className="web-page web-settings-page">
      <div className="ws-layout">
        <nav className="card settings-card ws-nav" aria-label="Settings sections">
          {[SEARCH_SECTION, ...sections].map(({ id, label, Icon }) => (
            <button
              key={id}
              className={`ws-nav-item${id === current.id ? ' ws-nav-item--active' : ''}`}
              aria-current={id === current.id ? 'page' : undefined}
              onClick={() => { if (id === 'search') setQuery(''); setSection(id) }}
            >
              <Icon size={17} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        {/* Keyed so switching sections replays the entrance, like a tab change. */}
        <div className="ws-content" key={current.id} ref={contentRef}>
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
