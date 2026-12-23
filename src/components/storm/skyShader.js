// The sky, the clouds and the ground, for one fragment of the view. Heights are measured in
// view heights from the bottom; hill(), pileAt() and shore() are matched in scenery/shared.js, which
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
  vec3 col = near(texture2D(uSky, gl_FragCoord.xy / uRes).rgb, p, x);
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
float pileAt(float x) { return uPile * (.030 + .0065 * sin(x * 7. + 1.) + .0030 * sin(x * 17. + 2.)); }
float crestAt(float x) { return hill(x) + pileAt(x); }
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
float farHill(float x) { return uHorizon + .030 + .010 * uPile + .016 * sin(x * 2.3 + 2.4) + .008 * sin(x * 6.7); }
vec3 beyond(vec3 col, vec2 p, float x) {
  float inFar = smoothstep(px, -px, p.y - farHill(x));
  if (inFar <= 0.) return col;
  vec3 g = mix(vec3(.30, .55, .36) * glow, vec3(.84, .90, .95) * snowGlow, uGround);
  return mix(col, mix(g, low, mix(.42, .92, uFog)), inFar);
}
`

// Mountains: a far range with snow on it and a wooded one in front.
const RANGES = `
float crest(float x, float seed) {
  float s = 0., a = .5, f = 1.;
  for (int i = 0; i < 5; i++) {
    float n = 1. - abs(noise(vec2(x * f + seed, seed * 1.73 + float(i) * 7.1)) * 2. - 1.);
    s += a * n * n;
    f *= 2.07;
    a *= .46;
  }
  return s;
}
float peak(float x, float at, float tall, float steep) {
  float d = abs(x - at);
  return tall - steep * d / (1. + 1.4 * d);
}
float peaks(float x) {
  float h = max(max(peak(x, -.035, .232, .95), peak(x, .150, .186, 1.05)), max(peak(x, -.195, .150, .80), peak(x, -.40, .172, .72)));
  h = max(h, max(max(peak(x, -.63, .150, .62), peak(x, .345, .222, .90)), max(peak(x, .56, .180, .80), peak(x, .80, .205, .70))));
  return uHorizon + h - .036 + .092 * crest(x * 4.6 + 2.35, 4.2);
}
float woods(float x) { return uHorizon + .002 + .085 * crest(x * 2.3 + 8.4, 9.1); }
vec3 beyond(vec3 col, vec2 p, float x) {
  float top = peaks(x);
  float in_ = smoothstep(px, -px, p.y - top);
  if (in_ > 0.) {
    float down = top - p.y;
    // Which way the rock faces, from how the crest above it leans: broad planes lower down.
    float wide = .006 + down * .42;
    float wander = (noise(vec2(x * 13., p.y * 17.)) - .5) * .05;
    float lean = (peaks(x + wander - wide) - peaks(x + wander + wide)) / wide;
    float rough = heap(vec2(x * 11. + down * 5., p.y * 15.)) - heap(vec2(x * 11. + down * 5. + .22, p.y * 15. + .16));
    float light = clamp(.50 + lean * .55 + rough * 1.15, 0., 1.);
    float up = p.y - uHorizon;
    vec3 rock = mix(vec3(.17, .22, .31), vec3(.58, .57, .56), light) * glow;
    vec3 slope = mix(vec3(.10, .20, .19), vec3(.30, .44, .30), light) * glow;
    rock = mix(slope, rock, smoothstep(.045, .115, up + (rough + lean * .1) * .10));
    vec3 snow = mix(vec3(.48, .60, .80), vec3(.99, .99, 1.), light) * snowGlow;
    float lies = mix(.112, -.02, uGround);
    float cover = smoothstep(lies - .012, lies + .030, up + rough * .11 + (noise(vec2(x * 42., p.y * 26.)) - .5) * .05);
    vec3 g = mix(rock, snow, cover * (1. - .55 * smoothstep(.72, 1., abs(lean)) * (1. - uGround)));
    g = mix(g, g * vec3(.62, .84, 1.20), (1. - uDay) * .8);
    g += uFlash * .25 * vec3(.6, .7, .9);
    // The air between, thickest at the foot, and cloud down over the tops in bad weather.
    g = mix(g, low, clamp(mix(.16, .97, uFog) + .34 * exp(-max(0., up) * 15.), 0., 1.));
    float lid = over * smoothstep(.10, .25, up + (fbm(vec2(x * 3. + uDrift, p.y * 6.)) - .5) * .26) * mix(.35, .90, storm);
    col = mix(col, g, in_ * (1. - lid));
  }
  float edge = woods(x);
  // Tree tops along the ridge.
  float trees = .0075 * abs(fract(x * 62. + noise(vec2(x * 40., 1.)) * 1.4) * 2. - 1.) * (.5 + noise(vec2(x * 90., 5.)));
  float inWoods = smoothstep(px, -px, p.y - edge - trees);
  if (inWoods > 0.) {
    float d = edge - p.y;
    float n = noise(vec2(x * 120., p.y * 95.)) * .6 + noise(vec2(x * 34., p.y * 30.)) * .4;
    vec3 g = mix(vec3(.07, .19, .16), vec3(.21, .40, .23), n) * glow;
    g = mix(g, vec3(.80, .87, .95) * snowGlow, clamp(uGround * 1.2, 0., 1.) * smoothstep(.36, .62, n) * .85);
    g = mix(g, g * vec3(.62, .84, 1.20), (1. - uDay) * .8);
    g += uFlash * .18 * vec3(.6, .7, .9);
    g = mix(g, low, clamp(mix(.14, .93, uFog) + .18 * smoothstep(.0, .07, d), 0., 1.));
    col = mix(col, g, inWoods);
  }
  return col;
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
  sea = mix(sea, foam, clamp(surf * (.75 + .5 * uGust), 0., .95));
  sea += uFlash * .25 * vec3(.6, .7, .9);
  sea = mix(sea, low, mix(.05, .90, uFog) * exp(-down * mix(24., 3., uFog)));
  return mix(col, sea, in_);
}
`
const BEACH = `
float crestAt(float x) { return shore(x); }
vec3 near(vec3 col, vec2 p, float x) {
  // The last of each wave, sliding up the sand and back.
  float wash = .0045 * (1. + 1.6 * uGust) * sin(uTime * (.75 + .55 * uGust) + noise(vec2(x * 5.5, 2.)) * 3.2);
  float line = shore(x);
  float edge = line + (wash + .004 * (noise(vec2(x * 26., uTime * .2)) - .5)) * smoothstep(.10, -.05, x - uSpot);
  float in_ = smoothstep(px, -px, p.y - edge);
  if (in_ <= 0.) return col;
  float down = max(0., edge - p.y);
  float grain = noise(gl_FragCoord.xy * .9) * .5 + noise(vec2(x * 160., down * 420.)) * .5;
  float dunes = fbm(vec2(x * 4.2, down * 13.));
  vec3 dry = mix(vec3(.64, .60, .52), vec3(.95, .84, .62), uWarm);
  vec3 sand = dry * (.80 + .30 * dunes + .12 * (grain - .5)) * mix(1.04, .86, smoothstep(.0, .3, down));
  // Ripples the wind leaves, running across it.
  sand *= 1. - .06 * smoothstep(.45, .75, noise(vec2(x * 9. + dunes * 3., down * 120.))) * smoothstep(.02, .06, down);
  float beach = smoothstep(.12, -.02, x - uSpot);
  float wet = exp(-max(0., line - p.y - .004) * mix(70., 34., uGust)) * beach;
  sand = mix(sand, dry * .46 + low * .16, wet * .85);
  // A cold headland is grass, down to the rocks.
  float turf = (1. - uWarm) * smoothstep(-.13, -.03, x - uSpot + (dunes - .5) * .12) * smoothstep(.16, .03, down - (dunes - .5) * .1);
  if (turf > .01) {
    float tips;
    sand = mix(sand, meadow(x, down, tips) * vec3(1.06, .98, 1.10), turf);
  }
  vec3 g = sand * glow;
  vec3 snowy = vec3(.90, .94, 1.) * (.92 + .12 * dunes) * snowGlow;
  g = mix(g, snowy, smoothstep(.10, .45, uGround * 1.3 - (dunes * .6 + grain * .2)) * (1. - wet));
  g = mix(g, g * vec3(.62, .84, 1.20), (1. - uDay) * .9);
  // Foam at the very edge.
  float froth = smoothstep(.009, .0, down) * beach * (.55 + .45 * noise(vec2(x * 90., uTime * .5)));
  g = mix(g, mix(vec3(.42, .52, .64), vec3(.98), uDay) * mix(1., .80, storm), froth * .85);
  g += uFlash * .20 * vec3(.6, .7, .9);
  g = mix(g, low, mix(.03, .80, uFog) * exp(-down * mix(12., 2.4, uFog)));
  return mix(col, g, in_);
}
`

/** The shaders for a kind of place (utils/stormPlace.js), in the order they're drawn. */
export function shadersFor({ kind, peaks }) {
  const coast = kind === 'coast'
  return {
    lie: COMMON + LIE,
    sky: COMMON + (coast ? SHORE + SEA : peaks ? RANGES : FAR_HILL) + FUNNEL + SKY,
    ground: COMMON + (coast ? SHORE + GRASS + BEACH : GRASS + HILL) + GROUND,
  }
}
