import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export function WebTabs({
  tabs, active, onChange, pages = [], brand = null,
  idPrefix = 'web-tab', controls, label = 'Forecast pages', className = '', shortcuts = false,
}) {
  const listRef = useRef(null)
  const btnRefs = useRef({})
  const [pill, setPill] = useState(null)
  const [ready, setReady] = useState(false)

  const measuredRef = useRef(false)

  useLayoutEffect(() => {
    const list = listRef.current
    const edges = () => {
      if (!list) return
      const max = list.scrollWidth - list.clientWidth
      list.toggleAttribute('data-more-start', max > 1 && list.scrollLeft > 1)
      list.toggleAttribute('data-more-end', max > 1 && list.scrollLeft < max - 1)
    }
    const measure = () => {
      const el = btnRefs.current[active]
      if (!el) { setPill(null); edges(); return }
      setPill({ left: el.offsetLeft, width: el.offsetWidth })
      if (list && list.scrollWidth > list.clientWidth) {
        list.scrollTo({
          left: Math.max(0, el.offsetLeft - (list.clientWidth - el.offsetWidth) / 2),
          behavior: measuredRef.current ? 'smooth' : 'auto',
        })
      }
      measuredRef.current = true
      edges()
    }
    measure()
    const raf = requestAnimationFrame(() => setReady(true))
    if (!list) return () => cancelAnimationFrame(raf)
    const ro = new ResizeObserver(measure)
    ro.observe(list)
    list.addEventListener('scroll', edges, { passive: true })
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      list.removeEventListener('scroll', edges)
    }
  }, [active, tabs])

  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const onWheel = (e) => {
      if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return
      const max = list.scrollWidth - list.clientWidth
      if (max <= 1) return
      const step = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? list.clientWidth : 1)
      if ((step < 0 && list.scrollLeft <= 0) || (step > 0 && list.scrollLeft >= max - 1)) return
      e.preventDefault()
      list.scrollBy({ left: step, behavior: Math.abs(step) >= 40 ? 'smooth' : 'auto' })
    }
    list.addEventListener('wheel', onWheel, { passive: false })
    return () => list.removeEventListener('wheel', onWheel)
  }, [])

  const usable = tabs.filter((t) => !t.disabled)
  const move = (delta) => {
    if (!usable.length) return
    const i = usable.findIndex((t) => t.id === active)
    onChange(usable[(i + delta + usable.length) % usable.length].id)
  }

  const handleKeyDown = (e) => {
    const go = { ArrowRight: () => move(1), ArrowLeft: () => move(-1) }[e.key]
    const edge = e.key === 'Home' ? usable[0] : e.key === 'End' ? usable[usable.length - 1] : null
    if (go) { e.preventDefault(); go() }
    else if (edge) { e.preventDefault(); onChange(edge.id) }
  }

  return (
    <div className={`web-tabs-wrap${className ? ` ${className}` : ''}`}>
      <div className="web-tabs card">
        {brand && (
          <>
            {brand}
            <span className="web-tabs-divider web-tabs-divider--brand" aria-hidden="true" />
          </>
        )}
        <div className="web-tabs-scroll" role="tablist" aria-label={label} ref={listRef} onKeyDown={handleKeyDown}>
          {pill && (
            <span
              className={`web-tab-pill${ready ? ' web-tab-pill--ready' : ''}`}
              style={{ transform: `translateX(${pill.left}px)`, width: pill.width }}
              aria-hidden="true"
            />
          )}
          {tabs.map((t, i) => (
            <button
              key={t.id}
              ref={(el) => { btnRefs.current[t.id] = el }}
              className={`web-tab${t.id === active ? ' web-tab--active' : ''}${t.className ? ` ${t.className}` : ''}`}
              title={t.title}
              role="tab"
              id={`${idPrefix}-${t.id}`}
              aria-selected={t.id === active}
              aria-controls={controls ?? `web-panel-${t.id}`}
              disabled={t.disabled}
              tabIndex={t.id === active ? 0 : -1}
              aria-keyshortcuts={shortcuts ? String(i + 1) : undefined}
              onClick={() => onChange(t.id)}
            >
              {t.label}
            </button>
          ))}
          {pages.length > 0 && <span className="web-tabs-divider" aria-hidden="true" />}
          {pages.map((p) => (
            <button
              key={p.id}
              type="button"
              ref={(el) => { btnRefs.current[p.id] = el }}
              className={`web-tab${active === p.id ? ' web-tab--active' : ''}`}
              aria-current={active === p.id ? 'page' : undefined}
              onClick={p.onSelect}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
