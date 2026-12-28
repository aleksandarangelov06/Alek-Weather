import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/space-grotesk/wght.css'
import './index.css'
import App from './App.jsx'
import { ErrorBoundary } from './components/ErrorBoundary.jsx'
import { installPredictiveBack } from './utils/predictiveBack.js'
import { watchOpeners } from './utils/growPage.js'
import { IS_ANDROID_APP } from './utils/version.js'
import { initialPlatformTheme } from './utils/platformTheme.js'
import { loadWebShell } from './components/web/webShellChunk.js'
import { keepBootStage, rememberBootLook } from './utils/bootStage.js'
import { INITIAL_CITY } from './app/launch.js'
import { settleBootPlace } from './utils/bootWeather.js'
import { offerWebUpdate } from './utils/webUpdate.js'
import { installSampleForecast } from './utils/sampleForecast.js'

if (import.meta.env.DEV) {
  installSampleForecast()
  import('./utils/buildTag.js').then((m) => m.showBuildTag())
}

const opensInWeb = initialPlatformTheme() === 'web'
// Set before the first paint, so Default's type and colors don't flash in after the Android look.
if (initialPlatformTheme() === 'default') document.documentElement.setAttribute('data-style', 'default')
const webShellReady = opensInWeb ? loadWebShell().catch(() => {}) : null

document.documentElement.setAttribute('data-booting', '')

try {
  const theme = localStorage.getItem('alek-weather-theme')
  if (theme === 'on') document.documentElement.setAttribute('data-theme', 'dark')
  else if (theme === 'off') document.documentElement.setAttribute('data-theme', 'light')
} catch { /* storage unavailable: OS scheme it is */ }

keepBootStage()
settleBootPlace(INITIAL_CITY)
const boot = document.getElementById('boot')
if (boot) {
  if (opensInWeb || window.matchMedia('(hover: hover) and (pointer: fine)').matches) boot.remove()
  else document.documentElement.dataset.boot = 'cover'
}

installPredictiveBack()
watchOpeners()

if (IS_ANDROID_APP) {
  try {
    const inset = JSON.parse(window.AndroidBars?.insets?.() ?? 'null')
    if (inset) {
      const s = document.documentElement.style
      for (const side of ['top', 'right', 'bottom', 'left']) s.setProperty(`--android-inset-${side}`, `${inset[side] ?? 0}px`)
    }
  } catch { /* older APK without the getter: MainActivity's push covers it */ }
}

if (IS_ANDROID_APP) {
  const retire = async () => {
    try {
      const regs = await navigator.serviceWorker?.getRegistrations() ?? []
      await Promise.all(regs.map(r => r.unregister()))
      if (regs.length && 'caches' in window) {
        const keys = await caches.keys()
        await Promise.all(keys.map(k => caches.delete(k)))
      }
    } catch { /* nothing to retire */ }
  }
  setTimeout(retire, 3000)

  document.addEventListener('visibilitychange', () => { if (document.hidden) rememberBootLook() })
} else {
  // Dev only: ?update shows the "new version ready" pill without a deploy.
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('update')) {
    setTimeout(() => offerWebUpdate(() => window.location.reload()), 1500)
  }
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() { offerWebUpdate(updateSW) },
    onRegisteredSW(_swUrl, registration) {
      // Poll for a new version every hour so long-lived tabs/PWAs pick up deploys.
      if (registration) {
        setInterval(() => registration.update(), 60 * 60 * 1000)
      }
    },
  })
}

const fonts = document.createElement('link')
fonts.rel = 'stylesheet'
fonts.href = 'https://fonts.googleapis.com/css2?family=Google+Sans:wght@300;400;500;700&family=Inter:wght@300..700&display=swap'
document.head.appendChild(fonts)

const render = () => createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
if (webShellReady) webShellReady.then(render)
else render()
