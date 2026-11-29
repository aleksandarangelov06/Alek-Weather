import { CalendarDays, Clock, CloudSnow, Eye, LayoutGrid, Radar as RadarIcon, Sparkles, Umbrella } from 'lucide-react'

const BLOCK_META = {
  overview: { label: 'Weather insight', Icon: Sparkles },
  today:    { label: 'At a glance',     Icon: Eye },
  nowcast:  { label: 'Precipitation',   Icon: Umbrella },
  totals:   { label: 'Rain & snow',     Icon: CloudSnow },
  hourly:   { label: 'Hourly forecast', Icon: Clock },
  daily:    { label: '7-day forecast',  Icon: CalendarDays },
  details:  { label: 'Details',         Icon: LayoutGrid },
  radar:    { label: 'Radar',           Icon: RadarIcon },
}

export const blockMeta = (id) => BLOCK_META[id] ?? { label: id, Icon: LayoutGrid }
