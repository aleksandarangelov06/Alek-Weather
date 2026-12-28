import { SHARDS, shardPath } from './iceShards'
import { STORM_BOLT } from './stormBolt'

// The line icons: the color set's shapes in outline, with a soft tint inside. They share its
// 32 by 32 box and its moving parts (.wi-part, .wi-mote), so both sets move alike.

const CLOUD = 'M8.3 19.8A5.5 5.5 0 0 1 7.8 8.82A4.1 4.1 0 0 1 14.73 5.73A8.3 8.3 0 1 1 20.7 19.8Z'
const CLOUD_ALONE = 'M8.3 24.7A5.5 5.5 0 0 1 7.8 13.72A4.1 4.1 0 0 1 14.73 10.63A8.3 8.3 0 1 1 20.7 24.7Z'

// Each sun stops short of the cloud in front of it, as there's nothing solid to hide behind.
const BEHIND = {
  sunSmall: {
    cloud: 'M15.41 29.26A3.85 3.85 0 0 1 15.06 21.58A2.87 2.87 0 0 1 19.91 19.41A5.81 5.81 0 1 1 24.09 29.26Z',
    arc: 'M10.72 20.69A7.1 7.1 0 1 1 20.56 15.6',
    fill: 'M10.72 20.69A7.1 7.1 0 1 1 20.56 15.6L19.74 15.97L18.1 15.82L16.46 15.97L14.82 16.72L13.18 18.37L11.54 19.97Z',
    rays: ['M13.6 3.6L13.6 2.1', 'M21.1 6.7L22.16 5.64', 'M24.2 14.2L25.7 14.2', 'M6.1 21.7L5.04 22.76', 'M3 14.2L1.5 14.2', 'M6.1 6.7L5.04 5.64'],
  },
  sunCloud: {
    cloud: 'M8.49 28.41A5.22 5.22 0 0 1 8.01 17.98A3.89 3.89 0 0 1 14.59 15.05A7.89 7.89 0 1 1 20.27 28.41Z',
    arc: 'M6.57 13.49A5.6 5.6 0 0 1 17.11 10.11',
    fill: 'M6.57 13.49A5.6 5.6 0 0 1 17.11 10.11L16.24 10.39L14.48 10.95L12.72 11.02L10.96 11.03L9.21 11.5L7.45 12.56Z',
    rays: ['M12.1 3.5L12.1 2', 'M18.53 6.17L19.6 5.1', 'M3 12.6L1.5 12.6', 'M5.67 6.17L4.6 5.1'],
  },
  sunRain: {
    cloud: 'M9.87 22.12A4.95 4.95 0 0 1 9.42 12.24A3.69 3.69 0 0 1 15.66 9.46A7.47 7.47 0 1 1 21.03 22.12Z',
    arc: 'M5.62 10.81A4.5 4.5 0 0 1 12.1 5.82',
    fill: 'M5.62 10.81A4.5 4.5 0 0 1 12.1 5.82L11.56 5.89L10.48 6.27L9.4 6.9L8.32 7.88L7.24 9.56L6.16 10.4Z',
    rays: ['M10 2.3L10 1.3', 'M15.3 4.5L16.01 3.79', 'M2.5 9.8L1.5 9.8', 'M4.7 4.5L3.99 3.79'],
  },
}

const DROP = 'M0 -3.9C0.5 -3.9 2.35 -0.6 2.35 1.05A2.35 2.35 0 0 1 -2.35 1.05C-2.35 -0.6 -0.5 -3.9 0 -3.9Z'
// The pool a drop melts into where it lands.
const POOL = 'M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0'
// The droplets thrown up where a drop lands. They change with each one (wi-splash-vary).
const SPLASH = 'M-4 3.1h0M4 3.1h0M-2.9 2.3a0.6 0.6 0 1 0 1.2 0a0.6 0.6 0 1 0 -1.2 0M1.9 1.1a0.8 0.8 0 1 0 1.6 0a0.8 0.8 0 1 0 -1.6 0'
const DROPS = {
  rainLight: [[12.6, 25.6], [19.6, 26.6]],
  rain: [[9, 25.2], [16, 27.4], [23, 25.2]],
  rainHeavy: [[8.4, 25.2], [15.7, 28], [23, 25.2]],
  rainSteady: [[6.4, 24.6], [9.6, 27.8], [12.8, 24.6], [16, 27.8], [19.2, 24.6], [22.4, 27.8], [25.6, 24.6]],
  sunRain: [[10.6, 27], [16.6, 28.2], [22.6, 27]],
  drizzle: [[9, 25.2], [16, 27.6], [23, 25.2]],
  mix: [[10.4, 25.6]],
  moonRain: [[10.6, 27], [16.6, 28.2], [22.6, 27]],
  storm: [[7.6, 25.6], [15.6, 28.2], [23.8, 25.6]],
}

