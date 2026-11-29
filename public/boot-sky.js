(function () {
  var root = document.documentElement
  var bridge = window.AndroidBoot
  var native = false
  try { native = !!(bridge && bridge.active()) } catch { /* an older APK */ }
  if (native) root.setAttribute('data-native-boot', '')

  try {
    if (window.localStorage.getItem('alek-weather-icon-set') === 'line') root.setAttribute('data-icon-set', 'line')
  } catch { /* storage unavailable: the colour glyphs, the default */ }

  function look() {
    var now = { theme: '', sky: null }
    try {
      var store = window.localStorage
      now.theme = store.getItem('alek-weather-theme') || ''
      var city = JSON.parse(store.getItem('alek-weather-home') || 'null')
      if (!city) city = (JSON.parse(store.getItem('alek-weather-saved') || 'null') || [])[0]
      if (!city) return now
      var sky = JSON.parse(store.getItem('alek-weather-boot-sky') || 'null')
      if (!sky || typeof sky.bg !== 'string' || sky.bg.indexOf('gradient(') < 0) return now
      if (!sky.at || Math.abs(sky.at[0] - city.latitude) > 0.01 || Math.abs(sky.at[1] - city.longitude) > 0.01) return now
      now.sky = sky.bg
    } catch { /* storage unavailable or unreadable: the plain background */ }
    return now
  }

  window.alekBootLook = function () {
    var now = look()
    try { if (bridge) bridge.look(now.theme, now.sky || '') } catch { /* an older APK */ }
    return now
  }

  var now = native ? window.alekBootLook() : look()
  if (now.sky) {
    root.style.setProperty('--boot-sky', now.sky)
    root.setAttribute('data-boot-sky', '')
  }
})()
