function Glyph({ size = 24, children, ...rest }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...rest}
    >
      {children}
    </svg>
  )
}

// Wide straps and cut-in armholes, which is the whole read at 18px.
export function TankTop(props) {
  return (
    <Glyph {...props}>
      <path d="M6.5 2H9v2.5a3 3 0 0 0 6 0V2h2.5v4c0 2 .7 3.5 2 4.5V20a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-9.5c1.3-1 2-2.5 2-4.5Z" />
    </Glyph>
  )
}

// Waistband over two legs — the only bottoms in the set, so it reads on shape.
export function Shorts(props) {
  return (
    <Glyph {...props}>
      <path d="M4 4h16v3H4z" />
      <path d="M4 7l1 13h5l2-9 2 9h5l1-13" />
    </Glyph>
  )
}

export function LongSleeve(props) {
  return (
    <Glyph {...props}>
      <path d="M8.5 2.5 5.2 3.9a2 2 0 0 0-1.2 1.5L1.8 17l3.4.8L7 11v9a1.5 1.5 0 0 0 1.5 1.5h7A1.5 1.5 0 0 0 17 20v-9l1.8 6.8 3.4-.8L20 5.4a2 2 0 0 0-1.2-1.5l-3.3-1.4a3.5 3 0 0 1-7 0Z" />
    </Glyph>
  )
}

// Hood up, with drawstrings under it.
export function Hoodie(props) {
  return (
    <Glyph {...props}>
      <path d="M6.8 9 5.4 9.6a2 2 0 0 0-1.2 1.4L2 18.6l3.2.9L7 14.8V21a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-6.2l1.8 4.7 3.2-.9-2.2-7.6a2 2 0 0 0-1.2-1.4L17.2 9" />
      <path d="M6.8 9C6 4.2 8.5 1.5 12 1.5S18 4.2 17.2 9L12 12.3Z" />
      <path d="M10.5 14.8v2.7M13.5 14.8v2.7" />
    </Glyph>
  )
}

export function Jacket(props) {
  return (
    <Glyph {...props}>
      <path d="M8.5 2.5 5.2 3.9a2 2 0 0 0-1.2 1.5L1.8 16l3.4.8L7 11v9a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-9l1.8 5.8 3.4-.8L20 5.4a2 2 0 0 0-1.2-1.5l-3.3-1.4Z" />
      <path d="M8.5 2.5 12 6l3.5-3.5" />
      <path d="M12 6v15" />
    </Glyph>
  )
}

// Longer than the jacket and flared, with lapels and buttons.
export function Coat(props) {
  return (
    <Glyph {...props}>
      <path d="M8.5 1.5 5.4 2.9a2 2 0 0 0-1.2 1.4L2 14l3.2.8L7 9.5 5.5 22.5h13L17 9.5l1.8 5.3L22 14l-2.2-9.7a2 2 0 0 0-1.2-1.4l-3.1-1.4Z" />
      <path d="M8.5 1.5 12 9l3.5-7.5" />
      <path d="M12 9v13.5" />
      <path d="M9.3 15.5v.01M14.7 15.5v.01" />
    </Glyph>
  )
}

// A coat with the hood up, for the range where you stop dressing for looks.
export function Parka(props) {
  return (
    <Glyph {...props}>
      <path d="M9 4.5 5 6 4 21a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1L19 6l-4-1.5Z" />
      <path d="M9 4.5a3 3 0 0 1 6 0" />
      <path d="M12 7v15" />
    </Glyph>
  )
}

export function Beanie(props) {
  return (
    <Glyph {...props}>
      <path d="M5 15v-1.5a7 7 0 0 1 14 0V15" />
      <path d="M4.5 15h15a1 1 0 0 1 1 1v3.5a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V16a1 1 0 0 1 1-1Z" />
      <path d="M9 15v5.5M15 15v5.5" />
      <circle cx="12" cy="4" r="2" />
    </Glyph>
  )
}

export function Glove(props) {
  return (
    <Glyph {...props}>
      <path d="M7.5 12.5V6a1.5 1.5 0 0 1 3 0v4M10.5 10V3.5a1.5 1.5 0 0 1 3 0V10M13.5 10V4.5a1.5 1.5 0 0 1 3 0V10.5M16.5 10.5V7.5a1.5 1.5 0 0 1 3 0V13c0 2-.8 3.5-2 4.5h-8L4.3 12.6a1.6 1.6 0 0 1 2.3-2.2l.9.9" />
      <path d="M9 17.5h9V21a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1Z" />
    </Glyph>
  )
}

// Looped round the neck, both ends hanging down.
export function Scarf(props) {
  return (
    <Glyph {...props}>
      <path d="M3.5 5.5C3.5 3.5 7.3 2 12 2s8.5 1.5 8.5 3.5S16.7 11 12 11 3.5 7.5 3.5 5.5Z" />
      <path d="M7.5 5.8c2 1.3 7 1.3 9 0" />
      <path d="M8.5 10.7 5.5 20.5l4.2 1.3L12 14" />
      <path d="M12 11l1.5 11 4.3-.6-1.6-11.4" />
    </Glyph>
  )
}

export function RainUmbrella({ className = '', ...props }) {
  return (
    <Glyph {...props} className={`rain-umbrella ${className}`.trim()} style={{ overflow: 'visible', ...props.style }}>
      <path className="umbrella-drop" style={{ '--fall': '9.6px' }} d="M5.5 -5v2" />
      <path className="umbrella-drop" style={{ '--fall': '7.7px', animationDelay: '-0.5s' }} d="M9 -5v2" />
      <path className="umbrella-drop" style={{ '--fall': '7.9px', animationDelay: '-1s' }} d="M15.5 -5v2" />
      <path d="M12 13v7a2 2 0 0 0 4 0" />
      <path d="M12 2v2" />
      <path d="M20.992 13a1 1 0 0 0 .97-1.274 10.284 10.284 0 0 0-19.923 0A1 1 0 0 0 3 13z" />
    </Glyph>
  )
}

export function Boot(props) {
  return (
    <Glyph {...props}>
      <path d="M7 2h7v8.5c0 1 .6 1.8 1.5 2.1l2.3.8A3.3 3.3 0 0 1 20 16.5V18H7Z" />
      <path d="M6 18h15v3a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1Z" />
      <path d="M10.5 6H14M10.5 10H14" />
    </Glyph>
  )
}
