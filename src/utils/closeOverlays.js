// Every page opened over the forecast has a history entry with an `overlay` in its state, and
// closes itself on the step back out of it.
const MAX_STEPS = 10
const STEP_MS = 400 // the most to wait for one step back

const overlayUp = () => !!history.state?.overlay

// Android can bring an old address back with the app, from a page that is no longer open.
if (typeof history !== 'undefined' && overlayUp()) history.replaceState(null, '')

function stepBack() {
  return new Promise((resolve) => {
    let timer = 0
    const done = (stepped) => {
      clearTimeout(timer)
      window.removeEventListener('popstate', onPop)
      // Once the page has seen the step too.
      setTimeout(() => resolve(stepped), 0)
    }
    const onPop = () => done(true)
    window.addEventListener('popstate', onPop)
    timer = setTimeout(() => done(false), STEP_MS)
    history.back()
  })
}

/** Closes whatever is open over the forecast, one page at a time, and resolves once it's all shut. */
export async function closeOverlays() {
  for (let i = 0; i < MAX_STEPS && overlayUp(); i++) {
    if (!(await stepBack())) return
  }
}
