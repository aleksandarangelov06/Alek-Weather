import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { ArrowLeft, ChevronRight, ChevronDown, X } from 'lucide-react'
import { APP_VERSION_LABEL, ANDROID_VERSION_LABEL, IS_ANDROID_APP, SELF_UPDATES } from '../utils/version'
import { UNIT_GROUP_KEYS, UNIT_SYSTEMS } from '../utils/units'
import { armPageTransition } from '../utils/pageTransition'
import { StudioMark } from './settings/StudioMark'
import { SettingRow, SegmentedControl, Toggle } from './settings/controls'
import {
  ApkSection, InstallSection, ClearStorageSection, AboutSection, UpdateSection,
} from './settings/sections'
import {
  NotificationsView, DetailTilesView, ColorCodingView, WeatherEffectsView, ThemeView, UnitsView,
  RadarSettingsView, AccuracySettingsView,
} from './settings/subViews'
import { WebSettings } from './settings/WebSettings'
import {
  isMobileDevice, OPEN_TO_OPTIONS, openToDesc, themeViewProps, unitsViewProps, radarViewProps,
  accuracyViewProps, SUB_VIEW_TITLES,
} from './settings/settingsData'

function SettingsBody({ onHelpOpen, darkMode, onDarkModeChange, unit, onUnitChange, onUnitGroupChange, nowcastMode, onNowcastModeChange, onColorCodingOpen, onRadarOpen, onWeatherEffectsOpen, onUnitsOpen, onThemeOpen, onNotificationsOpen, onDetailTilesOpen, platformTheme, weatherAnimations, onWeatherAnimationsChange, haptics, onHapticsChange, installPrompt, onInstall, openTo, onOpenToChange, onSecret }) {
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
      {SELF_UPDATES && <UpdateSection />}
      <ApkSection />
      <InstallSection installPrompt={installPrompt} onInstall={onInstall} />
      <ClearStorageSection />
      <AboutSection onHelpOpen={onHelpOpen} />

      <div className="settings-footer">
        <p className="settings-version">Version {APP_VERSION_LABEL}</p>
        {IS_ANDROID_APP && <p className="settings-version">Android {ANDROID_VERSION_LABEL}</p>}
        <StudioMark className="settings-studio" onSecret={onSecret} />
      </div>
    </>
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
