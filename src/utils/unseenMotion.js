// Holds the weather icons' animations while nobody can see them: each frame of theirs costs a
// restyle and a repaint, hidden or not. Let go, they are where they would have been by then,
// so copies of one icon stay in step and nothing looks as if it had stopped.

const isStyled = (a) => a.playState === 'running' && a.startTime != null && !!a.animationName && !!a.effect?.target
const isIcons = (a) => isStyled(a) && !!a.effect.target.closest?.('.weather-icon')
const isEndless = (a) => isStyled(a) && a.effect.getComputedTiming?.().iterations === Infinity

/** Holds those of `anims` that move an icon, or `which` picks. Returns what lets them go again. */
export function holdIcons(anims, which = isIcons) {
  const held = anims.filter(which).map((anim) => ({ anim, startTime: anim.startTime }))
  held.forEach(({ anim }) => anim.pause())
  return () => {
    for (const { anim, startTime } of held.splice(0)) {
      // One whose icon has gone meanwhile is left alone.
      if (anim.playState === 'paused' && anim.effect?.target?.isConnected) anim.startTime = startTime
    }
  }
}

/** Holds the icons of everything `page` covers, and whatever else there never ends. */
export const holdBehind = (page) => holdIcons(document.getAnimations?.() ?? [],
  (a) => (isIcons(a) || isEndless(a)) && !page.contains(a.effect.target))

/**
 * `show(false)` holds the icons in `el`, `show(true)` lets them go. Either can be repeated:
 * holding again takes in an icon that has come since.
 */
export function iconHolder(el) {
  let releases = []
  return (shown) => {
    if (shown) { releases.forEach((release) => release()); releases = [] }
    else if (el?.getAnimations) {
      const anims = el.getAnimations({ subtree: true }).filter(isIcons)
      if (anims.length) releases.push(holdIcons(anims))
    }
  }
}
