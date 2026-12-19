// The circle the radar expands through and collapses back into.

export function IrisShell({ fill, className, frameRef, scrimRef, circleRef, innerRef, circleStyle, innerStyle, children }) {
  if (fill) return children
  return (
    <div ref={frameRef} className={className}>
      <div ref={scrimRef} className="radar-iris-scrim" aria-hidden="true" />
      <div ref={circleRef} className="radar-iris-circle" style={circleStyle}>
        <div ref={innerRef} className="radar-iris-inner" style={innerStyle}>
          {children}
        </div>
      </div>
    </div>
  )
}
