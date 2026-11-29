let holds = 0

export function lockScroll() {
  holds += 1
  if (holds === 1) document.documentElement.classList.add('scroll-lock')
  let released = false
  return () => {
    if (released) return
    released = true
    holds -= 1
    if (holds === 0) document.documentElement.classList.remove('scroll-lock')
  }
}
