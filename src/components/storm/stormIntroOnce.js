// The Storm Center's opening plays once each time the app is started. On desktop the page can
// also open by itself for a storm under way: that isn't someone opening it, so it's left out,
// and `asked` says when it was.
let played = false
let asked = false

export const askStormIntro = () => { asked = true }
export const stormIntroPlayed = () => { played = true }

export function stormIntroDue({ animate, needsAsk = false }) {
  return animate && !played && (asked || !needsAsk) && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
