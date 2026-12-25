import { CloudLightning, CloudRain, Droplets, Eye, Footprints, Gauge, History, LayoutGrid, Leaf, Shirt, Sun, SunMoon, Wind } from 'lucide-react'

// Each Details tile's name and icon, for the list in Settings > Detail tiles. `note` marks
// the ones the card leaves out when a place has no data for them.
const TILE_META = {
  wear:       { label: 'Clothing',      Icon: Shirt },
  activities: { label: 'Activities',    Icon: Footprints },
  precip:     { label: 'Precipitation', Icon: CloudRain },
  storm:      { label: 'Storms',        Icon: CloudLightning, note: 'When available' },
  humidity:   { label: 'Humidity',      Icon: Droplets },
  wind:       { label: 'Wind',          Icon: Wind },
  pressure:   { label: 'Pressure',      Icon: Gauge },
  visibility: { label: 'Visibility',    Icon: Eye },
  sun:        { label: 'Sun & Moon',    Icon: SunMoon },
  uv:         { label: 'UV Index',      Icon: Sun },
  aqi:        { label: 'Air Quality',   Icon: Leaf, note: 'When available' },
  averages:   { label: 'Averages',      Icon: History },
}

export const tileMeta = (id) => TILE_META[id] ?? { label: id, Icon: LayoutGrid }
