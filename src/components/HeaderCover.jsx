import { useEffect, useRef } from 'react'

// What hides the forecast as it scrolls up under the phone header. Each style draws its own
// (22-redesign.css, 23-default-style.css). Android's is a copy of the page behind it, so it
// can't be told from the page: the sky's gradient, and with `mirror` its clouds and rain too.
export function HeaderCover({ sky, mirror, shown }) {
  const canvasRef = useRef(null)
  const live = mirror && shown

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = live ? canvas?.getContext('2d') : null
    if (!ctx) return
    let raf = 0
    const draw = () => {
      raf = requestAnimationFrame(draw)
      const w = canvas.clientWidth, h = canvas.clientHeight
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
      ctx.clearRect(0, 0, w, h)
      // Both start at the screen's top left corner, one canvas pixel to a CSS pixel.
      const source = document.querySelector('.sky-layer:not(.sky-layer--leaving) .weather-canvas')
      if (source?.width && source.height) ctx.drawImage(source, 0, 0)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [live])

  return (
    <div className="header-cover" data-sky-on={sky || undefined} aria-hidden="true">
      {mirror && <canvas ref={canvasRef} />}
    </div>
  )
}
