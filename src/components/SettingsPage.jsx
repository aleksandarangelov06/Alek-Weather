import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { ArrowLeft, ChevronRight, ChevronDown, Search, X } from 'lucide-react'
import { SHOW_APP_SETTINGS, SHOW_UPDATE_SETTINGS } from '../utils/devShell'
import { APP_VERSION, ANDROID_VERSION, APP_VERSION_LABEL, ANDROID_VERSION_LABEL } from '../utils/version'
import { sourceInfo } from '../utils/forecastSource'
import { searchSettings, settingsIndex } from '../utils/settingsSearch'
import { pointAtSetting } from '../utils/pointAtSetting'
import { colorsTemperatures } from '../utils/colorCoding'
import { canChooseAppIcon } from '../utils/appIcons'
import { setSchoolClosures, useSchoolClosures } from '../utils/schoolSetting'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { armPageTransition } from '../utils/pageTransition'
import { useGrow } from '../hooks/useGrow'
import { StudioMark } from './settings/StudioMark'
import { InfoRow, SettingRow, SegmentedControl, Toggle } from './settings/controls'
import {
  ApkSection, InstallSection, AboutRows, UpdateSection,
} from './settings/sections'
import {
  NotificationsView, DetailTilesView, ColorCodingView, ThemeView, UnitsView,
  RadarSettingsView, IconStyleView,
} from './settings/subViews'
import { SettingsSearchField, SettingsResults } from './settings/SettingsSearch'
import { SourcesView } from './settings/SourcesView'
import { StormBackground } from './settings/StormView'
import { WhatsNewView } from './settings/WhatsNewView'
import { WebSettings } from './settings/WebSettings'
import {
  themeViewProps, unitsViewProps, radarViewProps,
  isMobileDevice, radarSourceName, sourcesViewProps, SUB_VIEW_TITLES,
  STORM_CENTER_OPTIONS, STORM_CENTER_DESC,
} from './settings/settingsData'

// Wide enough for the list of settings with the open one beside it.
const SPLIT_MQ = '(min-width: 760px)'

const onOff = (on) => (on ? 'On' : 'Off')
const THEME_NAMES = { off: 'Light', on: 'Dark', system: 'System' }

// `value` is what it's set to now, in words. `current`: it's the one open beside the list.
function LinkRow({ label, value, current, onOpen }) {
  return (
    <button className={`settings-row about-row${current ? ' settings-row--current' : ''}`} aria-current={current ? 'true' : undefined} onClick={onOpen}>
      <div className="settings-row-label">{label}</div>
      {value && <span className="settings-row-value">{value}</span>}
      <ChevronRight size={16} className="about-chevron" />
    </button>
  )
}

