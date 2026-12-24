import { CalendarDays, Clock, CloudSnow, LayoutGrid, Radar as RadarIcon, Sunrise, Tornado, Umbrella } from 'lucide-react'

const BLOCK_META = {
  today:    { label: 'Briefing',        Icon: Sunrise },
  storm:    { label: 'Storm Center',    Icon: Tornado },
  nowcast:  { label: 'Precipitation',   Icon: Umbrella },
  totals:   { label: 'Rain & snow',     Icon: CloudSnow },
  hourly:   { label: 'Hourly forecast', Icon: Clock },
  daily:    { label: 'Daily forecast',  Icon: CalendarDays },
  details:  { label: 'Details',         Icon: LayoutGrid },
  radar:    { label: 'Radar',           Icon: RadarIcon },
}

export const blockMeta = (id) => BLOCK_META[id] ?? { label: id, Icon: LayoutGrid }
