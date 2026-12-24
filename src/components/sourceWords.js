import { AUTO_SOURCE, readingSource, sourceInfo } from '../utils/forecastSource'

function stationName(current) {
  const { station_name: name, station_id: id } = current
  if (!name) return id ? `station ${id}` : 'a nearby station'
  // The NWS puts the city first, even when the airport's own name has it too:
  // "Hartford, Hartford-Brainard Airport".
  const [city, ...rest] = name.split(', ')
  const own = rest.join(', ')
  return own.startsWith(city) ? own : name
}

/** The model a reading is from, by name, or null when that's Open-Meteo's own pick. */
export function modelName(current) {
  const id = readingSource({ current })
  return id === AUTO_SOURCE || current.source_missed ? null : sourceInfo(id).name
}

/** Where the weather now came from, in a line. `source` is liveWeatherSource's. */
export function conditionLine(source, current) {
  const model = modelName(current)
  switch (source) {
    case 'station':  return `Conditions observed at ${stationName(current)}`
    case 'warning':  return 'Conditions from an active NWS warning'
    case 'forecast': return 'Conditions from the NWS hourly forecast'
    case 'radar':    return 'Conditions from live radar'
    case 'nowcast':  return `Conditions from the ${model ? `${model}’s` : 'Open-Meteo'} nowcast`
    default:         return `Conditions from the ${model ?? 'Open-Meteo model'}`
  }
}