const FLAKE = 'M-0 -3L0 3M-2.6 -1.5L2.6 1.5M-2.6 1.5L2.6 -1.5'

function Cloud({ d = CLOUD, heavy = false }) {
  return (
    <g className="wi-part wi-part--body">
      <path className={`li-shape li-cloud${heavy ? ' li-heavy' : ''}`} d={d} />
    </g>
  )
}

// How big the drops are: the harder it comes down, the bigger.
const DROP_SIZE = { rainLight: 0.72, rainSteady: 0.72, drizzle: 0.55, sunRain: 0.76, moonRain: 0.76, mix: 0.95, rain: 0.9, rainHeavy: 1.04, storm: 0.92 }

function Drops({ id, at = DROPS[id] }) {
  const place = ([x, y]) => `translate(${x} ${y}) scale(${DROP_SIZE[id]})`
  return (
    <>
      <g className="wi-part wi-part--pools">
        {at.map((spot) => <g className="wi-mote" key={spot[0]} opacity="0"><path className="li-solid li-rain" d={POOL} transform={place(spot)} /></g>)}
      </g>
      <g className="wi-part wi-part--drops">
        {at.map((spot) => <g className="wi-mote" key={spot[0]}><path className="li-solid li-rain" d={DROP} transform={place(spot)} /></g>)}
      </g>
      <g className="wi-part wi-part--splashes">
        {at.map((spot) => <g className="wi-mote" key={spot[0]} opacity="0"><path className="li-solid li-rain" d={SPLASH} transform={place(spot)} /></g>)}
      </g>
    </>
  )
}

function SunBehind({ id }) {
  const { cloud, arc, fill, rays } = BEHIND[id]
  return (
    <>
      <g className="wi-part wi-part--glints">
        {rays.map((d) => <path className="li-stroke li-ray li-sun" d={d} key={d} />)}
      </g>
      <g className="wi-part wi-part--core">
        <path className="li-tint li-sun" d={fill} />
        <path className="li-stroke li-sun" d={arc} />
      </g>
      <Cloud d={cloud} />
    </>
  )
}

const Bolt = () => (
  <g className="wi-part wi-part--hang">
    <g className="wi-part wi-part--bolt"><path className="li-solid li-bolt" d={STORM_BOLT} /></g>
  </g>
)

const MOON_BEHIND = {
  moonCloud: 'M6.2 13.4A6.7 6.7 0 0 1 14.2 3.6A5.2 5.2 0 0 0 12.3 12.2',
  moonRain: 'M5.2 10.5A5.5 5.5 0 0 1 11.7 2.5A4.2 4.2 0 0 0 9.7 8.9',
}
const MoonBehind = ({ id, sun }) => (
  <>
    <g className="wi-part wi-part--moon"><path className="li-shape li-moon" d={MOON_BEHIND[id]} /></g>
    <Cloud d={BEHIND[sun].cloud} />
  </>
)

const Bars = ({ at }) => (
  <g className="wi-part wi-part--bars">
    {at.map((d) => <g className="wi-mote" key={d}><path className="li-stroke li-fog" d={d} /></g>)}
  </g>
)
const Gusts = ({ at }) => (
  <g className="wi-part wi-part--bars">
    {at.map((d) => <g className="wi-mote" key={d}><path className="li-stroke li-fog wi-draw" pathLength="1" d={d} /></g>)}
  </g>
)
const HAZE_BARS = ['M4.6 19.4H20.4', 'M10.6 24H27', 'M7 28.6H21.4']

