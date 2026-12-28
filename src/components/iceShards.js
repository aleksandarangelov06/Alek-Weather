// The pieces a frozen drop breaks into: where each sits in the drop, its size and tilt, then how
// far it's thrown sideways (`far`) and up (`high`), and how much it turns on the way (`spin`).
export const SHARDS = [
  { x: -1.2, y: 0.1, size: 4.5, turn: 20, far: -4, high: -2.6, spin: -150 },
  { x: 1.3, y: 0.3, size: 4.1, turn: 200, far: 4.2, high: -2.1, spin: 170 },
  { x: 0.1, y: -1.5, size: 3.8, turn: 90, far: 0.9, high: -4.2, spin: 120 },
  { x: -0.5, y: 1.9, size: 3.4, turn: 300, far: -2.2, high: -1, spin: -100 },
  { x: 0.8, y: 1.8, size: 3, turn: 140, far: 2.4, high: -3.3, spin: 210 },
]

/** A shard's flight, for wi-shatter in 05-current.css. */
export const shardPath = ({ far, high, spin }) => ({ '--far': `${far}px`, '--high': `${high}px`, '--spin': `${spin}deg` })
