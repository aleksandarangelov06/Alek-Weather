export function deadline(ms, parent) {
  const timeout = AbortSignal.timeout(ms)
  if (!parent) return timeout
  return typeof AbortSignal.any === 'function' ? AbortSignal.any([parent, timeout]) : timeout
}

export function fetchWithin(url, ms, init = {}) {
  return fetch(url, { ...init, signal: deadline(ms, init.signal) })
}