// Freezing rain: the drops turn to ice as they fall, and shatter (FreezingGlyph.jsx).
const Freezing = () => (
  <>
    <Cloud />
    <g className="wi-part wi-part--drops">
      {DROPS.rain.map(([x, y]) => (
        <g className="wi-mote" key={x}>
          <g transform={`translate(${x} ${y}) scale(${DROP_SIZE.rain})`}>
            <path className="li-solid li-rain" d={DROP} />
            <g className="wi-part wi-part--ice"><path className="li-solid li-snow" d={DROP} /></g>
          </g>
        </g>
      ))}
    </g>
    <g className="wi-part wi-part--splashes">
      {DROPS.rain.map(([x, y]) => (
        <g className="wi-mote" key={x}>
          {SHARDS.map((s) => (
            <g className="wi-part wi-part--shard" key={s.x} opacity="0" style={shardPath(s)}>
              <polygon className="li-solid li-snow" points="-0.4,0.3 0.05,-0.42 0.42,0.24" transform={`translate(${x + s.x} ${y + s.y}) rotate(${s.turn}) scale(${s.size * 0.8})`} />
            </g>
          ))}
        </g>
      ))}
    </g>
  </>
)

const Storm = ({ strong }) => (
  <>
    <Drops id="storm" />
    <Cloud heavy />
    <g className="wi-part wi-part--glow" opacity="0"><path className="li-lit" d={CLOUD} /></g>
    <Bolt />
    {strong && (
      <g transform="translate(-1.2 4.4) scale(0.82)">
        <g className="wi-part wi-part--hang wi-part--hang-second">
          <g className="wi-part wi-part--bolt"><path className="li-solid li-bolt" d={STORM_BOLT} /></g>
        </g>
      </g>
    )}
  </>
)

const FLAKES = [[7.6, 25.6], [15.2, 27.8], [22.8, 25.6]]
const MANY_FLAKES = [[5.6, 24.8], [9.7, 28.9], [13.8, 24.8], [17.9, 28.9], [22, 24.8], [26.1, 28.9]]

const Snow = ({ size, heavy = false }) => (
  <>
    <Cloud heavy={heavy} />
    <g className="wi-part wi-part--caps">
      {(heavy ? MANY_FLAKES : FLAKES).map(([x, y]) => (
        <g className="wi-mote" key={x}>
          <g className="wi-sway"><path className="li-stroke li-fine li-snow" d={FLAKE} transform={`translate(${x} ${y}) scale(${size})`} /></g>
        </g>
      ))}
    </g>
  </>
)

