import { useCallback } from 'react'
import { usePersistentSetting, onByDefault } from './usePersistentSetting'
import { RADAR_ENHANCED_KEY, RADAR_SENSITIVITY, RADAR_SENSITIVITY_KEY } from './useRadarPrecip'

// Settings > Radar: the timeline, the source, and Enhanced accuracy with its sensitivity.

const RADAR_MODE_KEY = 'alek-weather-radar-mode' // 'combined' | 'split'
const RADAR_SOURCE_KEY = 'alek-weather-radar-source' // 'rainviewer' | 'auto' | 'mrms' | 'nexrad'
const RADAR_SOURCES = ['rainviewer', 'auto', 'mrms', 'nexrad']

/** `reapplyRadar` (from useWeather) runs the radar verdict again after a sensitivity change. */
export function useRadarSettings(reapplyRadar) {
  const [radarEnhanced, changeRadarEnhanced] = usePersistentSetting(RADAR_ENHANCED_KEY, onByDefault)
  // Combined unless split was picked in Settings.
  const [radarMode, changeRadarMode] = usePersistentSetting(RADAR_MODE_KEY, (saved) => (saved === 'split' ? 'split' : 'combined'))
  const [radarSource, changeRadarSource] = usePersistentSetting(RADAR_SOURCE_KEY, (saved) => (RADAR_SOURCES.includes(saved) ? saved : 'auto'))
  const [radarSensitivity, storeRadarSensitivity] = usePersistentSetting(
    RADAR_SENSITIVITY_KEY, (saved) => (Object.hasOwn(RADAR_SENSITIVITY, saved ?? '') ? saved : 'balanced'))
  // Stored first, so the radar verdict run again reads the new level.
  const changeRadarSensitivity = useCallback((next) => {
    storeRadarSensitivity(next)
    reapplyRadar()
  }, [storeRadarSensitivity, reapplyRadar])

  return {
    radarEnhanced, changeRadarEnhanced,
    radarMode, changeRadarMode,
    radarSource, changeRadarSource,
    radarSensitivity, changeRadarSensitivity,
  }
}
