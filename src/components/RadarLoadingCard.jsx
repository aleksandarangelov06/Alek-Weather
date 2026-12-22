import { Play } from 'lucide-react'
import { RadarBackdrop } from './RadarBackdrop'
import { RadarSweep } from './RadarSweep'
import { inMrmsDomain } from '../utils/mrms'
import { LEGEND_NEXRAD, LEGEND_NWS, LEGEND_RAINVIEWER } from '../utils/radarLegend'

// The radar card before its radar is in: everything the loaded card has, in the same places
// and sizes, so nothing pops in or moves when it takes over. Shown while the radar's code
// loads (WeatherRadarLazy) and then while its frames do (WeatherRadar).
export function RadarLoadingCard({ location, mode, source }) {
  const us = inMrmsDomain(location.latitude, location.longitude)
  // Best guesses at what will load: the key's colors, and how much of the timeline is forecast.
  const legend = !us || source === 'rainviewer' ? LEGEND_RAINVIEWER : source === 'mrms' ? LEGEND_NWS : LEGEND_NEXRAD
  const past = us && mode === 'combined' ? 60 : 100
  return (
    <div className="card radar-card radar-card--loading" aria-busy="true">
      <div className="radar-header">
        <span className="section-label" style={{ margin: 0 }}>RADAR</span>
      </div>
      <div className="radar-map-stage">
        <div className="radar-map-wrap">
          <div className="radar-map" />
          <RadarBackdrop />
          <RadarSweep />
          <div className="radar-nearby">
            <span className="radar-nearby-text" role="status">Loading radar</span>
          </div>
        </div>
      </div>
      <div className="radar-controls">
        <div className="radar-main-row">
          <div className="radar-big-time" aria-hidden="true">--:--</div>
          <div className="radar-row-actions">
            <button className="radar-play-circle" disabled aria-label="Play"><Play size={22} /></button>
          </div>
        </div>
        <div className="radar-tick-track radar-tick-track--rail" aria-hidden="true">
          <div className="radar-scrub" style={{ '--scrub-pos': `${past - 2}%`, '--scrub-fc': `${past}%` }}>
            <div className="radar-scrub-rail" />
            {past < 100 && <div className="radar-scrub-forecast" />}
            <div className="radar-scrub-fill" />
            <div className="radar-scrub-thumb" />
          </div>
        </div>
        <div className="radar-legend">
          <span className="radar-legend-lbl">Light</span>
          <div className="radar-legend-blocks">
            {legend.map((color) => <div key={color} className="radar-legend-block" style={{ background: color }} />)}
          </div>
          <span className="radar-legend-lbl">Heavy</span>
        </div>
        {/* Holds the line that names the radar. */}
        <p className="radar-source" aria-hidden="true">{'\u00a0'}</p>
      </div>
    </div>
  )
}
