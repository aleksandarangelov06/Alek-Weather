import { useEffect, useLayoutEffect, useRef, useState } from 'react'

const TAB_GAP = 2 // the row's gap (.web-tabs-scroll)
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// A tab's room in the row opens and closes with it (a negative margin takes it up), so the
// tabs beside it slide over instead of jumping.
function popIn(el) {
  const shut = `${-(el.offsetWidth + TAB_GAP)}px`
  return el.animate([
    { transform: 'scale(0.3)', opacity: 0, marginRight: shut, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
    { transform: 'scale(1.14)', opacity: 1, marginRight: '7px', offset: 0.45, easing: 'ease-in-out' },
    { transform: 'scale(0.95)', marginRight: '-3px', offset: 0.7, easing: 'ease-in-out' },
    { transform: 'scale(1)', marginRight: '0px' },
  ], { duration: 560 })
}
function popOut(el) {
  const shut = `${-(el.offsetWidth + TAB_GAP)}px`
  return el.animate([
    { transform: 'scale(1)', marginRight: '0px', easing: 'ease-out' },
    { transform: 'scale(1.14)', opacity: 1, marginRight: '7px', offset: 0.35, easing: 'cubic-bezier(0.5, 0, 0.8, 0.4)' },
    { transform: 'scale(0.3)', opacity: 0, marginRight: shut },
  ], { duration: 400, fill: 'forwards' })
}

export function WebTabs({
  tabs, active, onChange, pages = [], brand = null,
  idPrefix = 'web-tab', controls, label = 'Forecast pages', className = '', shortcuts = false,
}) {
  const listRef = useRef(null)
  const btnRefs = useRef({})
  const [pill, setPill] = useState(null)
  const [ready, setReady] = useState(false)

  const measuredRef = useRef(false)
  const measureRef = useRef(null)

  // Tabs taken away stay in the row, out of reach, until they have bounced out.
  const [seenTabs, setSeenTabs] = useState(tabs)
  const [leaving, setLeaving] = useState([]) // [{ tab, at }]
  if (tabs !== seenTabs) {
    setSeenTabs(tabs)
    const has = (id) => tabs.some((t) => t.id === id)
    const gone = seenTabs.map((tab, at) => ({ tab, at })).filter((g) => !has(g.tab.id))
    if (gone.length || leaving.length) setLeaving([...leaving.filter((g) => !has(g.tab.id)), ...gone])
  }
  const row = tabs.map((tab, i) => ({ tab, digit: i + 1, out: false }))
  for (const g of leaving) row.splice(Math.min(g.at, row.length), 0, { tab: g.tab, digit: 0, out: true })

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
    measureRef.current = measure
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

  const knownTabs = useRef(null) // the tabs last drawn: none on the first draw, which doesn't bounce
  const bounces = useRef(new Map()) // id -> its bounce, while it runs
  useLayoutEffect(() => {
    const list = listRef.current
    const known = knownTabs.current
    knownTabs.current = new Set(tabs.map((t) => t.id))
    const run = (id, bounce, done) => {
      const el = btnRefs.current[id]
      if (!el || calm()) { done?.(); return }
      bounces.current.get(id)?.cancel()
      const anim = bounce(el)
      bounces.current.set(id, anim)
      // The pill keeps right under its tab while the row moves, with no easing of its own.
      list?.toggleAttribute('data-moving', true)
      anim.onfinish = () => {
        bounces.current.delete(id)
        done?.()
        if (!bounces.current.size) list?.removeAttribute('data-moving')
        measureRef.current?.()
      }
    }
    if (known) for (const t of tabs) if (!known.has(t.id)) run(t.id, popIn)
    const drop = (id) => setLeaving((l) => l.filter((g) => g.tab.id !== id))
    const out = leaving.map((g) => String(g.tab.id)).filter((id) => known?.has(id))
    out.forEach((id) => run(id, popOut, () => drop(id)))
  }, [tabs, leaving])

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
  // On a page with no tab of its own (Settings, Explore), Tab still reaches the row.
  const focusId = usable.some((t) => t.id === active) ? active : usable[0]?.id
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
          {row.map(({ tab: t, digit, out }) => (
            <button
              key={t.id}
              ref={(el) => { btnRefs.current[t.id] = el }}
              className={`web-tab${t.id === active ? ' web-tab--active' : ''}${t.className ? ` ${t.className}` : ''}${t.sub ? ' web-tab--sub' : ''}`}
              title={t.title}
              role="tab"
              id={`${idPrefix}-${t.id}`}
              inert={out}
              aria-selected={t.id === active}
              aria-controls={controls ?? `web-panel-${t.id}`}
              disabled={t.disabled}
              tabIndex={t.id === focusId ? 0 : -1}
              aria-keyshortcuts={shortcuts && digit ? String(digit) : undefined}
              onClick={() => onChange(t.id)}
            >
              {t.label}
              {t.sub && <span className="web-tab-sub">{t.sub}</span>}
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