// `split`: the sub-page named by `current` is open beside this list, so its rows only link
// there, without the controls that would show twice.
function SettingsBody({ split = false, current = null, onHelpOpen, darkMode, onDarkModeChange, unit, onUnitChange, nowcastMode, onNowcastModeChange, stormCenter, onStormCenterChange, onColorCodingOpen, onRadarOpen, onUnitsOpen, onThemeOpen, onNotificationsOpen, onDetailTilesOpen, onSourcesOpen, onStormOpen, onWhatsNewOpen, forecastSource, platformTheme, haptics, onHapticsChange, installPrompt, onInstall, openTo, openToNote, openToOff, onOpenToChange, colorSettings, radarSource, radarOutsideUs, notifyEnabled, notifyPermission, detailTileOrder, detailTilesHidden, onSecret }) {
  return (
    <>
      <div className="settings-group-label">General</div>
      <div className="card settings-card">
        {/* One switch for every unit; the page sets any one apart. */}
        {split ? (
          <LinkRow label="Units" value={unit === 'C' ? '°C' : '°F'} current={current === 'units'} onOpen={onUnitsOpen} />
        ) : (
          <div className="settings-row settings-row--link" onClick={onUnitsOpen}>
            <div className="settings-row-label">Units</div>
            <div className="settings-row-controls">
              <div className="theme-seg-wrap" onClick={e => e.stopPropagation()}>
                <SegmentedControl
                  value={unit}
                  onChange={onUnitChange}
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
        )}
        {openTo && (
          // Why it can't work shows without asking.
          <InfoRow label="Open to Nearby Place" info={openToNote} shown={openToOff}>
            <Toggle id="toggle-open-nearby" checked={openTo === 'nearest'} onChange={(on) => onOpenToChange(on ? 'nearest' : 'home')} />
          </InfoRow>
        )}
        {SHOW_APP_SETTINGS && (
          <>
            <LinkRow label="Notifications" value={onOff(notifyEnabled && notifyPermission === 'granted')} current={current === 'notifications'} onOpen={onNotificationsOpen} />
            <SettingRow label="Haptics">
              <Toggle id="toggle-haptics" checked={haptics} onChange={onHapticsChange} />
            </SettingRow>
          </>
        )}
      </div>

      <div className="settings-group-label">Look</div>
      <div className="card settings-card">
        {split ? (
          <LinkRow label="Theme" value={THEME_NAMES[darkMode]} current={current === 'theme'} onOpen={onThemeOpen} />
        ) : (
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
        )}
        <LinkRow label="Color Coding" value={onOff(colorSettings.on)} current={current === 'colorcoding'} onOpen={onColorCodingOpen} />
      </div>

      <div className="settings-group-label">Forecast</div>
      <div className="card settings-card">
        {onSourcesOpen && <LinkRow label="Sources" value={sourceInfo(forecastSource).name} current={current === 'sources'} onOpen={onSourcesOpen} />}
        {/* Outside the US it's always RainViewer. */}
        <LinkRow label="Radar" value={radarSourceName(radarOutsideUs ? 'rainviewer' : radarSource)} current={current === 'radar'} onOpen={onRadarOpen} />
        <InfoRow label="Precipitation" info="The rain and snow card. Auto shows it only when something is falling or due within two hours.">
          <SegmentedControl
            value={nowcastMode}
            onChange={onNowcastModeChange}
            options={[
              { value: 'on',   label: 'On'   },
              { value: 'auto', label: 'Auto' },
              { value: 'off',  label: 'Off'  },
            ]}
          />
        </InfoRow>
        {onStormOpen && (split ? (
          <LinkRow label="Storm Center" value={STORM_CENTER_OPTIONS.find((o) => o.value === stormCenter)?.label} current={current === 'storm'} onOpen={onStormOpen} />
        ) : (
          <div className="settings-row settings-row--link" onClick={onStormOpen}>
            <div className="settings-row-label">Storm Center</div>
            <div className="settings-row-controls">
              <div className="theme-seg-wrap" onClick={e => e.stopPropagation()}>
                <SegmentedControl value={stormCenter} onChange={onStormCenterChange} options={STORM_CENTER_OPTIONS} />
              </div>
              <button className="theme-chevron-btn" onClick={(e) => { e.stopPropagation(); onStormOpen() }} aria-label="More Storm Center options">
                <ChevronRight size={16} className="about-chevron" />
              </button>
            </div>
          </div>
        ))}
        {/* The Web style lays Details out as its own page, with no tiles to order. */}
        {onDetailTilesOpen && platformTheme !== 'web' && (
          <LinkRow
            label="Detail Tiles"
            value={detailTilesHidden.length ? `${detailTileOrder.length - detailTilesHidden.length} of ${detailTileOrder.length}` : 'All'}
            current={current === 'detailtiles'}
            onOpen={onDetailTilesOpen}
          />
        )}
      </div>

      <div className="settings-group-label">App</div>
      {SHOW_UPDATE_SETTINGS && <UpdateSection />}
      <ApkSection />
      <InstallSection installPrompt={installPrompt} onInstall={onInstall} />
      <div className="card settings-card">
        {onWhatsNewOpen && <LinkRow label="What’s New" value={SHOW_APP_SETTINGS ? ANDROID_VERSION : APP_VERSION} current={current === 'whatsnew'} onOpen={onWhatsNewOpen} />}
        {onHelpOpen && <LinkRow label="Help" onOpen={onHelpOpen} />}
        <AboutRows />
      </div>

      <div className="settings-footer">
        <p className="settings-version">Version {APP_VERSION_LABEL}</p>
        {SHOW_APP_SETTINGS && <p className="settings-version">Android {ANDROID_VERSION_LABEL}</p>}
        <StudioMark className="settings-studio" onSecret={onSecret} />
      </div>
    </>
  )
}

