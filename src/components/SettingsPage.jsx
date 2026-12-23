import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { ArrowLeft, ChevronRight, ChevronDown, X } from 'lucide-react'
import { SHOW_APP_SETTINGS, SHOW_UPDATE_SETTINGS } from '../utils/devShell'
import { APP_VERSION_LABEL, ANDROID_VERSION_LABEL } from '../utils/version'
import { UNIT_GROUP_KEYS, UNIT_SYSTEMS } from '../utils/units'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { armPageTransition } from '../utils/pageTransition'
import { StudioMark } from './settings/StudioMark'
import { SettingRow, SegmentedControl, Toggle } from './settings/controls'
import {
  ApkSection, InstallSection, ClearStorageSection, AboutSection, UpdateSection,
} from './settings/sections'
import {
  NotificationsView, NotifyLabel, DetailTilesView, ColorCodingView, WeatherEffectsView, ThemeView, UnitsView,
  RadarSettingsView, AccuracySettingsView,
} from './settings/subViews'
import { WebSettings } from './settings/WebSettings'
import {
  isMobileDevice, OPEN_TO_OPTIONS, openToDesc, themeViewProps, unitsViewProps, radarViewProps,
  accuracyViewProps, SUB_VIEW_TITLES,
} from './settings/settingsData'

// Wide enough for the list of settings with the open one beside it.
const SPLIT_MQ = '(min-width: 760px)'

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
function SettingsBody({ split = false, current = null, onHelpOpen, darkMode, onDarkModeChange, unit, onUnitChange, onUnitGroupChange, nowcastMode, onNowcastModeChange, onColorCodingOpen, onRadarOpen, onWeatherEffectsOpen, onUnitsOpen, onThemeOpen, onNotificationsOpen, onDetailTilesOpen, onEditLayout, platformTheme, weatherAnimations, onWeatherAnimationsChange, haptics, onHapticsChange, installPrompt, onInstall, openTo, openToPlaceName, onOpenToChange, onSecret }) {
  const changeUnitSystem = (value) => {
    onUnitChange(value)
    for (const group of UNIT_GROUP_KEYS) onUnitGroupChange(group, UNIT_SYSTEMS[value][group])
  }
  return (
    <>
      <div className="settings-group-label">Appearance</div>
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
        {/* A link to the Color Coding page, where it is switched on and off. */}
        <LinkRow label="Color Coding" current={current === 'colorcoding'} onOpen={onColorCodingOpen} />
        {isMobileDevice() ? (
          <LinkRow label="Weather Effects" current={current === 'effects'} onOpen={onWeatherEffectsOpen} />
        ) : (
          <div className="settings-row">
            <div className="settings-row-label">Weather Effects</div>
            <div className="settings-row-controls">
              <Toggle id="toggle-weather-anim" checked={weatherAnimations} onChange={onWeatherAnimationsChange} />
            </div>
          </div>
        )}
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
        )}
      </div>

      <div className="settings-group-label">Tiles</div>
      <div className="card settings-card">
        {/* Closes Settings: the cards are moved on the forecast itself. */}
        {onEditLayout && platformTheme !== 'web' && <LinkRow label="Forecast layout" onOpen={onEditLayout} />}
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
        <LinkRow label="Radar" current={current === 'radar'} onOpen={onRadarOpen} />
        {/* The Web style lays Details out as its own page, with no tiles to order. */}
        {onDetailTilesOpen && platformTheme !== 'web' && (
          <LinkRow label="Details" current={current === 'detailtiles'} onOpen={onDetailTilesOpen} />
        )}
      </div>

      {openTo && (
        <>
          <div className="settings-group-label">Places</div>
          <div className="card settings-card">
            <SettingRow label={<NotifyLabel desc={openToPlaceName ?? 'No saved places yet'}>Open to</NotifyLabel>}>
              <SegmentedControl value={openTo} onChange={onOpenToChange} options={OPEN_TO_OPTIONS} />
            </SettingRow>
            <p className="notify-hint">{openToDesc(openTo)}</p>
          </div>
        </>
      )}

      {SHOW_APP_SETTINGS && (
        <>
          <div className="settings-group-label">Notifications</div>
          <div className="card settings-card">
            <LinkRow label="Notifications" current={current === 'notifications'} onOpen={onNotificationsOpen} />
          </div>
        </>
      )}

      <div className="settings-group-label">Other</div>
      {SHOW_APP_SETTINGS && (
        <div className="card settings-card">
          <SettingRow label="Haptics">
            <Toggle id="toggle-haptics" checked={haptics} onChange={onHapticsChange} />
          </SettingRow>
        </div>
      )}
      {SHOW_UPDATE_SETTINGS && <UpdateSection />}
      <ApkSection />
      <InstallSection installPrompt={installPrompt} onInstall={onInstall} />
      <ClearStorageSection />
      <AboutSection onHelpOpen={onHelpOpen} />

      <div className="settings-footer">
        <p className="settings-version">Version {APP_VERSION_LABEL}</p>
        {SHOW_APP_SETTINGS && <p className="settings-version">Android {ANDROID_VERSION_LABEL}</p>}
        <StudioMark className="settings-studio" onSecret={onSecret} />
      </div>
    </>
  )
}

