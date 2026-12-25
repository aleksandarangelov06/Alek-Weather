const FOUND_MS = 1800
const rowNamed = (root, name) => {
  const labels = [...root.querySelectorAll('.settings-row-label, .ws-row-label')]
  // A label can carry a line under its name, so the start of it will do.
  const label = labels.find((l) => l.textContent.trim() === name) ?? labels.find((l) => l.textContent.trim().startsWith(name))
  return label?.closest('.settings-row, .ws-row')
}

/** Brings a setting's row into view and lights it up for a moment. Returns the undo. */
export function pointAtSetting(root, { label, row, fold }) {
  let lit = null
  const light = () => {
    lit = rowNamed(root, row ?? label)
    if (!lit) return
    lit.scrollIntoView({ block: 'center' })
    lit.classList.add('settings-row--found')
  }
  const folded = fold && rowNamed(root, fold)
  if (folded?.getAttribute('aria-expanded') === 'false') folded.click()
  // After the fold's rows are drawn.
  const start = setTimeout(light, 60)
  const end = setTimeout(() => lit?.classList.remove('settings-row--found'), FOUND_MS)
  return () => {
    clearTimeout(start)
    clearTimeout(end)
    lit?.classList.remove('settings-row--found')
  }
}
