// The sky, the clouds and the ground, for one fragment of the view. Heights are measured in
// view heights from the bottom; hill() and shore() are matched in scenery/shared.js, which
// stands things on them. Each kind of place gets only its own ground.
//
// Three passes: the lie of the ground (its slow, broad patterns, in a small picture of their
// own), the sky and what lies beyond, soft enough to draw small, then the ground at our feet
// over it at the screen's own sharpness. This runs on phones: noise() is the dear part, so
// nothing that won't be seen should call it.
export const VERTEX = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }'

const COMMON = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes;
uniform float uHorizon, uTime, uDrift;
uniform float uDay, uCloud, uDark, uLoom, uFog, uGround, uPile, uBlown, uSlush, uFunnel, uTouch, uFlash, uFlashX, uSway, uGust, uSpot, uWarm, uAspect;

// Set by air() for everything after it: the storm, the overcast, the air at the horizon, and
// how lit the ground and the snow on it are.
float storm, over, dusk, glow, snowGlow, px;
vec3 low;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
vec2 slope(vec2 i) {
  vec3 q = fract(vec3(i.xyx) * vec3(.1031, .1030, .0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy) * 2. - 1.;
}
// Gradient noise: no flat-sided cells, which show up as straight edges in a cloud.
float noise(vec2 p) {
  vec2 i = floor(p), f = p - i;
  vec2 u = f * f * f * (f * (f * 6. - 15.) + 10.);
  float n = mix(mix(dot(slope(i), f), dot(slope(i + vec2(1., 0.)), f - vec2(1., 0.)), u.x),
                mix(dot(slope(i + vec2(0., 1.)), f - vec2(0., 1.)), dot(slope(i + 1.), f - 1.), u.x), u.y);
  return clamp(.5 + n * .92, 0., 1.);
}
const mat2 TURN = mat2(1.6, 1.2, -1.2, 1.6);
float fbm(vec2 p) {
  float s = 0., a = .5;
  for (int i = 0; i < 5; i++) { s += a * noise(p); p = TURN * p; a *= .5; }
  return s;
}
// Rounded heads rather than wisps: what makes a cloud look heaped.
float heap(vec2 p) {
  float s = .5 * noise(p), a = .30;
  p = TURN * p;
  for (int i = 0; i < 4; i++) {
    float n = noise(p) * 2. - 1.;
    s += a * (1. - sqrt(n * n + .012) * 1.5);
    p = TURN * p;
    a *= .5;
  }
  return s;
}
void air() {
  px = 1.4 / uRes.y;
  dusk = 4. * uDay * (1. - uDay);
  storm = clamp(uDark, 0., 1.);
  over = smoothstep(.6, 1., uCloud);
  // Bright toward the ground, and still so under a storm, with the light coming in below it.
  low = mix(vec3(.13, .36, .60), vec3(.70, .92, .98), uDay);
  low = mix(low, mix(vec3(.24, .40, .56), vec3(.74, .84, .86), uDay), over);
  low = mix(low, low * .82, storm);
  low += dusk * mix(vec3(.55, .22, .02), vec3(.16, .07, .02), over);
  glow = mix(.44, 1., uDay) * mix(1., .70, storm) * mix(1., .90, over);
  // Snow keeps what light there is.
  snowGlow = mix(.60, 1., uDay) * mix(1., .84, storm);
}
`

// A tornado under the storm: the cloud base drawn down over it, a funnel turning, and, once
// it's on the ground, what it has picked up. `up` is 0 at the horizon and 1 at the top.
const FUNNEL = `
vec3 twister(vec3 col, float x, float up) {
  const float BASE = .50;
  float mid = -.035 + .012 * sin(uTime * .11);
  float away = x - mid;
  vec3 dark = mix(vec3(.018, .032, .055), vec3(.17, .20, .23), uDay);
  vec3 edge = mix(vec3(.16, .22, .31), vec3(.50, .55, .57), uDay);
  // The clearing behind it, which it stands dark against.
  col = mix(col, low * mix(1.25, 1.06, uDay) * vec3(.94, 1.05, .96), uFunnel * .62 * exp(-up * up * 9.) * exp(-away * away * 7.));

  // The wall cloud, lowest over the funnel.
  float rag = noise(vec2(x * 13. - uTime * .10, up * 9.)) - .5;
  float wall = smoothstep(-.03, .10, up - (BASE - .07 + away * away * 3.2 + rag * .10)) * smoothstep(1.02, .55, up);
  col = mix(col, mix(dark * 1.25, edge, clamp(.12 + rag * .5, 0., 1.)), wall * uFunnel * .80 * exp(-away * away * 5.));

  float tip = mix(BASE, mix(.25, -.05, uTouch), uFunnel);
  if (up < BASE + .10) {
    float t = clamp((up - tip) / (BASE - tip), 0., 1.2);
    // It leans, and its foot trails and wanders.
    float bend = mid + .075 * (1. - t) * (1. - t) + .010 * sin(up * 17. - uTime * 1.5) * (1.1 - t);
    float wide = mix(.0035, .015, uTouch) + .030 * t + .085 * t * t * t * t;
    float d = (x - bend) / wide;
    if (abs(d) < 1.5) {
      // Wrapped round it and turning: the far side comes round again.
      float turn = asin(clamp(d, -1., 1.));
      float n = noise(vec2(turn * 1.5 - uTime * 3.4, up * 24. + turn * 1.3)) * .6 + noise(vec2(turn * 3.4 - uTime * 5., up * 60. + turn * 2.)) * .4;
      float body = smoothstep(1.12, .74, abs(d) + (n - .5) * .5) * smoothstep(tip - .015, tip + .05, up) * smoothstep(BASE + .10, BASE - .02, up);
      vec3 c = mix(dark, edge, clamp(.20 + d * .34 + (n - .5) * 1.0, 0., 1.));
      col = mix(col, c, body * mix(.82, .97, uTouch) * uFunnel);
    }
  }
  // Dirt and wreckage thrown up around the foot.
  if (uTouch > .01 && up < .30) {
    vec2 q = vec2((x - mid - .070) / .105, (up - .045) / .135);
    float n = fbm(vec2(q.x * 2.2 - uTime * 1.6 * (1. - .4 * q.y), q.y * 2.4 - uTime * .7));
    float cloud = smoothstep(1.15, .45, length(q) + (n - .5) * 1.2);
    col = mix(col, mix(dark * vec3(1.25, 1.1, .9), edge * vec3(1.0, .92, .80), clamp(n * 1.3 - .25, 0., 1.)), cloud * .90 * uTouch * uFunnel);
  }
  return col;
}
`

const SKY = `
vec3 heavens(vec2 p, float x) {
  float up = clamp((p.y - uHorizon) / (1. - uHorizon), 0., 1.);

  // Open sky: deep blue overhead, bright toward the ground.
  vec3 top = mix(vec3(.016, .055, .19), vec3(.05, .33, .74), uDay);
  // Under a storm: slate above, with the light still coming in underneath.
  top = mix(top, mix(vec3(.03, .065, .13), vec3(.13, .21, .29), uDay), over * (.45 + .55 * storm));
  vec3 col = mix(low, top, pow(up, .62));

  // The sun, up on the right where no words are, and the wash of light around it.
  vec2 sun2 = vec2(x - .30 * uRes.x / uRes.y, p.y - .84);
  float shine = smoothstep(.55, 1., uDay) * (1. - over);
  col += shine * (vec3(.30, .32, .26) * exp(-14. * dot(sun2, sun2)) + vec3(1., .95, .8) * exp(-420. * dot(sun2, sun2)));

  // Stars, where there is open sky for them.
  if (uDay < .4) {
    vec2 g = p * 62.;
    float s = hash(floor(g));
    float star = smoothstep(.09, .0, length(fract(g) - .5)) * step(.965, s);
    col += star * (1. - uDay * 2.5) * (1. - over) * smoothstep(.15, .6, up) * (.5 + .5 * sin(uTime * 1.3 + s * 90.));
  }

  vec3 lit = mix(vec3(.46, .60, .80), vec3(1.), uDay);
  lit += dusk * vec3(.12, -.09, -.17);
  vec3 shade = mix(vec3(.08, .16, .29), vec3(.55, .71, .86), uDay);
  shade += dusk * vec3(.02, -.12, -.06);
  lit = mix(lit, mix(vec3(.30, .42, .57), vec3(.66, .74, .79), uDay), storm);
  shade = mix(shade, mix(vec3(.03, .065, .125), vec3(.14, .20, .26), uDay), max(storm, over * .5));

  // Heaped clouds, seen from the side, until the ceiling below closes over them.
  float open = 1. - smoothstep(.80, .95, over) * smoothstep(.30, .42, up);
  if (open > 0. && up > .02) {
    float fair = 1. - smoothstep(.75, 1., uCloud) * .55;
    vec2 c = vec2(x * 1.25 + uDrift * .5, up * 1.9);
    c += .25 * fbm(c * 2. + 9.);
    float d = heap(c);
    float shape = mix(.60, .40, uCloud) + .12 * abs(up - .42);
    float cover = smoothstep(shape, shape + .10, d) * smoothstep(.02, .16, up) * fair * open;
    if (cover > .003) {
      float light = clamp(.60 + (d - heap(c + vec2(.07, .10))) * 3.4 + (d - shape) * .5, 0., 1.);
      col = mix(col, mix(shade, lit, light), cover * .96);
    }
  }

  // The ceiling: the same clouds overhead, running away to the horizon.
  if (over > .01) {
    float far = 1. / (up + .13);
    vec2 q = vec2(x * far * .62 + uDrift, far * .85);
    float n = fbm(q + .55 * fbm(q * 1.7 + uDrift * .3));
    float lift = fbm(q + vec2(.16, .24)) - n;
    float roll = clamp(.42 + lift * 2.6 + (n - .5) * .9, 0., 1.);
    vec3 under = mix(shade, lit, roll * mix(.95, .62, storm));
    // A cold green cast deep inside a bad one.
    under = mix(under, under * vec3(.86, 1.06, 1.0), storm * .6);
    col = mix(col, under, over * smoothstep(.02, .30, up + (n - .5) * .22));
  }

  // The storm still to come: a wall of cloud standing on the horizon.
  if (uLoom > .01 && up < uLoom * .50 + .24 - .10 * x) {
    float edge = fbm(vec2(x * 1.7 + uDrift * .25, 3.)) * .20 + heap(vec2(x * 3.2 + uDrift * .25, up * 3.4)) * .20;
    float wall = uLoom * .50 + edge - .16 - .10 * x;
    float in_ = smoothstep(.0, .055, wall - up);
    vec2 v = vec2(x * 2.1 + uDrift * .25, up * 3.6);
    float body = heap(v) - heap(v + vec2(-.06, .16));
    vec3 deep = mix(vec3(.025, .055, .11), vec3(.15, .24, .34), uDay);
    vec3 rim = mix(vec3(.34, .47, .64), vec3(.82, .88, .92), uDay) + dusk * vec3(.12, .0, -.08);
    float crown = smoothstep(.16, .0, wall - up);
    vec3 bank = mix(deep, rim, clamp(crown * .80 + body * 1.05 + .06, 0., 1.));
    // Rain shafts and pale light under its base.
    bank = mix(mix(low * .62, deep, .35), bank, smoothstep(.0, .13, up));
    col = mix(col, bank, in_ * .95);
  }

  if (uFunnel > .01) col = twister(col, x, up);

  // Lightning lights the cloud around it.
  if (uFlash > .001) {
    float near = exp(-3.2 * abs(x - uFlashX)) * (.35 + .65 * up);
    col += uFlash * near * vec3(.62, .68, .88) * (.4 + heap(vec2(x * 2.6, up * 3.)) * .9);
  }

  float haze = mix(.10, .82, uFog);
  return mix(col, low, haze * exp(-up * mix(9., 1.8, uFog)));
}
void main() {
  vec2 p = gl_FragCoord.xy / uRes.y;
  float x = p.x - .5 * uRes.x / uRes.y;
  air();
  vec3 col = beyond(p.y > uHorizon - .01 ? heavens(p, x) : low, p, x);
  col += (hash(gl_FragCoord.xy + fract(uTime)) - .5) / 255.;
  gl_FragColor = vec4(col, 1.);
}`

// The broad patterns of the ground: r patches of paler grass, g mottling, b the shadows of the
// clouds, a the gusts running over it. Across the view, and down from the crest by `deep`.
const DEEPEST = '.75'
const LIE = `
void main() {
  vec2 at = gl_FragCoord.xy / uRes;
  float x = (at.x - .5) * uAspect, deep = at.y * ${DEEPEST};
  float down = deep * deep / uHorizon;
  gl_FragColor = vec4(
    fbm(vec2(x * 2.6, deep * 4.4)),
    fbm(vec2(x * 3.2, down * 5.)),
    smoothstep(.45, .7, fbm(vec2(x * 1.3 + uDrift * 1.4, down * 1.2))),
    noise(vec2(x * 2.4 - uSway * 1.1, deep * 4. + uSway * .2)));
}`

const GROUND = `
uniform sampler2D uSky, uLie;
void main() {
  vec2 p = gl_FragCoord.xy / uRes.y;
  float x = p.x - .5 * uAspect;
  air();
  lie = texture2D(uLie, vec2(x / uAspect + .5, sqrt(max(0., crestAt(x) - p.y)) / ${DEEPEST}));
  vec3 col = near(behind(texture2D(uSky, gl_FragCoord.xy / uRes).rgb, p, x), p, x);
  col = stand(col, p, x);
  col += (hash(gl_FragCoord.xy + fract(uTime)) - .5) / 255.;
  gl_FragColor = vec4(col, 1.);
}`

// Grass, blade by blade. It stands in rows from the crest down to our feet, each row a little
// bigger than the one behind it, and a gust leans it over in waves. Nothing under `uCut` is
// in view, so what's there is only the color of grass.
const GRASS = `
uniform float uCut;
vec4 lie;
const float SMALL = .0085, GROWS = .135, STEP = .02565;

float tuftAt(float u, float row) {
  float i = floor(u), f = u - i;
  return mix(hash(vec2(i, row)), hash(vec2(i + 1., row)), f * f * (3. - 2. * f)) - .5;
}
// d is how far below the crest; above it, cover says where a tip stands against the sky.
vec3 meadow(float x, float d, out float cover) {
  cover = 0.;
  float deep = sqrt(max(d, 0.));
  float patches = lie.r, wave = lie.a;
  float fine = noise(vec2(x * 46., deep * 60.));

  vec3 stem = mix(vec3(.225, .450, .085), vec3(.345, .530, .100), patches);
  vec3 tip = mix(vec3(.520, .770, .170), vec3(.790, .870, .300), smoothstep(.32, .72, patches + (fine - .5) * .35));
  // Pale undersides, where a gust turns the blades over.
  tip = mix(tip, vec3(.66, .78, .42), uGust * smoothstep(.45, .8, wave) * .55);

  // Too far off to tell the blades apart, it's their color together.
  float sharp = smoothstep(.7, 2.2, uRes.y * (SMALL + GROWS * max(d, 0.)) * .27 * .236);
  if (gl_FragCoord.y < uCut * uRes.y) sharp = -1.;
  vec3 blur = mix(stem, tip, .46 + .30 * (fine - .5));
  if (sharp < 1.) blur *= .86 + .22 * noise(vec2(x * 210., d * 420.));
  float broad = .78 + .48 * patches;
  if (sharp < 0.) return blur * broad;

  // From the nearest row back, until nothing more shows between the blades.
  vec3 g = vec3(0.);
  float gust = uGust * (.35 + 1.05 * wave) + .10 * sin(uTime * 1.3 + x * 7. + deep * 11.);
  float row = floor(log(1. + max(d, 0.) * GROWS / SMALL) / STEP) + 6.;
  float size = SMALL * exp(row * STEP);
  for (int i = 0; i < 7; i++) {
    float t = ((size - SMALL) / GROWS - d) / size;
    if (t < 0. || cover > .98) break;
    if (t < 1.) {
      float cell = size * .27;
      float soft = 1.1 / (uRes.y * cell);
      // Every tuft has a way of its own that it falls.
      float tuft = tuftAt(x * .062 / size + row * 5.3, row) * .75;
      float lean = gust + tuft * 1.7 * (1. - .6 * uGust);
      float shade = mix(.52, 1.06, smoothstep(.0, .65, t));
      float along = (x - lean * t * t * size) / cell + hash(vec2(row, 3.7)) * 31.;
      for (int k = 1; k >= 0; k--) {
        float u = along + float(k) * .5;
        vec2 r = slope(vec2(floor(u) + .5, row * 2. + float(k) + 11.));
        float s = t / (.68 + .20 * r.x + .30 * tuft);
        float off = fract(u) - .5 - r.x * .16 - r.y * .27 * s * s;
        float wide = .118 * (1. - s * s * .92) + .012;
        float a = smoothstep(wide + soft, wide - soft, abs(off)) * step(s, 1.) * (1. - cover);
        if (a > 0.) {
          vec3 c = mix(stem, tip, s * s * .75 + s * .25);
          // No two quite the same green, and a few gone to straw.
          c *= 1. + r.y * .20;
          c = mix(c, c * vec3(1.35, 1.04, .72), max(0., r.x) * .55);
          c = mix(c, vec3(.80, .72, .40), step(.88, r.y) * .75 * s);
          // Round: one side toward the light, and a crease down the middle.
          c *= 1. + .26 * clamp(off / wide, -1., 1.) - .10 * smoothstep(.35, .0, abs(off) / wide);
          g += c * shade * a;
          cover += a;
        }
      }
    }
    row -= 1.;
    size *= .97467614; // exp(-STEP)
  }
  g += vec3(.105, .205, .045) * (1. - cover);
  return mix(blur, g, mix(.30, 1., sharp)) * broad;
}
`

// Green hills, one behind the other.
const HILL = `
float hill(float x) { return uHorizon + .034 * sin(x * 1.5 + .5) + .010 * sin(x * 4.1 + 1.); }
// Snow lies in drifts on it but never raises it: a storm goes by in seconds here, and the hill would
// be seen to grow.
float crestAt(float x) { return hill(x); }
// Drifts: long backs with a sharp lip, as wind leaves them. A calm fall only rolls a little.
float drift(vec2 q) {
  float n = 1. - abs(noise(q + .4 * noise(q * 1.7 + 5.)) * 2. - 1.);
  return n * n * .75 + noise(q * 2.3 + 11.) * .25;
}
vec3 near(vec3 col, vec2 p, float x) {
  float h = crestAt(x);
  float d = h - p.y;
  if (d < -SMALL) return col;
  float down = clamp(d / max(h, .001), 0., 1.);
  float mottle = lie.g;
  float tips = 0., lies = 1.;
  vec3 g = mix(vec3(.93, .96, 1.), vec3(.70, .80, .90), down * .7) * (.90 + .16 * mottle) * snowGlow;
  // Wet snow is grey, and darkest where the water stands.
  g *= mix(vec3(1.), vec3(.74, .80, .85), uSlush * smoothstep(.25, .75, mottle));
  if (uPile > .01 && d > -px) {
    float deep = sqrt(max(d, 0.));
    vec2 q = vec2(x * mix(5.2, 2.6, down) + deep * 1.5, deep * 9.);
    float here = drift(q);
    float light = clamp((here - drift(q + vec2(.16, -.12))) * 2.6, -1., 1.);
    // The far ones are small and pale with distance.
    float tall = smoothstep(.0, .55, uPile) * smoothstep(.0, .10, deep) * mix(.30, 1., uBlown);
    vec3 lee = vec3(.75, .84, .95), sun = vec3(1.10, 1.08, 1.05);
    g *= mix(vec3(1.), light < 0. ? lee : sun, abs(light) * tall);
    g *= mix(1., .90 + .16 * here, tall);
  }
  if (uGround < 1.) {
    vec3 grass = meadow(x, d, tips) * mix(1.10, .86, pow(down, .6));
    // Cloud shadows sliding over it.
    grass *= 1. - .34 * lie.b * uCloud * (1. - over);
    // Snow fills in between the blades first and buries them last.
    lies = smoothstep(.0, .35, uGround * 1.45 - (dot(grass, vec3(.5, .8, .2)) * .55 + mottle * .55));
    g = mix(grass * glow, g, lies);
  }
  g = mix(g, g * vec3(.62, .84, 1.20), (1. - uDay) * .9);
  g += uFlash * .22 * vec3(.6, .7, .9);
  g = mix(g, low * mix(.9, 1., uDay), mix(.14, .85, uFog) * exp(-down * mix(10., 2.4, uFog)));
  // The ridge is ragged too: packed low down, single tips above.
  float ragged = d > px ? SMALL : SMALL * (.18 + .55 * noise(vec2(x * 330., 1.))) * (1. - lies);
  return mix(col, g, max(smoothstep(-px, px, d + ragged), tips * (1. - lies)));
}
`
const FAR_HILL = `
float farHill(float x) { return uHorizon + .030 + .016 * sin(x * 2.3 + 2.4) + .008 * sin(x * 6.7); }
vec3 beyond(vec3 col, vec2 p, float x) {
  float inFar = smoothstep(px, -px, p.y - farHill(x));
  if (inFar <= 0.) return col;
  vec3 g = mix(vec3(.30, .55, .36) * glow, vec3(.84, .90, .95) * snowGlow, uGround);
  return mix(col, mix(g, low, mix(.42, .92, uFog)), inFar);
}
`

// Mountains: the Tetons, from a picture of how their ground lies (scripts/storm-range.py, which
// SPAN and RISE have to match). Red is the light it takes, green its height, blue how level it is.
const RANGE = `
uniform sampler2D uRange;
const float SPAN = 2.2, RISE = .2;
vec3 peaks(vec3 col, vec2 p, float x) {
  float up = p.y - uHorizon + .012;
  if (up < 0. || up > RISE) return col;
  // On a view wider than the picture it turns round at the ends and comes back.
  vec4 land = texture2D(uRange, vec2(1. - abs(mod(x / SPAN + .5, 2.) - 1.), up / RISE));
  if (land.a < .004) return col;
  // Under cloud no side has the sun, and the shapes are softer.
  float light = mix(.56, land.r, mix(1., .62, over));
  float high = land.g + (noise(vec2(x * 90., p.y * 120.)) - .5) * .04;
  vec3 rock = mix(vec3(.17, .20, .24), vec3(.66, .63, .60), light);
  vec3 woods = mix(vec3(.10, .17, .16), vec3(.38, .45, .32), light);
  vec3 g = mix(woods, rock, smoothstep(.36, .56, high - (land.b - .75) * .25)) * glow;
  // Snow keeps to the tops and the gentler ground, then to all but the cliffs.
  float lies = mix(smoothstep(.50, .70, high + (land.b - .70) * .55), smoothstep(.30, .56, land.b + high * .12), uGround);
  g = mix(g, mix(vec3(.44, .55, .72), vec3(.98, .985, .995), min(1., light * 1.12)) * snowGlow, lies);
  g = mix(g, g * vec3(.62, .84, 1.20), (1. - uDay) * .8);
  g += uFlash * .25 * vec3(.6, .7, .9);
  // The air between, thickest at the foot. At night it's thin, or it would grey them out.
  float haze = .20 + .10 * over + .36 * exp(-land.g * 6.5);
  g = mix(g, low, clamp(haze * mix(.55, 1., uDay) + uFog * mix(.45, .80, max(uDay, uFog)), 0., 1.));
  // Cloud comes down over the tops in bad weather.
  return mix(col, g, land.a * (1. - .55 * over * storm * smoothstep(.62, 1., land.g)));
}
`

// A shore: sea out to a flat horizon, breakers rolling in, and sand. `uSpot` is where the
// beach rises to a dune, or on a cold coast to a headland.
const SHORE = `
float shore(float x) {
  float t = x - uSpot;
  return uHorizon - .018 - .15 * (1. - exp(-2.6 * max(0., .06 - t))) + .005 * sin(x * 5.)
    + (1. - uWarm) * .040 * smoothstep(-.13, .02, t);
}
// Where waves run up the shore: the open beach, and not a headland, whose edge has to lie still.
float washed(float x) {
  float t = x - uSpot;
  return mix(1. - smoothstep(-.25, -.15, t), 1. - smoothstep(-.05, .10, t), uWarm);
}
`
const SEA = `
vec3 beyond(vec3 col, vec2 p, float x) {
  float down = uHorizon - p.y;
  float in_ = smoothstep(px, -px, -down);
  if (in_ <= 0.) return col;
  // The water as a plane running away from us: away is how far out it is.
  float away = .16 / (down + .006);
  vec2 q = vec2(x * away, away);
  float calm = smoothstep(.0, .05, down);
  float t = uTime * (.35 + .5 * uGust);
  float swell = noise(vec2(q.x * 2.2 + 3., q.y * 5. + t * 1.6)) * .6 + noise(vec2(q.x * 7. - t * .4, q.y * 14. + t * 2.6)) * .4;
  float chop = noise(vec2(q.x * 19. + t, q.y * 34. + t * 3.4));
  vec3 deep = mix(mix(vec3(.03, .10, .15), vec3(.09, .30, .38), uDay), mix(vec3(.02, .11, .19), vec3(.02, .38, .56), uDay), uWarm);
  vec3 shoal = mix(mix(vec3(.05, .15, .19), vec3(.24, .46, .47), uDay), mix(vec3(.04, .20, .27), vec3(.16, .72, .72), uDay), uWarm);
  float s = max(0., p.y - shore(x));
  vec3 sea = mix(deep, shoal, exp(-s * 17.) * (1. - .55 * storm));
  sea = mix(sea, vec3(dot(sea, vec3(.3, .5, .2))) * vec3(.80, .98, 1.02), .55 * storm + .25 * over);
  sea *= mix(1., .74, storm);
  // The faces of the waves turn dark, their backs give the sky back.
  sea *= 1. + (swell - .5) * calm * (.55 + .8 * uGust);
  sea += low * smoothstep(.56, .80, swell * .6 + chop * .4) * .30 * calm;
  sea = mix(sea, low * .92, .62 * exp(-down * 26.));
  // The low sun, or the moon, on the water.
  float path = exp(-pow((x - .30 * uRes.x / uRes.y) / (.035 + down * .7), 2.));
  sea += path * (1. - over) * smoothstep(.52, .72, chop) * mix(vec3(.20, .27, .36), vec3(.62, .60, .50), uDay) * .8;
  // White horses, once the wind is up.
  float cap = smoothstep(mix(.92, .60, uGust), mix(1., .78, uGust), swell * .55 + chop * .55) * smoothstep(.22, .5, uGust);
  vec3 foam = mix(vec3(.42, .52, .64), vec3(.97, .99, 1.), uDay) * mix(1., .80, storm);
  sea = mix(sea, foam, cap * .80 * smoothstep(.0, .03, down));
  // Breakers: lines of surf that come in and spread out.
  float bend = noise(vec2(x * 5.5, 2.)) * 3.2 + noise(vec2(x * 19., uTime * .25)) * 1.1;
  float roll = .5 + .5 * sin(s * mix(150., 96., uGust) + bend + uTime * (.75 + .55 * uGust));
  float surf = pow(roll, mix(9., 3.6, uGust)) * exp(-s * mix(30., 13., uGust)) * smoothstep(.22, .55, noise(vec2(x * 30., s * 90. + uTime * .6)) + .22);
  sea = mix(sea, foam, clamp(surf * (.75 + .5 * uGust), 0., .95) * mix(washed(x), 1., uWarm));
  sea += uFlash * .25 * vec3(.6, .7, .9);
  sea = mix(sea, low, mix(.05, .90, uFog) * exp(-down * mix(24., 3., uFog)));
  return mix(col, sea, in_);
}
`
const BEACH = `
float crestAt(float x) { return shore(x); }
// Dry sand is all small heaps and dents, from feet and wind.
float heaps(vec2 at) {
  float big = noise(at * 13.), small = noise(at * 31. + 7.);
  return big * .40 + (1. - abs(small * 2. - 1.)) * .20 + noise(at * 70.) * .13;
}
// How high the water stands now: the last of each wave, sliding up the sand and back.
float waterline(float x) {
  float wash = .0045 * (1. + 1.6 * uGust) * sin(uTime * (.75 + .55 * uGust) + noise(vec2(x * 5.5, 2.)) * 3.2);
  return shore(x) + (wash + .004 * (noise(vec2(x * 26., uTime * .2)) - .5)) * washed(x);
}
vec3 near(vec3 col, vec2 p, float x) {
  float line = shore(x);
  float edge = waterline(x);
  float in_ = smoothstep(px, -px, p.y - edge);
  if (in_ <= 0.) return col;
  // The sand lies still: it's measured from the shoreline, and only the foam from the wave.
  float lies = line - p.y;
  float down = max(0., lies);
  // Where this is on the ground, so that what lies there gets smaller as it goes away from us.
  float under = max(.02, uHorizon + .045 - p.y);
  vec2 at = vec2(x, 1.) * (.2 / under);
  float close = smoothstep(.05, .26, under);
  // Grains: a few dark or pale ones among the rest.
  float speck = hash(floor(gl_FragCoord.xy));
  float grain = speck * .5 + noise(gl_FragCoord.xy * .45) * .5;
  float dunes = fbm(at * 3.2);
  // The light comes in low from the right and catches one side of every heap.
  float damp = exp(-down * 26.);
  float relief = (heaps(at) - heaps(at + vec2(.016, -.007))) * mix(.35, 1., close) * (1. - damp);
  vec3 dry = mix(vec3(.76, .67, .52), vec3(.95, .82, .60), uWarm);
  vec3 sand = dry * (.84 + .20 * dunes);
  sand *= 1. + clamp(relief * 1.5, -.20, .18) * mix(1., .75, over);
  sand *= 1. + (grain - .5) * mix(.10, .24, close);
  sand *= 1. - .22 * step(.985, speck) * close;
  // The tide's last line: weed and bits of shell.
  float tide = (noise(vec2(x * 7., 4.)) - .5) * .035 + .052;
  float litter = smoothstep(.007, .0, abs(down - tide)) * smoothstep(.56, .74, noise(at * vec2(60., 46.)));
  float beach = smoothstep(.12, -.02, x - uSpot);
  float wet = exp(-max(0., line - p.y - .004) * mix(70., 34., uGust)) * beach;
  sand = mix(sand, dry * .46 + low * .16, wet * .85);
  sand = mix(sand, vec3(.27, .22, .15), litter * beach * .55);
  // A cold headland is grass, down to the rocks.
  float turf = (1. - uWarm) * smoothstep(-.13, -.03, x - uSpot + (dunes - .5) * .12) * smoothstep(.16, .03, down - (dunes - .5) * .1);
  if (turf > .01) {
    float tips;
    sand = mix(sand, meadow(x, down, tips) * vec3(1.06, .98, 1.10), turf);
  }
  vec3 g = sand * glow;
  vec3 snowy = vec3(.90, .94, 1.) * (.92 + .12 * dunes + relief * .25) * snowGlow;
  g = mix(g, snowy, smoothstep(.10, .45, uGround * 1.3 - (dunes * .6 + grain * .2)) * (1. - wet));
  g = mix(g, g * vec3(.62, .84, 1.20), (1. - uDay) * .9);
  // Foam at the very edge.
  float froth = smoothstep(.009, .0, edge - p.y) * beach * mix(washed(x), 1., uWarm) * (.55 + .45 * noise(vec2(x * 90., uTime * .5)));
  g = mix(g, mix(vec3(.42, .52, .64), vec3(.98), uDay) * mix(1., .80, storm), froth * .85);
  g += uFlash * .20 * vec3(.6, .7, .9);
  g = mix(g, low, mix(.03, .80, uFog) * exp(-down * mix(12., 2.4, uFog)));
  return mix(col, g, in_);
}
`

// What the pier's legs do to the ground at their feet: ripples, foam and a reflection where there's
// water at this moment, and a shadow where it's sand. The legs themselves are drawn over this
// (scenery/coast.js), where legsOf() says what each one's three numbers are. `uPier` is how far
// right and how far down any of it reaches.
const LEGS = 45
const PILES = `
uniform vec3 uLegs[${LEGS}];
uniform vec2 uPier;
vec3 stand(vec3 col, vec2 p, float x) {
  if (p.y > uHorizon || x > uPier.x || p.y < uPier.y) return col;
  float mirror = 0., foam = 0., shade = 0.;
  for (int i = 0; i < ${LEGS}; i++) {
    vec3 leg = uLegs[i];
    // Measured in half widths, from the middle of the foot.
    vec2 q = vec2(x - leg.x, leg.y - p.y) / abs(leg.z);
    if (abs(q.x) > 5. || q.y < -2. || q.y > 12.) continue;
    float seed = leg.x * 61.;
    float ring = length(vec2(q.x, q.y / .34));
    // The waves pull the reflection from side to side, more the further down it reaches.
    float pull = (sin(q.y * 2.6 - uTime * 2.1 + seed) * .6 + sin(q.y * 5.3 + uTime * 3.3) * .4) * min(q.y * .16, .7) * (1. + uGust);
    mirror = max(mirror, smoothstep(1.15, .65, abs(q.x + pull)) * step(0., q.y) * exp(-q.y * .24));
    float wide = 1.42 + .20 * sin(uTime * 1.7 + seed);
    float torn = .55 + .45 * sin(q.x * 3.1 + uTime * 1.3 + seed) * sin(q.x * 1.7 - uTime * .9);
    foam = max(foam, smoothstep(.55, .0, abs(ring - wide)) * torn + smoothstep(1.35, .95, ring) * .55);
    // Away from the light, and close round the foot.
    float dim = smoothstep(1., .1, length(vec2((q.x + 1.9) / 2.9, q.y / .42)));
    shade = max(shade, step(0., leg.z) * max(dim * .42, smoothstep(1.7, .9, ring) * .40));
  }
  if (mirror + foam + shade < .004) return col;
  float above = p.y - waterline(x);
  float water = smoothstep(-px, px, above);
  // A shadow shows on dry sand. Close to the water it's lost in the wet and the foam.
  float dry = smoothstep(.004, .024, -above);
  float clearAir = 1. - .75 * uFog;
  col = mix(col, col * vec3(.40, .38, .38), mirror * .72 * water * clearAir);
  col = mix(col, mix(vec3(.42, .52, .64), vec3(.97, .99, 1.), uDay) * mix(1., .80, storm), clamp(foam, 0., 1.) * .62 * water * clearAir);
  return col * (1. - shade * dry * clearAir);
}
`

/** The shaders for a kind of place (utils/stormPlace.js), in the order they're drawn. */
export function shadersFor({ kind, peaks }) {
  const coast = kind === 'coast'
  const behind = !coast && peaks ? `${RANGE}\n#define behind peaks\n` : '\n#define behind(col, p, x) col\n'
  return {
    lie: COMMON + LIE,
    sky: COMMON + (coast ? SHORE + SEA : FAR_HILL) + FUNNEL + SKY,
    ground: COMMON + (coast ? SHORE + GRASS + BEACH + PILES : `${GRASS}${HILL}\n#define stand(col, p, x) col\n`) + behind + GROUND,
  }
}