export function SettingsPage({ onBack, onDismiss, inline, page, modal, closing, subView, onColorCodingOpen, onRadarOpen, onAccuracyOpen, onWeatherEffectsOpen, onUnitsOpen, onThemeOpen, onNotificationsOpen, onDetailTilesOpen, onSubViewBack, ...bodyProps }) {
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
  const view = split ? pane?.view ?? subView ?? 'theme' : subView
  const opener = (id, open) => (split ? () => setPane({ view: id, dir: 'push' }) : open)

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
    if (!(split ? pane : navDir) || !el) return
    el.classList.add('scrolling')
    clearTimeout(scrollTimer.current)
    scrollTimer.current = setTimeout(() => el.classList.remove('scrolling'), 520)
  }, [view]) // eslint-disable-line react-hooks/exhaustive-deps

  const list = (
    <SettingsBody
      {...bodyProps}
      split={split}
      current={split ? (view === 'accuracy' ? 'radar' : view) : null}
      onColorCodingOpen={opener('colorcoding', onColorCodingOpen)}
      onRadarOpen={opener('radar', onRadarOpen)}
      onWeatherEffectsOpen={opener('effects', onWeatherEffectsOpen)}
      onUnitsOpen={opener('units', onUnitsOpen)}
      onThemeOpen={opener('theme', onThemeOpen)}
      onNotificationsOpen={opener('notifications', onNotificationsOpen)}
      onDetailTilesOpen={onDetailTilesOpen && opener('detailtiles', onDetailTilesOpen)}
    />
  )

  let body
  if (view === 'detailtiles') {
    body = (
      <DetailTilesView
        order={bodyProps.detailTileOrder}
        hidden={bodyProps.detailTilesHidden}
        onChange={bodyProps.onDetailTileOrderChange}
        onHiddenChange={bodyProps.onDetailTilesHiddenChange}
      />
    )
  } else if (view === 'colorcoding') {
    body = <ColorCodingView settings={bodyProps.colorSettings} onChange={bodyProps.onColorSettingChange} />
  } else if (view === 'theme') {
    body = <ThemeView {...themeViewProps(bodyProps)} onPeekChange={setPeeking} />
  } else if (view === 'units') {
    body = <UnitsView {...unitsViewProps(bodyProps)} />
  } else if (view === 'radar') {
    body = <RadarSettingsView {...radarViewProps(bodyProps)} radarEnhanced={bodyProps.radarEnhanced} onAccuracyOpen={opener('accuracy', onAccuracyOpen)} />
  } else if (view === 'accuracy') {
    body = <AccuracySettingsView {...accuracyViewProps(bodyProps)} />
  } else if (view === 'effects') {
    body = (
      <WeatherEffectsView
        weatherAnimations={bodyProps.weatherAnimations}
        onWeatherAnimationsChange={bodyProps.onWeatherAnimationsChange}
        gyroscope={bodyProps.gyroscope}
        onGyroscopeChange={bodyProps.onGyroscopeChange}
      />
    )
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
  } else {
    body = list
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
        <span className="settings-page-title">{(!split && SUB_VIEW_TITLES[subView]) || 'Settings'}</span>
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
        key={view ?? 'main'}
        data-nav={(split ? pane?.dir : navDir) ?? undefined}
        onScroll={split ? onScroll : undefined}
      >
        {split && (
          <div className="settings-pane-head">
            {view === 'accuracy' && (
              <button className="settings-pane-back" onClick={() => setPane({ view: 'radar', dir: 'pop' })} aria-label="Back to Radar">
                <ArrowLeft size={20} />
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

export function SettingsPill({ expanded, onToggle, subView, onColorCodingOpen, onRadarOpen, onAccuracyOpen, onWeatherEffectsOpen, onUnitsOpen, onThemeOpen, onNotificationsOpen, onSubViewBack, ...bodyProps }) {
  let body
  if (subView === 'colorcoding') {
    body = <ColorCodingView settings={bodyProps.colorSettings} onChange={bodyProps.onColorSettingChange} onBack={onSubViewBack} />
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
    body = <SettingsBody {...bodyProps} onColorCodingOpen={onColorCodingOpen} onRadarOpen={onRadarOpen} onWeatherEffectsOpen={onWeatherEffectsOpen} onUnitsOpen={onUnitsOpen} onThemeOpen={onThemeOpen} onNotificationsOpen={onNotificationsOpen} />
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
