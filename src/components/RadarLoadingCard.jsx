import { Play } from 'lucide-react'
import { RadarBackdrop } from './RadarBackdrop'
import { RadarKey } from './RadarKey'
import { RadarRing } from './RadarRing'
import { inMrmsDomain } from '../utils/mrms'

const isDesktop = () => document.documentElement.dataset.shell === 'desktop'

function PlayLoading({ size, loading = true }) {
  return (
    <div className="radar-play">
      <button className="radar-play-circle" disabled aria-label="Play"><Play size={size} /></button>
      <RadarRing on={loading} />
    </div>
  )
}

function Rail({ past, wide = false }) {
  return (
    <div className={`radar-tick-track radar-tick-track--rail${wide ? ' radar-tick-track--wide' : ''}`} aria-hidden="true">
      <div className="radar-scrub" style={{ '--scrub-pos': `${past - 2}%`, '--scrub-fc': `${past}%` }}>
        <div className="radar-scrub-rail" />
        {past < 100 && <div className="radar-scrub-forecast" />}
        <div className="radar-scrub-fill" />
        <div className="radar-scrub-thumb" />
      </div>
    </div>
  )
}

// The full-size radar before its first frames: its controls, with the ring round the play
// button. `loading` is false once there turn out to be no frames to wait for.
export function RadarLoadingFill({ loading = true }) {
  return (
    <div className="card radar-card radar-fill radar-card--loading" aria-busy={loading}>
      <div className="radar-map-wrap">
        <div className="radar-map" />
        {!isDesktop() && <RadarBackdrop />}
      </div>
      <div className="radar-controls">
        <div className="radar-main-row radar-main-row--dock">
          <PlayLoading size={20} loading={loading} />
          <div className="radar-time-block">
            <div className="radar-big-time" aria-hidden="true">--:--</div>
            <div className="radar-time-sub">
              <span className="radar-time-src" role="status">{loading ? 'Loading radar' : 'No radar available'}</span>
            </div>
          </div>
          <RadarKey className="radar-legend--dock" />
        </div>
        <Rail past={40} wide />
      </div>
    </div>
  )
}

// The radar card before its radar is in: everything the loaded card has, in the same places
// and sizes, so nothing pops in or moves when it takes over. Shown while the radar's code
// loads (WeatherRadarLazy) and then while its frames do (WeatherRadar).
export function RadarLoadingCard({ location, onOpen = null }) {
  const homeCard = !!onOpen // as in WeatherRadar: the legend sits by the play button
  const us = inMrmsDomain(location.latitude, location.longitude)
  // A best guess at how much of the timeline will be forecast.
  const past = us ? 40 : 100
  return (
    <div className="card radar-card radar-card--loading" aria-busy="true">
      <div className="radar-header">
        <span className="section-label" style={{ margin: 0 }}>Radar</span>
      </div>
      <div className="radar-map-stage">
        <div className="radar-map-wrap">
          <div className="radar-map" />
          {!isDesktop() && <RadarBackdrop />}
          <div className="radar-nearby">
            <span className="radar-nearby-text" role="status">Loading radar</span>
          </div>
        </div>
      </div>
      <div className="radar-controls">
        <div className="radar-main-row">
          <div className="radar-time-stack" aria-hidden="true">
            <div className="radar-big-time">--:--</div>
            <span className="radar-time-kind">{'\u00a0'}</span>
          </div>
          {homeCard && <RadarKey className="radar-legend--home" />}
          <div className="radar-row-actions">
            <PlayLoading size={22} />
          </div>
        </div>
        <Rail past={past} />
        {!homeCard && (
          <>
            <RadarKey />
            <p className="radar-source" aria-hidden="true">{'\u00a0'}</p>
            {/* The last line holds the one that names the radar. */}
          </>
        )}
      </div>
    </div>
  )
}
