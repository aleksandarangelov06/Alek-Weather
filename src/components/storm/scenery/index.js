import { city } from './city'
import { coast } from './coast'
import { mountains } from './mountains'
import { windFarm } from './windFarm'

const SCENES = { city, coast, mountains, wind: windFarm }

/** The things standing in the scene for a kind of place (utils/stormPlace.js). */
export const makeScenery = (place, wide) => (SCENES[place.kind] ?? windFarm)({ wide, palms: place.palms })