const GLYPHS = {
  sun: () => (
    <>
      <g className="wi-part wi-part--rays"><path className="li-stroke li-ray li-sun" d="M15.53 5.49L15.53 3.79M23.1 8.62L24.3 7.42M26.23 16.19L27.93 16.19M23.1 23.76L24.3 24.96M15.53 26.89L15.53 28.59M7.96 23.76L6.76 24.96M4.83 16.19L3.13 16.19M7.96 8.62L6.76 7.42" /></g>
      <g className="wi-part wi-part--core"><circle className="li-shape li-sun" cx="15.53" cy="16.19" r="6.6" /></g>
    </>
  ),
  moon: () => (
    <g className="wi-part wi-part--body">
      <path className="li-shape li-moon" d="M13.6 4.9A11.4 11.4 0 1 0 27.4 18.7A9.6 9.6 0 0 1 13.6 4.9Z" />
    </g>
  ),
  sunSmall: () => <SunBehind id="sunSmall" />,
  sunCloud: () => <SunBehind id="sunCloud" />,
  sunRain: () => <><SunBehind id="sunRain" /><Drops id="sunRain" /></>,
  cloud: () => <Cloud d={CLOUD_ALONE} />,
  fog: () => (
    <>
      <Cloud />
      <g className="wi-part wi-part--bars">
        <g className="wi-mote"><path className="li-stroke li-fog" d="M6.4 24.6H19.4" /></g>
        <g className="wi-mote"><path className="li-stroke li-fog" d="M12.4 29H25.4" /></g>
      </g>
    </>
  ),
  rainLight: () => <><Cloud /><Drops id="rainLight" /></>,
  rain: () => <><Cloud /><Drops id="rain" /></>,
  rainSteady: () => <><Cloud heavy /><Drops id="rainSteady" /></>,
  rainHeavy: () => <><Cloud heavy /><Drops id="rainHeavy" /></>,
  drizzle: () => <><Cloud /><Drops id="drizzle" /></>,
  moonCloud: () => <MoonBehind id="moonCloud" sun="sunCloud" />,
  moonRain: () => <><MoonBehind id="moonRain" sun="sunRain" /><Drops id="moonRain" /></>,
  mix: () => (
    <>
      <Cloud />
      <Drops id="mix" />
      <g className="wi-part wi-part--caps">
        <g className="wi-mote"><g className="wi-sway"><path className="li-stroke li-fine li-snow" d={FLAKE} transform="translate(20.8 26) scale(1.2)" /></g></g>
      </g>
    </>
  ),
  sleet: () => (
    <>
      <Cloud />
      <g className="wi-part wi-part--pellets">
        {FLAKES.map(([x, y]) => <g className="wi-mote" key={x}><circle className="li-solid li-snow" cx={x} cy={y - 0.4} r="1.9" /></g>)}
      </g>
    </>
  ),
  blizzard: () => (
    <>
      <Cloud heavy />
      <g className="wi-part wi-part--caps">
        {[[7.4, 22.9], [25, 28.2], [18.8, 23.2]].map(([x, y]) => (
          <g className="wi-mote" key={x}><g className="wi-sway"><path className="li-stroke li-fine li-snow" d={FLAKE} transform={`translate(${x} ${y}) scale(0.85)`} /></g></g>
        ))}
      </g>
      <Gusts at={['M4 27H15.6A1.7 1.7 0 1 1 13.9 28.7']} />
    </>
  ),
  haze: () => (
    <>
      <g className="wi-part wi-part--core"><path className="li-shape li-sun" d="M8.9 15.4A7.2 7.2 0 1 1 23.1 15.4" /></g>
      <Bars at={HAZE_BARS} />
    </>
  ),
  hazeNight: () => (
    <>
      <g className="wi-part wi-part--moon"><path className="li-shape li-moon" d="M9.7 15.2A7.6 7.6 0 0 1 18.9 4.3A5.9 5.9 0 0 0 18.9 15.4" /></g>
      <Bars at={HAZE_BARS} />
    </>
  ),
  wind: () => <Gusts at={['M6 13.4H22.4A3.6 3.6 0 1 0 18.8 9.8', 'M3.6 19.4H18A3.6 3.6 0 1 1 14.4 23']} />,
  freezing: () => <Freezing />,
  snowLight: () => <Snow size={0.8} />,
  snow: () => <Snow size={1.12} />,
  snowHeavy: () => <Snow size={0.92} heavy />,
  snowflake: () => (
    <g className="wi-part wi-part--body"><path className="li-stroke li-snow" d="M16.73 15.8L16.73 3.8M16.73 8.6L13.98 6.12M16.73 8.6L19.48 6.12M16.73 15.8L27.12 9.8M22.97 12.2L23.73 8.58M22.97 12.2L26.48 13.34M16.73 15.8L27.12 21.8M22.97 19.4L26.48 18.26M22.97 19.4L23.73 23.02M16.73 15.8L16.73 27.8M16.73 23L19.48 25.48M16.73 23L13.98 25.48M16.73 15.8L6.34 21.8M10.49 19.4L9.73 23.02M10.49 19.4L6.98 18.26M16.73 15.8L6.34 9.8M10.49 12.2L6.98 13.34M10.49 12.2L9.73 8.58" /></g>
  ),
  hail: () => (
    <>
      <g className="wi-part wi-part--pellets">
        {[[8, 24, 2.5], [16, 27.4, 2.7], [23.6, 23.8, 2.3]].map(([x, y, r]) => <g className="wi-mote" key={x}><circle className="li-solid li-snow" cx={x} cy={y} r={r} /></g>)}
      </g>
      <Cloud heavy />
    </>
  ),
  storm: () => <Storm />,
  stormStrong: () => <Storm strong />,
  therm: () => (
    <g className="wi-part wi-part--body">
      <path className="li-shape li-therm" d="M12.4 7.2A3.6 3.6 0 0 1 19.6 7.2V17.6A6.2 6.2 0 1 1 12.4 17.6Z" />
      <path className="li-stroke li-therm" d="M16 12.4V20" />
      <circle className="li-solid li-therm" cx="16" cy="22.6" r="2.7" />
    </g>
  ),
}

export function LineGlyph({ id }) {
  return GLYPHS[id]?.() ?? null
}
