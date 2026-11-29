export function armPageTransition(el) {
  if (!el) return () => {}
  el.classList.add('pt-arming')
  let second = 0
  const first = requestAnimationFrame(() => {
    second = requestAnimationFrame(() => el.classList.remove('pt-arming'))
  })
  return () => {
    cancelAnimationFrame(first)
    cancelAnimationFrame(second)
    el.classList.remove('pt-arming')
  }
}
