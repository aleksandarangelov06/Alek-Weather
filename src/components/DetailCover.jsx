import { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft } from 'lucide-react'
import { growPage, shrinkPage } from '../utils/growPage'
import { useHoldBehind } from '../hooks/useGrow'

// A full page over the app, growing out of the card that opened it. barTitle, { name, sub }, puts its title in the top bar in place
// of the large one; barAside goes at the far end of that bar.
export function DetailCover({
  closing, title, barTitle, barAside, icon, iconStyle, onClose, bodyClass = '', variant, children,
}) {
  const ref = useRef(null)
  useLayoutEffect(() => { (closing ? shrinkPage : growPage)(ref.current) }, [closing])
  useHoldBehind(ref, !closing)
  const host = document.querySelector('.app') ?? document.body
  return createPortal(
    <div
      ref={ref}
      className={`detail-page detail-page--${variant}${closing ? ' detail-page--closing closing' : ' detail-page--open'}`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="detail-page-bar">
        <button className="header-icon-btn detail-page-back" onClick={onClose} aria-label="Back">
          <ArrowLeft size={20} />
        </button>
        {barTitle && (
          <h2 className="detail-page-bar-title">
            {barTitle.name}
            <span className="detail-page-bar-sub">{barTitle.sub}</span>
          </h2>
        )}
        {barAside}
      </div>
      <div className="detail-page-scroll">
        {!barTitle && (
          <h2 className="detail-page-title">
            {icon && <span className="detail-cover-icon" style={iconStyle}>{icon}</span>}
            {title}
          </h2>
        )}
        <div className={`detail-cover-body ${bodyClass}`}>
          {children}
        </div>
      </div>
    </div>,
    host,
  )
}
