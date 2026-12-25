// The window the radar expands through and collapses back into: the outer box and another
// in it, which slide apart to frame the card (growFrames in radarSources.js).

export function IrisShell({ fill, className, frameRef, scrimRef, circleRef, innerRef, circleStyle, innerStyle, children }) {
  if (fill) return children
  return (
    <div ref={frameRef} className={className}>
      <div ref={scrimRef} className="radar-iris-scrim" aria-hidden="true" />
      <div ref={circleRef} className="radar-iris-circle" style={circleStyle}>
        <div className="radar-iris-clip">
          <div ref={innerRef} className="radar-iris-inner" style={innerStyle}>
            {children}
          </div>
        </div>
      </div>
    </div>
  )
}
