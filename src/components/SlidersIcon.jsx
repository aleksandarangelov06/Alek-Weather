export function SlidersIcon({ size = 24, strokeWidth = 1.5, ...rest }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="sliders-icon"
      {...rest}
    >
      <path d="M4 6h16M4 12h16M4 18h16" />
      <circle className="slider-knob slider-knob--1" cx="15" cy="6"  r="1.9" fill="currentColor" />
      <circle className="slider-knob slider-knob--2" cx="8"  cy="12" r="1.9" fill="currentColor" />
      <circle className="slider-knob slider-knob--3" cx="13" cy="18" r="1.9" fill="currentColor" />
    </svg>
  )
}
