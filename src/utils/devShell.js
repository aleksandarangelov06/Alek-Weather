import { DEV_DEVICE } from './device'
import { IS_ANDROID_APP, SELF_UPDATES } from './version'

// npm run dev with ?device=: stand-ins for the Android app's bridges, so the settings only
// the app has can be tried on a computer. They answer like a phone would, but nothing is
// posted, installed or changed outside the page. None of this is in a real build.
const DEV_SHELL = import.meta.env.DEV && !!DEV_DEVICE

/** Whether to show the settings only the Android app has. */
export const SHOW_APP_SETTINGS = IS_ANDROID_APP || DEV_SHELL
/** Likewise for App updates, which the Play build leaves out. */
export const SHOW_UPDATE_SETTINGS = SELF_UPDATES || DEV_SHELL

if (DEV_SHELL) {
  const log = (what) => console.info(`[dev] ${what}`)
  const send = (name, detail) => window.dispatchEvent(new CustomEvent(name, { detail }))

  window.AndroidNotify ??= {
    permission: () => 'granted',
    requestPermission: () => {},
    openSettings: () => log('would open system notification settings'),
    widgetsHeldBack: () => true,
    openAppInfo: () => log('would open the app info page'),
    openSound: (kind) => log(`would open the system sound setting for ${kind}`),
    testSound: (kind) => { log(`would send a test notification for ${kind}`); return kind === 'tomorrow' ? 'silent' : 'ok' },
    syncSettings: () => {},
    takeOpen: () => '',
  }

  let icon = 'sky'
  window.AndroidIcon ??= {
    current: () => icon,
    set: (id) => { icon = id; log(`would change the app icon to ${id}`); return true },
  }

  window.AndroidTheme ??= { systemSeed: () => '#7a5c99' }

  // Check finds an update; Update runs the progress through, and the next check is current.
  let auto = true
  let updated = false
  window.AndroidUpdate ??= {
    isAuto: () => auto,
    setAuto: (on) => { auto = on },
    canInstallSilently: () => true,
    check: () => setTimeout(() => send('alekupdate', { status: updated ? 'current' : 'available', latest: '9.9', url: 'dev' }), 800),
    install: () => {
      let pct = 0
      const timer = setInterval(() => {
        pct += 10
        send('alekupdateprogress', pct)
        if (pct < 100) return
        clearInterval(timer)
        updated = true
        send('alekupdate', { status: 'current', latest: '9.9' })
      }, 200)
    },
  }
}
