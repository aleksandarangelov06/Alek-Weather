import { createPortal } from 'react-dom'
import { ArrowLeft, ChevronUp } from 'lucide-react'
import { markCoverSettled } from '../utils/detailCover'

// barTitle, { name, sub }, puts a page's title in its top bar in place of the large one.
export function DetailCover({
  page, closing, from, title, barTitle, icon, iconStyle, onClose, bodyClass = '', variant, coverRef, children,
}) {
  if (page) {
    const host = document.querySelector('.app') ?? document.body
    return createPortal(
      <div
        ref={coverRef}
        className={`detail-page detail-page--${variant}${closing ? ' detail-page--closing closing' : ''}`}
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
        </div>
        <div className="detail-page-scroll">
          {!barTitle && (
            <h2 className="detail-page-title">
              <span className="detail-cover-icon" style={iconStyle}>{icon}</span>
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

  return (
    <div
      ref={coverRef}
      className={`detail-cover${closing ? ' detail-cover--closing' : ''}`}
      style={from}
      role="dialog"
      aria-label={title}
      onAnimationEnd={markCoverSettled}
    >
      <div className="detail-cover-fill" />
      <button className="detail-cover-head" onClick={onClose} aria-label={`Close ${title}`}>
        <span className="detail-cover-title">
          <span className="detail-cover-icon" style={iconStyle}>{icon}</span>
          {title}
        </span>
        <ChevronUp size={20} className="detail-cover-chevron" aria-hidden="true" />
      </button>
      <div className={`detail-cover-body ${bodyClass}`}>
        {children}
      </div>
    </div>
  )
}
