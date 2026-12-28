import { Art, CloudArt } from './weatherGlyphs'
import { SHARDS, shardPath } from './iceShards'

const DROPS = [[8.6, 24], [15.8, 26.8], [23, 24]]
const SIZE = 1.02

// Freezing rain: the rain icon, whose drops turn to ice as they fall and shatter where they land.
// scripts/widget-icons.mjs makes the widgets' still one from the rain icon.
export function FreezingGlyph({ u }) {
  return (
    <>
      <defs><g id={`${u}-shard`}><Art name="shard" x="-0.5" y="-0.5" width="1" height="1" /></g></defs>
      <g className="wi-part wi-part--puff">
        <CloudArt name="puff" x="8.33" y="4.24" width="8.55" height="8.55" />
      </g>
      <g className="wi-part wi-part--drops">
        {DROPS.map(([x, y]) => (
          <g className="wi-mote" key={x}>
            <g transform={`translate(${x} ${y}) scale(${SIZE})`}>
              <Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" />
              <g className="wi-part wi-part--ice"><Art name="iceDrop" x="-3.8" y="-3.9" width="7.6" height="7.6" /></g>
            </g>
          </g>
        ))}
      </g>
      <g className="wi-part wi-part--splashes">
        {DROPS.map(([x, y]) => (
          <g className="wi-mote" key={x}>
            {SHARDS.map((s) => (
              <g className="wi-part wi-part--shard" key={s.x} opacity="0" style={shardPath(s)}>
                <use href={`#${u}-shard`} transform={`translate(${x + s.x} ${y + s.y}) rotate(${s.turn}) scale(${s.size})`} />
              </g>
            ))}
          </g>
        ))}
      </g>
      <g className="wi-part wi-part--body">
        <CloudArt name="cloud" x="1.58" y="1.49" width="28.74" height="18.75" />
      </g>
    </>
  )
}
