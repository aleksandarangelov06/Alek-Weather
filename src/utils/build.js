import stamp from 'virtual:build-stamp'
import { APP_VERSION } from './version'

const two = (n) => String(n).padStart(2, '0')

/** "4.1.6 · 2026-12-27 17:02:11 · 14d33f3+ · Local", in this device's time. The + is for changes
    that aren't in that commit, and Local for the dev server, not the published site. */
export function buildLabel({ at, commit, edited, local }, version = APP_VERSION) {
  const d = new Date(at)
  const day = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
  const time = `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`
  return [version, `${day} ${time}`, commit && `${commit}${edited ? '+' : ''}`, local && 'Local'].filter(Boolean).join(' · ')
}

export const BUILD_LABEL = buildLabel(stamp)
