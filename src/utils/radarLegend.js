// The radar's rain key, light to heavy: RainViewer's colors, which every radar is painted in.
export const RADAR_LEGEND = ['#43a4c3', '#326985', '#ffd900', '#ff3300', '#d193c9']

// The same colors run together, so the dark blue reads as a step between the light blue and yellow.
export const RADAR_RAMP = `linear-gradient(90deg, ${RADAR_LEGEND.join(', ')})`
