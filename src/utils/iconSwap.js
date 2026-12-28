// How one weather icon becomes another. The new one is there underneath while the old one fades
// off it, so nothing blinks: from heavy rain to light, the cloud stays and only its color and
// drops change.

export const SWAP_MS = 380

const SAME_CLOUD = new Set(['fog', 'rain', 'rainLight', 'rainHeavy', 'rainSteady', 'freezing', 'drizzle', 'mix', 'sleet', 'blizzard', 'snow', 'snowLight', 'snowHeavy', 'storm', 'stormStrong', 'hail'])

/** Whether two icons share the big cloud in the same place. */
export const sharesCloud = (a, b) => SAME_CLOUD.has(a) && SAME_CLOUD.has(b)
