import { execFileSync } from 'node:child_process'
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

// Says which build of the app this is, as `virtual:build-stamp`: { at, commit, edited, local }.
// Made by itself, so it can't be forgotten. A build is dated when it is made; the dev server,
// by the last change to the code.
const ID = 'virtual:build-stamp'
const RESOLVED = `\0${ID}`

function git(...args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

const lastChange = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .reduce((latest, f) => Math.max(latest, statSync(join(f.parentPath, f.name)).mtimeMs), 0)

export function buildStamp() {
  let local = false
  return {
    name: 'build-stamp',
    configResolved(config) { local = config.command === 'serve' },
    resolveId: (id) => (id === ID ? RESOLVED : null),
    load(id) {
      if (id !== RESOLVED) return null
      return `export default ${JSON.stringify({
        at: local ? lastChange('src') : Date.now(),
        commit: git('rev-parse', '--short=7', 'HEAD'),
        edited: git('status', '--porcelain', '--', 'src', 'public', 'package.json') !== '',
        local,
      })}`
    },
    // The next refresh gets a new stamp. Tabs already open are told theirs is behind.
    handleHotUpdate({ server }) {
      const mod = server.moduleGraph.getModuleById(RESOLVED)
      if (mod) server.moduleGraph.invalidateModule(mod)
      server.ws.send({ type: 'custom', event: 'build-stamp:changed' })
    },
  }
}
