(function () {
  var BEAT = 700      // ms each scene has the stage
  var POPPED = 210    // ms into its turn the pop has settled
  var LEAVING = 595   // ms into its turn it starts to go
  var GONE = 735      // ms into its turn it has gone (overlapping the next pop)
  var ROUNDS = 4
  var POP = 'cubic-bezier(0.34, 1.56, 0.64, 1)'
  var OUT = 'cubic-bezier(0.4, 0, 1, 1)'

  function shuffled(count) {
    var a = []
    for (var i = 0; i < count; i++) a.push(i)
    for (var j = count - 1; j > 0; j--) {
      var k = Math.floor(Math.random() * (j + 1))
      var t = a[j]; a[j] = a[k]; a[k] = t
    }
    return a
  }

  function swap(a, i, j) { var t = a[i]; a[i] = a[j]; a[j] = t }

  function sequence(count) {
    var seq = []
    for (var r = 0; r < ROUNDS; r++) {
      var round = shuffled(count)
      if (seq.length && round[0] === seq[seq.length - 1]) swap(round, 0, 1)
      seq = seq.concat(round)
    }
    var n = seq.length
    if (seq[n - 1] === seq[0]) swap(seq, n - 1, n - 2)
    return seq
  }

  function start(stage) {
    if (!stage || typeof stage.animate !== 'function') return false
    var slides = stage.querySelectorAll('.boot-slide')
    if (slides.length < 3) return false

    var still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    // Reduced motion: the same turns, as plain cross-fades.
    var frame = function (offset, opacity, scale, easing) {
      var f = { offset: offset, opacity: opacity, easing: easing || 'linear' }
      if (!still) f.transform = 'scale(' + scale + ')'
      return f
    }

    var seq = sequence(slides.length)
    var total = seq.length * BEAT
    for (var s = 0; s < slides.length; s++) {
      var frames = [frame(0, 0, 0.6)]
      for (var i = 0; i < seq.length; i++) {
        if (seq[i] !== s) continue
        var t = i * BEAT
        frames.push(frame(t / total, 0, 0.4, still ? 'ease-out' : POP))
        frames.push(frame((t + POPPED) / total, 1, 1))
        frames.push(frame((t + LEAVING) / total, 1, 1, still ? 'ease-in' : OUT))
        frames.push(frame(Math.min(t + GONE, total) / total, 0, 0.6))
      }
      frames.push(frame(1, 0, 0.6))
      slides[s].style.animation = 'none'
      slides[s].animate(frames, { duration: total, iterations: Infinity })
    }
    return true
  }

  window.alekBootCycle = start
  if (!document.documentElement.hasAttribute('data-native-boot')) start(document.querySelector('#boot .boot-stage'))
})()
