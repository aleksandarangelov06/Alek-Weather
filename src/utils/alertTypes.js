// Counting the alerts on the map by type, apart from the map itself.

// NOAA's map service turns away a good query now and then, and answers the same one a
// moment later, so a failure is asked again before it counts.
export async function askAgain(ask, { tries = 3, waitMs = 600 } = {}) {
  for (let i = 1; ; i++) {
    try { return await ask() } catch (e) { if (i >= tries) throw e }
    await new Promise((resolve) => { setTimeout(resolve, waitMs * i) })
  }
}

// Warnings first, then watches, advisories and the rest.
const ALERT_RANK = [/warning$/i, /watch$/i, /advisory$/i]
export const alertRank = (name) => {
  const i = ALERT_RANK.findIndex((re) => re.test(name))
  return i < 0 ? ALERT_RANK.length : i
}

/** How many alerts of each type, from one row per alert: [{ name, n }], most serious first. */
export function countAlertTypes(rows) {
  const counts = new Map()
  for (const { prod_type: name } of rows) if (name) counts.set(name, (counts.get(name) ?? 0) + 1)
  return [...counts]
    .map(([name, n]) => ({ name, n }))
    .sort((a, b) => alertRank(a.name) - alertRank(b.name) || b.n - a.n || a.name.localeCompare(b.name))
}

// Alerts for boats rather than people on land. "Storm Warning" and "Storm Watch" are the NWS's
// names for 48-knot winds at sea; Winter, Tropical and the other storms are not these.
const MARINE = /^(storm (warning|watch)|gale |hurricane force wind |small craft |hazardous seas |heavy freezing spray |freezing spray |brisk wind |low water |special marine |marine )/i
export const isMarineAlert = (name) => MARINE.test(name)

/** Neither a warning nor a watch: advisories, statements and the like. */
export const isMinorAlert = (name) => alertRank(name) >= 2