function StormView({ mode, onModeChange, location, animations }) {
  const schools = useSchoolClosures()
  return (
    <>
      <div className="card settings-card">
        <InfoRow label="Show Storm Center" info={STORM_CENTER_DESC}>
          <SegmentedControl value={mode} onChange={onModeChange} options={STORM_CENTER_OPTIONS} />
        </InfoRow>
        {mode !== 'off' && (
          <InfoRow label="School Closures" info="Storm Center’s guess at whether schools will close.">
            <Toggle id="toggle-schools" checked={schools} onChange={setSchoolClosures} />
          </InfoRow>
        )}
      </div>
      {mode !== 'off' && (
        <>
          <div className="settings-group-label">Background</div>
          <div className="card settings-card">
            <StormBackground location={location} animations={animations} />
          </div>
        </>
      )}
    </>
  )
}

const onMainList = (subView) => !subView || subView === 'search'

export function SettingsPage({ onBack, onDismiss, inline, page, modal, closing, subView, onColorCodingOpen, onRadarOpen, onUnitsOpen, onThemeOpen, onIconStyleOpen, onNotificationsOpen, onDetailTilesOpen, onSourcesOpen, onStormOpen, onWhatsNewOpen, onSearchOpen, onSubViewBack, ...bodyProps }) {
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

  // On a wide screen the sub-pages open beside the list, so Back always leaves Settings: what
  // is open there is kept here, not in the browser's history as `subView` is.
  const wide = useMediaQuery(SPLIT_MQ)
  const split = wide && !modal && !inline && !page
  const [pane, setPane] = useState(null)  // { view, dir }
  const view = split ? pane?.view ?? subView ?? 'units' : subView
  const opener = (id, open) => (split ? () => setPane({ view: id, dir: 'push' }) : open)

  const [prevSubView, setPrevSubView] = useState(subView)
  const [navDir, setNavDir] = useState(null)
  if (subView !== prevSubView) {
    setPrevSubView(subView)
    // Searching happens on the main list itself: nothing slides.
    const back = onMainList(subView) || (prevSubView === 'iconstyle' && subView === 'theme')
    if (!onMainList(prevSubView) || !onMainList(subView)) setNavDir(back ? 'pop' : 'push')
  }

  const panelRef = useRef(null)

  useLayoutEffect(() => armPageTransition(panelRef.current), [])
  useGrow(panelRef, !!closing, { open: !modal && !inline && !page })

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
    if (!(split ? pane : navDir) || !el) return
    el.classList.add('scrolling')
    clearTimeout(scrollTimer.current)
    scrollTimer.current = setTimeout(() => el.classList.remove('scrolling'), 520)
  }, [view]) // eslint-disable-line react-hooks/exhaustive-deps

  // Kept while a result is open, so Back returns to the search.
  const [query, setQuery] = useState('')
  // The setting picked from the results, until its page is up and its row has been shown.
  const picked = useRef(null)
  const undoPoint = useRef(null)
  const [picks, setPicks] = useState(0)
  const index = settingsIndex({
    app: SHOW_APP_SETTINGS,
    notifying: bodyProps.notifyEnabled && bodyProps.notifyPermission === 'granted',
    nearby: !!bodyProps.openTo,
    tilt: isMobileDevice(),
    effects: bodyProps.weatherAnimations,
    style: bodyProps.platformTheme,
    appIcon: canChooseAppIcon(),
    coloring: bodyProps.colorSettings?.on,
    colorTemps: !!bodyProps.colorSettings && colorsTemperatures(bodyProps.colorSettings),
    sources: !!onSourcesOpen,
    storm: !!onStormOpen,
    stormOff: bodyProps.stormCenter === 'off',
    enhanced: bodyProps.radarEnhanced,
    tiles: !!onDetailTilesOpen && bodyProps.platformTheme !== 'web',
    updates: SHOW_UPDATE_SETTINGS,
    whatsNew: !!onWhatsNewOpen,
    help: !!bodyProps.onHelpOpen,
  })
  const pick = (entry) => {
    if (entry.action === 'help') { bodyProps.onHelpOpen(); return }
    picked.current = entry
    setPicks((n) => n + 1)
    // On a phone the main list is one step back; on a wide screen it's beside the search.
    if (entry.view === null) { if (!split) onSubViewBack(); return }
    const open = {
      units: onUnitsOpen, theme: onThemeOpen, iconstyle: onIconStyleOpen, notifications: onNotificationsOpen, colorcoding: onColorCodingOpen,
      sources: onSourcesOpen, storm: onStormOpen, radar: onRadarOpen, detailtiles: onDetailTilesOpen, whatsnew: onWhatsNewOpen,
    }[entry.view]
    opener(entry.view, open)()
  }
  useEffect(() => {
    const entry = picked.current
    if (!entry || !panelRef.current) return
    // On the main list of a wide screen, whatever page is open beside it stays.
    if (entry.view !== null && entry.view !== view) return
    // On a phone, the results are still up in its place until the search has closed.
    if (entry.view === null && !split && view === 'search') return
    picked.current = null
    // A page's own name has no row to point at.
    if (entry.view && SUB_VIEW_TITLES[entry.view] === entry.label) return
    const root = split ? panelRef.current.querySelector(entry.view === null ? '.settings-list' : '.settings-pane') : panelRef.current
    if (root) undoPoint.current = pointAtSetting(root, entry)
  }, [view, picks, split])
  useEffect(() => () => undoPoint.current?.(), [view, picks])

  const list = (
    <SettingsBody
      {...bodyProps}
      split={split}
      current={!split ? null : view === 'iconstyle' ? 'theme' : view}
      onColorCodingOpen={opener('colorcoding', onColorCodingOpen)}
      onRadarOpen={opener('radar', onRadarOpen)}
      onUnitsOpen={opener('units', onUnitsOpen)}
      onThemeOpen={opener('theme', onThemeOpen)}
      onNotificationsOpen={opener('notifications', onNotificationsOpen)}
      onSourcesOpen={onSourcesOpen && opener('sources', onSourcesOpen)}
      onStormOpen={onStormOpen && opener('storm', onStormOpen)}
      onWhatsNewOpen={onWhatsNewOpen && opener('whatsnew', onWhatsNewOpen)}
      onDetailTilesOpen={onDetailTilesOpen && opener('detailtiles', onDetailTilesOpen)}
    />
  )

  const openSearch = () => {
    setQuery('')
    opener('search', onSearchOpen)()
  }

  const searching = view === 'search'
  let body
  if (searching || !view) {
    const enter = () => { const [first] = searchSettings(index, query); if (first) pick(first) }
    // The settings stay under the field until there's something to look for. On a wide screen
    // they are beside it already.
    body = (
      <>
        {searching && <SettingsSearchField query={query} onQuery={setQuery} onEnter={enter} />}
        {searching && query.trim() ? <SettingsResults index={index} query={query} onPick={pick} /> : !split && list}
      </>
    )
  } else if (view === 'detailtiles') {
    body = (
      <DetailTilesView
        order={bodyProps.detailTileOrder}
        hidden={bodyProps.detailTilesHidden}
        onChange={bodyProps.onDetailTileOrderChange}
        onHiddenChange={bodyProps.onDetailTilesHiddenChange}
      />
    )
  } else if (view === 'whatsnew') {
    body = <WhatsNewView />
  } else if (view === 'sources') {
    body = <SourcesView {...sourcesViewProps(bodyProps)} />
  } else if (view === 'storm') {
    body = <StormView mode={bodyProps.stormCenter} onModeChange={bodyProps.onStormCenterChange} location={bodyProps.sourceLocation} animations={bodyProps.weatherAnimations} />
  } else if (view === 'colorcoding') {
    body = <ColorCodingView settings={bodyProps.colorSettings} onChange={bodyProps.onColorSettingChange} />
  } else if (view === 'theme') {
    body = <ThemeView {...themeViewProps(bodyProps)} onPeekChange={setPeeking} onIconStyleOpen={onIconStyleOpen && opener('iconstyle', onIconStyleOpen)} />
  } else if (view === 'iconstyle') {
    body = <IconStyleView {...themeViewProps(bodyProps)} />
  } else if (view === 'units') {
    body = <UnitsView {...unitsViewProps(bodyProps)} />
  } else if (view === 'radar') {
    body = <RadarSettingsView {...radarViewProps(bodyProps)} />
  } else if (view === 'notifications') {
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
        rainLevel={bodyProps.notifyRainLevel}
        onRainLevelChange={bodyProps.onNotifyRainLevelChange}
        notifyAt={bodyProps.notifyAt}
        onNotifyAtChange={bodyProps.onNotifyAtChange}
        placeName={bodyProps.notifyPlaceName}
        quiet={bodyProps.notifyQuiet}
        onQuietChange={bodyProps.onNotifyQuietChange}
      />
    )
  }

  // The web app's Settings tab: its own desktop layout (see WebSettings).
  if (page) {
    return <WebSettings {...bodyProps} />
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
      className={`settings-page${modal ? ' settings-page--modal' : ''}${closing ? ' closing' : ''}${peeking ? ' peeking' : ''}${settled ? ' settled' : ''}${split ? ' settings-page--split' : ''}`}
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
          <button className="back-btn" onClick={split ? onDismiss ?? onBack : subView ? onSubViewBack : onBack} aria-label="Back">
            <ArrowLeft size={18} />
            <span>Back</span>
          </button>
        )}
        <span className="settings-page-title">{(!split && !searching && SUB_VIEW_TITLES[subView]) || 'Settings'}</span>
        {onSearchOpen && (split || !subView) && (
          <button className="header-icon-btn settings-search-btn" onClick={openSearch} aria-label="Search settings">
            <Search size={20} />
          </button>
        )}
        {modal && (
          <button className="header-icon-btn settings-modal-close" onClick={onDismiss ?? onBack} aria-label="Close settings">
            <X size={18} />
          </button>
        )}
      </header>
      {split && (
        <nav className="settings-body settings-list" aria-label="Settings" onScroll={onScroll}>
          {list}
        </nav>
      )}
      <div
        className={`settings-body${split ? ' settings-pane' : ''}`}
        key={(split ? view : !onMainList(view) && view) || 'main'}
        data-nav={(split ? pane?.dir : navDir) ?? undefined}
        onScroll={split ? onScroll : undefined}
      >
        {split && (
          <div className="settings-pane-head">
            {/* Opened from Theme, so it goes back there. */}
            {view === 'iconstyle' && (
              <button className="header-icon-btn" onClick={() => setPane({ view: 'theme', dir: 'pop' })} aria-label="Back to Theme">
                <ArrowLeft size={18} />
              </button>
            )}
            <h2 className="settings-pane-title">{SUB_VIEW_TITLES[view]}</h2>
          </div>
        )}
        {body}
      </div>
    </div>
  )
}

