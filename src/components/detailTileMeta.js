import { CloudLightning, CloudRain, Droplets, Eye, Flower2, Gauge, History, LayoutGrid, Leaf, Sun, SunMoon, Wind } from 'lucide-react'

// Each Details tile's name and icon, for the list in Settings > Tiles > Details.
const TILE_META = {
  precip:     { label: 'Precipitation', Icon: CloudRain },
  storm:      { label: 'Storms',        Icon: CloudLightning },
  humidity:   { label: 'Humidity',      Icon: Droplets },
  wind:       { label: 'Wind',          Icon: Wind },
  pressure:   { label: 'Pressure',      Icon: Gauge },
  visibility: { label: 'Visibility',    Icon: Eye },
  sun:        { label: 'Sun & Moon',    Icon: SunMoon },
  uv:         { label: 'UV Index',      Icon: Sun },
  aqi:        { label: 'Air Quality',   Icon: Leaf },
  // Open-Meteo publishes pollen for Europe only; elsewhere the tile stays off the card.
  pollen:     { label: 'Pollen (Europe)', Icon: Flower2 },
  averages:   { label: 'Averages',      Icon: History },
}

export const tileMeta = (id) => TILE_META[id] ?? { label: id, Icon: LayoutGrid }
