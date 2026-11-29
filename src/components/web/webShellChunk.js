let promise = null
let shell = null

export function loadWebShell() {
  promise ??= import('./WebShell')
    .then((m) => (shell = m))
    .catch((e) => { promise = null; throw e })
  return promise
}

export function loadedWebShell() {
  return shell
}