export function SettingsPill({ expanded, onToggle, subView, onColorCodingOpen, onRadarOpen, onUnitsOpen, onThemeOpen, onNotificationsOpen, onSubViewBack, ...bodyProps }) {
  let body
  if (subView === 'colorcoding') {
    body = <ColorCodingView settings={bodyProps.colorSettings} onChange={bodyProps.onColorSettingChange} onBack={onSubViewBack} />
  } else if (subView === 'theme') {
    body = <ThemeView {...themeViewProps(bodyProps)} onBack={onSubViewBack} />
  } else if (subView === 'units') {
    body = <UnitsView {...unitsViewProps(bodyProps)} onBack={onSubViewBack} />
  } else if (subView === 'radar') {
    body = <RadarSettingsView {...radarViewProps(bodyProps)} onBack={onSubViewBack} />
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
        rainLevel={bodyProps.notifyRainLevel}
        onRainLevelChange={bodyProps.onNotifyRainLevelChange}
        notifyAt={bodyProps.notifyAt}
        onNotifyAtChange={bodyProps.onNotifyAtChange}
        placeName={bodyProps.notifyPlaceName}
        quiet={bodyProps.notifyQuiet}
        onQuietChange={bodyProps.onNotifyQuietChange}
        onBack={onSubViewBack}
      />
    )
  } else {
    body = <SettingsBody {...bodyProps} onColorCodingOpen={onColorCodingOpen} onRadarOpen={onRadarOpen} onUnitsOpen={onUnitsOpen} onThemeOpen={onThemeOpen} onNotificationsOpen={onNotificationsOpen} />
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
