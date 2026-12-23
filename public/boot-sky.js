// Runs before the first paint: dresses the launch screen (index.html's #boot, and the APK's
// native one) in the weather saved for the place the app opens to (src/utils/bootWeather.js).
(function () {
  var root = document.documentElement
  var bridge = window.AndroidBoot
  var native = false
  try { native = !!(bridge && bridge.active()) } catch { /* an older APK */ }
  if (native) root.setAttribute('data-native-boot', '')

  try {
    if (window.localStorage.getItem('alek-weather-icon-set') === 'line') root.setAttribute('data-icon-set', 'line')
  } catch { /* storage unavailable: the colour glyphs, the default */ }

  function read(key) {
    try { return JSON.parse(window.localStorage.getItem(key) || 'null') } catch { return null }
  }

  // A link to some other place doesn't open in this one's weather.
  function linkedElsewhere(plan) {
    var q = new URLSearchParams(window.location.search)
    if (!q.has('lat') || !q.has('lon')) return false
    return Math.abs(q.get('lat') - plan.at[0]) > 0.01 || Math.abs(q.get('lon') - plan.at[1]) > 0.01
  }

  // The hour the launch falls in; null once the plan has run out. Same rule as BootLook.kt.
  function slotNow(plan) {
    var now = Date.now()
    var found = null
    if (!plan.slots || !(now < plan.until)) return null
    for (var i = 0; i < plan.slots.length; i++) if (plan.slots[i].from <= now) found = plan.slots[i]
    return found
  }

  function paint() {
    root.removeAttribute('data-boot-sky')
    root.removeAttribute('data-boot-now')
    root.removeAttribute('data-boot-name')
    var plan = read('alek-weather-boot')
    if (!plan || !plan.at || linkedElsewhere(plan)) return
    if (plan.name) {
      root.style.setProperty('--boot-name', JSON.stringify(plan.name))
      root.setAttribute('data-boot-name', '')
    }
    var slot = slotNow(plan)
    if (!slot) return
    if (slot.sky) {
      root.style.setProperty('--boot-sky', slot.sky)
      root.setAttribute('data-boot-sky', '')
    }
    var art = native ? null : (read('alek-weather-boot-icons') || {})[slot.icon]
    if (art) root.style.setProperty('--boot-now', 'url("' + art + '")')
    if (native || art) root.setAttribute('data-boot-now', slot.icon)
  }

  /** Hands the native launch screen the saved look, for this launch and the next. */
  window.alekBootLook = function () {
    try {
      if (bridge) bridge.look(window.localStorage.getItem('alek-weather-theme') || '', window.localStorage.getItem('alek-weather-boot') || '')
    } catch { /* an older APK, or storage unavailable */ }
  }
  window.alekBootPaint = paint

  if (native) window.alekBootLook()
  paint()
})()
