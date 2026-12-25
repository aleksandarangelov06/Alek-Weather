import { CalendarDays, Clock, LayoutGrid, Radar as RadarIcon, Tornado, Umbrella } from 'lucide-react'

const BLOCK_META = {
  storm:    { label: 'Storm Center',    Icon: Tornado },
  nowcast:  { label: 'Precipitation',   Icon: Umbrella },
  hourly:   { label: 'Hourly forecast', Icon: Clock },
  daily:    { label: 'Daily forecast',  Icon: CalendarDays },
  details:  { label: 'Details',         Icon: LayoutGrid },
  radar:    { label: 'Radar',           Icon: RadarIcon },
}

export const blockMeta = (id) => BLOCK_META[id] ?? { label: id, Icon: LayoutGrid }
