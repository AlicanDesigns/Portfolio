// The shaders of the hero: see Hero.tsx for what they show.

export const passVertex = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`

/** Drawn once: clouds (r), ridges (g), fine grain (b) and slow drifts (a), all without a seam. */
export const noiseFragment = /* glsl */ `
varying vec2 vUv;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p, float wrap) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash(mod(i, wrap)), b = hash(mod(i + vec2(1.0, 0.0), wrap)), c = hash(mod(i + vec2(0.0, 1.0), wrap)), d = hash(mod(i + 1.0, wrap));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p, float wrap) {
  float s = 0.0, k = 0.5;
  for (int i = 0; i < 7; i++) { s += noise(p, wrap) * k; p = p * 2.0 + 17.0 * 0.0; wrap *= 2.0; k *= 0.5; }
  return s;
}
void main() {
  vec2 p = vUv;
  vec2 bend = vec2(fbm(p * 4.0, 4.0), fbm(p * 4.0 + 2.0, 4.0)) - 0.5;
  float clouds = fbm((p + bend * 0.16) * 4.0, 4.0);
  float ridge = 0.0, k = 0.55, wrap = 5.0;
  vec2 q = (p + bend * 0.07) * 5.0;
  for (int i = 0; i < 6; i++) { ridge += (1.0 - abs(noise(q, wrap) * 2.0 - 1.0)) * k; q *= 2.0; wrap *= 2.0; k *= 0.5; }
  gl_FragColor = vec4(clouds, ridge, fbm(p * 24.0, 24.0), fbm(p * 2.0, 2.0));
}`

const common = /* glsl */ `
uniform float uTime;
uniform vec3 uEye;
uniform vec3 uCore;
uniform float uFire;
uniform vec3 uWisp;
uniform float uWispOn;
uniform float uWave;
uniform vec3 uWaveAt;
uniform float uBorn;
uniform sampler2D uNoise;

const vec3 EMBER = vec3(1.0, 0.36, 0.13);
const vec3 GOLD = vec3(1.0, 0.66, 0.34);
const vec3 ASH = vec3(0.035, 0.052, 0.085);

/** The air in this direction, without clouds. Everything far away fades into it. */
vec3 air(vec3 d) {
  vec3 c = mix(vec3(0.036, 0.07, 0.105), vec3(0.005, 0.013, 0.028), smoothstep(-0.05, 0.6, d.y));
  float near = max(dot(d, normalize(uCore - uEye)), 0.0);
  c += vec3(1.0, 0.45, 0.17) * (pow(near, 10.0) * 0.1 + pow(near, 40.0) * 0.4) * uFire;
  c += GOLD * pow(near, 210.0) * 0.75 * uFire;
  return c;
}
vec3 wispLight(vec3 p, vec3 n) {
  vec3 l = uWisp - p;
  float d = length(l);
  return GOLD * uWispOn * (0.25 + 0.75 * max(dot(n, l / d), 0.0)) * 9.0 / (1.0 + d * d * 0.012 + d * 0.12);
}
/** Where the wave of the last click is now. */
float wave(vec3 p, float width) { float d = distance(p, uWaveAt) - uWave; return exp(-d * d / (width * width)) * step(0.01, uWave) * smoothstep(8.0, 60.0, distance(p, uEye) + 6.0); }
/** Distance hides things, and so do the clouds below. */
vec3 veil(vec3 c, vec3 p, float reach) {
  vec3 d = p - uEye;
  float far = length(d);
  float f = 1.0 - exp(-pow(far / reach, 1.45));
  float low = smoothstep(4.0, -34.0, p.y + (texture2D(uNoise, p.xz * 0.004 + uTime * 0.002).r - 0.5) * 22.0) * smoothstep(20.0, 60.0, far);
  vec3 a = air(d / far);
  a += GOLD * uWispOn * 0.5 / (1.0 + pow(distance(p, uWisp) * 0.09, 2.0));
  a += EMBER * wave(p, 11.0) * 0.5;
  return mix(c, a * (1.0 + low * 0.35), max(f, low));
}
float waved(vec3 p) { return step(0.01, uWave) * smoothstep(0.0, 12.0, uWave - distance(p, uWaveAt)) * exp(-uWave * 0.0032); }
`

const herePass = /* glsl */ `varying vec3 vP; varying vec3 vN;`

// --- Sky --------------------------------------------------------------------

export const skyVertex = common + /* glsl */ `varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(uEye + position * 420.0, 1.0); }`
export const skyFragment = common + /* glsl */ `
varying vec3 vD;
void main() {
  vec3 d = normalize(vD);
  vec3 c = air(d);
  vec3 g = normalize(uCore - uEye);
  // Clouds that stream away from the monument, in two layers.
  float up = max(d.y + 0.12, 0.03);
  vec2 a = vec2(d.x / up * 0.16, -d.z / up * 0.09);
  float drift = uTime * 0.0035;
  float slow = texture2D(uNoise, a * 0.6 + vec2(drift, -drift)).r;
  float fine = texture2D(uNoise, a * 1.7 + slow * 0.22 + vec2(-drift * 1.6, drift)).r;
  float thick = smoothstep(0.4, 0.72, slow * 0.62 + fine * 0.46);
  float near = max(dot(d, g), 0.0);
  float lit = smoothstep(0.42, 0.62, fine) * (1.0 - thick * 0.45);
  vec3 cloud = mix(vec3(0.012, 0.018, 0.034), vec3(0.085, 0.1, 0.14), lit);
  cloud += EMBER * lit * (pow(near, 6.0) * 0.5 + pow(near, 26.0) * 1.0) * uFire;
  cloud += GOLD * pow(lit, 3.0) * pow(near, 50.0) * 1.5 * uFire;
  float show = thick * smoothstep(-0.02, 0.2, d.y);
  c = mix(c, cloud, show * 0.9);
  // Stars between them, away from the light.
  vec2 s = d.xy / (abs(d.z) + 0.2) * 90.0;
  vec2 cell = fract(s) - 0.5;
  float luck = fract(sin(dot(floor(s), vec2(12.98, 78.2))) * 43758.5);
  c += vec3(0.7, 0.82, 1.0) * step(0.965, luck) * smoothstep(0.12, 0.0, length(cell)) * (1.0 - show) * smoothstep(0.1, 0.5, d.y) * (0.4 + 0.4 * sin(uTime * 2.0 + luck * 900.0)) * 0.8;
  gl_FragColor = vec4(c * uBorn, 1.0);
}`

// --- City -------------------------------------------------------------------

export const cityVertex = herePass + /* glsl */ `
attribute vec4 aWall;
varying vec4 vWall;
void main() { vP = position; vN = normal; vWall = aWall; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
export const cityFragment = common + herePass + /* glsl */ `
varying vec4 vWall;
void main() {
  vec3 n = normalize(vN);
  float flat_ = step(0.75, abs(n.y));
  vec2 at = mix(vWall.xy, vP.xz, flat_);
  vec3 grain = texture2D(uNoise, at * 0.045 + vWall.w).rgb;
  vec3 close = texture2D(uNoise, at * 0.23).rgb;
  // Courses of stone.
  vec2 brick = at * vec2(0.42, 0.8);
  brick.x += floor(brick.y) * 0.5;
  vec2 gap = 0.5 - abs(fract(brick) - 0.5);
  float sharp = clamp(1.0 - distance(vP, uEye) * 0.006, 0.0, 1.0);
  float joint = mix(1.0, smoothstep(0.0, 0.07, min(gap.x * 1.6, gap.y)), sharp);
  float block = fract(sin(dot(floor(brick), vec2(12.7, 31.1))) * 4375.5);
  n = normalize(n + (vec3(close.r, close.g * 0.8, close.b) - 0.5) * 0.7 * sharp);
  vec3 stone = mix(vec3(0.05, 0.06, 0.082), vec3(0.15, 0.15, 0.165), grain.r) * (0.6 + 0.6 * grain.b) * mix(0.35, 1.0, joint) * (0.75 + 0.5 * mix(0.5, block, sharp)) * (0.6 + 0.8 * close.r);
  vec3 to = normalize(uCore - vP);
  float sun = max(dot(n, to), 0.0);
  vec3 c = stone * (vec3(0.16, 0.22, 0.34) * (0.55 + 0.45 * n.y) + EMBER * sun * 3.4 * uFire + GOLD * pow(sun, 4.0) * 2.0 * uFire);
  c += stone * wispLight(vP, n) * 1.6;
  // Edges against the light.
  vec3 v = normalize(uEye - vP);
  c += EMBER * pow(1.0 - max(dot(n, v), 0.0), 4.0) * max(dot(-v, to), 0.0) * 0.6 * uFire;
  if (vWall.z > 0.5 && vWall.z < 1.5) {
    // Tall pointed windows. Few are lit, until a wave comes by.
    vec2 size = vec2(2.3, 7.0);
    vec2 w = vec2(vWall.x, vWall.y) / size;
    vec2 id = floor(w);
    vec2 q = (fract(w) - 0.5) * size;
    float luck = fract(sin(dot(id + floor(vWall.w * 90.0), vec2(41.3, 289.1))) * 43758.5);
    float arch = max(abs(q.x) - 0.42, 0.0);
    float top = length(vec2(abs(q.x) + 0.55, max(q.y - 0.9, 0.0))) - 0.97;
    float inside = smoothstep(0.06, 0.0, max(arch, max(top, -q.y - 2.1)));
    float bars = smoothstep(0.03, 0.08, abs(q.x)) * smoothstep(0.03, 0.08, abs(fract(q.y * 0.7) - 0.5));
    float lamp = step(0.9, luck) * (0.7 + 0.3 * sin(uTime * (2.0 + luck * 3.0) + luck * 50.0)) + step(0.25, luck) * waved(vP) * 2.6 + wave(vP, 14.0) * 3.0;
    c = mix(c, vec3(0.006, 0.008, 0.014), inside * 0.85);
    c += mix(EMBER, GOLD, luck) * inside * bars * lamp * 2.1;
  }
  if (vWall.z > 1.5) c += GOLD * (0.05 + 0.25 * step(0.6, vWall.w) + waved(vP) * 3.0 + wave(vP, 14.0) * 3.0);
  c += (c * 3.0 + EMBER * 0.12) * wave(vP, 13.0) * 1.6;
  gl_FragColor = vec4(veil(c, vP, 178.0) * uBorn, 1.0);
}`

// --- Monument ---------------------------------------------------------------

export const plainVertex = herePass + /* glsl */ `void main() { vP = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
export const gateFragment = common + herePass + /* glsl */ `
uniform vec2 uEdge[10];
/** How far inside the outline of the logo. */
float inset(vec2 p) {
  float d = 1e9;
  for (int i = 0; i < 10; i++) {
    vec2 a = uEdge[i], e = uEdge[i == 9 ? 0 : i + 1] - a, w = p - a;
    vec2 q = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
    d = min(d, dot(q, q));
  }
  return sqrt(d);
}
/** The carving, as a height: mouldings along the edge, a field with tall pointed niches. */
float carved(vec2 p, out float niche) {
  float d = inset(p);
  float h = smoothstep(0.7, 1.1, d) * 0.5 - smoothstep(2.0, 2.3, d) * 0.7 + smoothstep(2.9, 3.2, d) * 0.45 - smoothstep(4.2, 4.6, d) * 0.6;
  vec2 cell = vec2(3.4, 11.5);
  vec2 q = vec2(p.x + floor(p.y / cell.y) * cell.x * 0.5, p.y);
  q = (fract(q / cell) - 0.5) * cell;
  float shape = max(abs(q.x) - 1.05, max(length(vec2(abs(q.x) + 1.1, max(q.y - 1.6, 0.0))) - 2.2, -q.y - 4.4));
  niche = smoothstep(0.12, -0.12, shape) * smoothstep(5.2, 6.4, d);
  float frame = smoothstep(0.5, 0.3, abs(shape - 0.32)) * smoothstep(5.2, 6.4, d);
  float ledge = smoothstep(0.55, 0.3, abs(abs(q.y) - cell.y * 0.5)) * smoothstep(4.6, 5.2, d);
  // Someone stands in each of them.
  float body = max(abs(q.x + 0.05) - 0.34 - max(-q.y, 0.0) * 0.07, abs(q.y + 1.5) - 2.2);
  float figure = smoothstep(0.14, -0.1, min(body, length(q - vec2(0.0, 1.15)) - 0.36)) * niche;
  return h + frame * 0.45 + ledge * 0.7 - niche * 1.1 + figure * 0.8;
}
void main() {
  vec3 n = normalize(vN);
  float front = step(0.7, abs(n.z));
  vec2 at = front > 0.5 ? vP.xy : vec2(vP.z, vP.x * 0.6 + vP.y);
  vec4 big = texture2D(uNoise, at * 0.0062);
  vec4 fine = texture2D(uNoise, at * 0.027 + 0.3);
  vec4 tiny = texture2D(uNoise, at * 0.11);
  float niche = 0.0, h = 0.0;
  vec3 bump = n;
  if (front > 0.5) {
    float other;
    h = carved(vP.xy, niche);
    float e = 0.22 + distance(vP, uEye) * 0.0006;
    bump = normalize(n + vec3(h - carved(vP.xy + vec2(e, 0.0), other), h - carved(vP.xy + vec2(0.0, e), other), 0.0) * 1.5);
  }
  // Carved in courses, weathered, and split by fire from inside.
  bump = normalize(bump + vec3((fine.r - 0.5) * 1.1 + (tiny.r - 0.5) * 0.7, (fine.g - 0.62) * 0.8, 0.0) * front);
  float course = abs(fract(vP.y * 0.26 + big.a * 0.1) - 0.5) * 2.0;
  vec3 stone = mix(vec3(0.028, 0.035, 0.05), vec3(0.15, 0.14, 0.145), fine.r * 0.6 + tiny.r * 0.4) * (0.45 + big.r) * smoothstep(0.0, 0.09, course + 0.03) * (1.0 - niche * 0.55 * (1.0 - clamp(h + 1.0, 0.0, 1.0)));
  vec3 to = normalize(uCore + vec3(0.0, 0.0, -30.0) - vP);
  float middle = distance(vP.xy, uCore.xy);
  float inner = max(dot(n, to), 0.0) * (1.0 - front);
  // Cold light of the evening on the front, the fire around the corner.
  vec3 c = stone * (vec3(0.2, 0.28, 0.42) * (0.5 + 0.5 * bump.y) + vec3(0.5, 0.62, 0.85) * max(dot(bump, normalize(vec3(-0.62, 0.55, 0.42))), 0.0));
  vec3 low = normalize(vec3(uCore.xy - vP.xy, 5.0));
  c += stone * EMBER * pow(max(dot(bump, low), 0.0), 2.0) * exp(-middle * 0.024) * 5.0 * uFire;
  c += stone * wispLight(vP, bump) * 1.6;
  float blocks = smoothstep(0.0, 0.06, abs(fract(vP.z * 0.13) - 0.5)) * smoothstep(0.0, 0.08, course);
  c += (EMBER * 1.5 + GOLD * 0.5) * inner * (0.25 + fine.r * 0.7 + tiny.r * 0.5) * (0.45 + 0.55 * blocks) * uFire * exp(-middle * 0.012) * 1.3;
  // Thin branching cracks: where two slow patterns are equal.
  vec4 vein = texture2D(uNoise, at * 0.0095 + 0.17);
  float path = abs(vein.r - 0.5 + (tiny.r - 0.5) * 0.045);
  float where = smoothstep(0.42, 0.62, big.a + exp(-middle * 0.025) * 0.22);
  float crack = smoothstep(0.011, 0.001, path) * where;
  float beat = 0.6 + 0.4 * sin(uTime * 0.9 - middle * 0.07);
  c *= 1.0 - smoothstep(0.03, 0.006, path) * where * 0.8;
  c += (mix(EMBER, GOLD, crack * 0.6) * crack * 2.6 + EMBER * smoothstep(0.07, 0.0, path) * where * 0.14) * (beat * uFire + wave(vP, 20.0) * 3.0);
  c += (stone * 4.0 + EMBER * 0.05) * wave(vP, 16.0) * 2.0;
  gl_FragColor = vec4(veil(c, vP, 760.0) * uBorn, 1.0);
}`

/** The light in the opening, and the shafts it throws. A large sheet that faces the eye. */
export const sheetVertex = /* glsl */ `
uniform vec3 uAt;
uniform vec2 uSpread;
varying vec2 vQ;
varying vec3 vP;
void main() { vQ = position.xy * 2.0; vP = uAt + vec3(position.xy * uSpread, 0.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.0); }`
export const glowFragment = common + /* glsl */ `
varying vec2 vQ;
varying vec3 vP;
void main() {
  float r = length(vQ);
  float smoke = texture2D(uNoise, vQ * 0.35 + vec2(uTime * 0.008, -uTime * 0.02)).r;
  float g = exp(-r * r * 22.0) * 1.5 + exp(-r * 5.2) * 0.55 * (0.45 + smoke);
  vec3 c = mix(EMBER, GOLD, exp(-r * r * 14.0)) * g * uFire * (1.0 + 0.04 * sin(uTime * 7.0) * sin(uTime * 2.3));
  gl_FragColor = vec4(c * uBorn * smoothstep(1.0, 0.6, r), 0.0);
}`
export const shaftFragment = common + /* glsl */ `
varying vec2 vQ;
varying vec3 vP;
void main() {
  float r = length(vQ);
  float a = atan(vQ.y, vQ.x);
  float rays = texture2D(uNoise, vec2(a * 0.32, uTime * 0.004)).r * 0.6 + texture2D(uNoise, vec2(a * 0.9 + 0.4, -uTime * 0.007 + 0.5)).r * 0.55;
  rays = pow(smoothstep(0.46, 0.84, rays), 1.5);
  float g = rays * smoothstep(0.03, 0.2, r) * exp(-r * 3.4) * smoothstep(1.0, 0.7, r);
  gl_FragColor = vec4(mix(GOLD, EMBER, smoothstep(0.0, 0.5, r)) * g * 0.85 * uFire * uBorn, 0.0);
}`

/** A bank of clouds: a wide sheet with a soft upper edge. */
export const bankFragment = common + /* glsl */ `
uniform float uLuck;
uniform float uThick;
varying vec2 vQ;
varying vec3 vP;
void main() {
  vec2 q = vP.xy * vec2(0.0042, 0.0095);
  float move = uTime * (0.0032 + uLuck * 0.0022);
  float a = texture2D(uNoise, q + vec2(move + uLuck, uLuck * 3.0)).r;
  float b = texture2D(uNoise, q * 2.7 + vec2(move * 2.2, -move * 0.5) + a * 0.3).r;
  float h = vQ.y * 0.5 + 0.5;
  float body = a * 0.62 + b * 0.5;
  float cover = smoothstep(0.0, 0.34, body - 0.12 - h * 0.62) * smoothstep(1.0, 0.7, abs(vQ.x)) * smoothstep(0.0, 0.3, h + (b - 0.5) * 0.3);
  vec3 d = vP - uEye;
  float far = length(d);
  vec3 back = air(d / far);
  vec3 to = uCore - vP;
  float side = exp(-length(to.xy) * 0.012);
  float crest = smoothstep(0.42, 0.1, body - 0.12 - h * 0.62);
  vec3 c = back * (0.75 + b * 0.6) + vec3(0.03, 0.04, 0.065) * b;
  c += EMBER * side * crest * (0.3 + b) * 0.8 * uFire;
  c += GOLD * uWispOn * 1.1 * (0.4 + b) / (1.0 + pow(distance(vP, uWisp) * 0.075, 2.0));
  c += EMBER * wave(vP, 16.0) * 1.5;
  // Not when the eye flies through it.
  gl_FragColor = vec4(c * uBorn, cover * uThick * smoothstep(4.0, 34.0, far));
}`

// --- Cliff and wanderer -----------------------------------------------------

export const groundFragment = common + herePass + /* glsl */ `
void main() {
  vec3 n = normalize(vN);
  vec4 t = texture2D(uNoise, vP.xz * 0.09);
  vec4 f = texture2D(uNoise, vP.xz * 0.41);
  n = normalize(n + vec3(f.r - 0.5, 0.0, f.g - 0.6) * 0.9);
  // Old paving that shows through the earth.
  vec2 tile = vec2(vP.x + floor(vP.z * 0.8) * 0.5, vP.z * 0.8);
  vec2 e = abs(fract(tile) - 0.5);
  float slab = smoothstep(0.5, 0.44, max(e.x, e.y)) * smoothstep(0.5, 0.62, t.r + (0.4 - abs(vP.x - 2.4) * 0.09));
  vec3 stone = mix(vec3(0.022, 0.024, 0.03), vec3(0.085, 0.085, 0.095), f.r * 0.7 + slab * 0.4);
  vec3 to = normalize(uCore - vP);
  vec3 v = normalize(uEye - vP);
  // Low light from the front: it only catches the edges.
  float gloss = pow(max(dot(reflect(-to, n), v), 0.0), 9.0);
  vec3 c = stone * vec3(0.16, 0.22, 0.34) + stone * EMBER * max(dot(n, to), 0.0) * 3.6 * uFire + EMBER * gloss * (0.1 + slab * 0.55) * uFire;
  c += stone * wispLight(vP, n) * 0.8;
  c *= smoothstep(12.0, -1.0, vP.z) * 0.95 + 0.05;
  c = mix(c, air(normalize(vP - uEye)), smoothstep(0.0, -16.0, vP.y));
  c += stone * EMBER * wave(vP, 8.0) * 6.0 * smoothstep(5.0, -2.0, vP.z);
  gl_FragColor = vec4(c * uBorn, 1.0);
}`

export const wandererVertex = herePass + /* glsl */ `
attribute vec2 aCloth;
uniform float uTime;
uniform vec3 uStand;
uniform float uGust;
varying float vCloth;
void main() {
  vec3 p = position;
  float t = aCloth.x, a = aCloth.y;
  // The wind comes from the right and pulls the cloak to the left.
  float lee = 0.5 - 0.5 * cos(a);
  float pull = t * t * (0.3 + 0.95 * lee) * (0.62 + uGust);
  float flap = sin(uTime * 3.1 + t * 5.0 - a * 1.5) * 0.09 + sin(uTime * 5.3 + t * 8.0 + a * 2.0) * 0.045;
  p.x -= pull * (0.85 + flap * 2.0);
  p.y += pull * (0.2 * lee + flap) ;
  p.z += t * t * sin(uTime * 2.3 + t * 4.0 + a) * 0.12;
  vCloth = t;
  vP = p * 1.3 + uStand;
  vN = normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.0);
}`
export const wandererFragment = common + herePass + /* glsl */ `
varying float vCloth;
void main() {
  vec3 n = normalize(cross(dFdx(vP), dFdy(vP)));
  n = normalize(mix(normalize(vN) * sign(dot(vN, uEye - vP) + 0.0001), n, step(0.001, vCloth)));
  vec3 v = normalize(uEye - vP);
  if (dot(n, v) < 0.0) n = -n;
  vec3 to = normalize(uCore - vP);
  float weave = texture2D(uNoise, vP.xy * 1.6).b;
  float rim = pow(1.0 - max(dot(n, v), 0.0), 2.4);
  vec3 c = vec3(0.012, 0.013, 0.02) * (0.6 + weave);
  c += vec3(0.03, 0.04, 0.062) * max(dot(n, normalize(vec3(-0.6, 0.7, 0.5))), 0.0);
  c += (EMBER * 0.75 + GOLD * 0.2) * pow(rim, 1.6) * uFire * (0.45 + 0.45 * n.y);
  // Light shines through where the cloth is thin.
  c += EMBER * smoothstep(0.7, 1.0, vCloth) * 0.05 * uFire * weave;
  c += vec3(0.05) * wispLight(vP, n);
  gl_FragColor = vec4(c * uBorn, 1.0);
}`

export const grassVertex = herePass + /* glsl */ `
attribute vec4 aAt;
uniform float uTime;
uniform float uGust;
varying float vT;
varying float vLuck;
void main() {
  float luck = fract(aAt.x * 7.13 + aAt.z * 3.7);
  float t = position.y;
  float turn = luck * 6.28;
  vec3 p = vec3(position.x * cos(turn), 0.0, position.x * sin(turn)) * (1.0 - t * 0.9);
  float tall = 0.42 * aAt.w;
  p.y = t * tall;
  float gust = sin(uTime * 1.7 + aAt.x * 0.55 + aAt.z * 0.4) * 0.5 + 0.5;
  float lean = (0.18 + gust * 0.34 + uGust * 0.5 + sin(uTime * 6.0 + luck * 40.0) * 0.05) * t * t;
  p.x -= lean * tall * 1.6;
  p.y -= lean * lean * tall * 0.6;
  vT = t;
  vLuck = luck;
  vP = p + aAt.xyz;
  vN = vec3(0.0, 1.0, 0.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.0);
}`
export const grassFragment = common + herePass + /* glsl */ `
varying float vT;
varying float vLuck;
void main() {
  vec3 c = mix(vec3(0.004, 0.006, 0.009), vec3(0.03, 0.034, 0.036), vT);
  float back = exp(-abs(vP.x - 2.5) * 0.11);
  c += mix(EMBER, GOLD, vLuck * 0.5) * vT * vT * (0.12 + 0.55 * back) * uFire * smoothstep(7.0, -1.5, vP.z);
  gl_FragColor = vec4(c * uBorn, 1.0);
}`

export const shardVertex = herePass + /* glsl */ `
attribute vec4 aAt;
uniform float uTime;
uniform float uWave;
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
void main() {
  float luck = fract(aAt.x * 1.37 + aAt.y * 0.71);
  vec3 p = position * vec3(0.7, 1.3, 0.8), n = normal;
  float a = uTime * (0.05 + luck * 0.12) + luck * 40.0;
  p.xz *= turn(a); n.xz *= turn(a);
  p.xy *= turn(a * 0.7); n.xy *= turn(a * 0.7);
  vP = p * aAt.w + aAt.xyz + vec3(0.0, sin(uTime * 0.35 + luck * 20.0) * 2.4, 0.0);
  vN = n;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.0);
}`
export const shardFragment = common + herePass + /* glsl */ `
void main() {
  vec3 n = normalize(vN);
  vec4 rough = texture2D(uNoise, vP.xy * 0.11 + n.xz * 0.2);
  float grain = rough.r * (0.5 + rough.b);
  n = normalize(n + (rough.rgb - 0.5) * 0.9);
  vec3 to = normalize(uCore - vP);
  vec3 c = vec3(0.07, 0.075, 0.09) * grain * (0.35 + 0.4 * n.y);
  c += (EMBER * 0.9 + GOLD * 0.25) * pow(max(dot(n, to), 0.0), 1.5) * uFire * 0.9 * (0.4 + grain);
  c += vec3(0.1) * wispLight(vP, n);
  gl_FragColor = vec4(veil(c, vP, 380.0) * uBorn, 1.0);
}`

// --- Embers and birds -------------------------------------------------------

export const emberVertex = common + /* glsl */ `
attribute vec4 aLuck;
uniform float uPixel;
uniform float uGust;
uniform float uDraw;
varying float vHot;
void main() {
  float life = fract(uTime * (0.028 + aLuck.w * 0.05) + aLuck.x * 7.0);
  vec3 p = vec3((aLuck.x - 0.5) * 60.0, -9.0 + life * 30.0, 6.0 - aLuck.z * aLuck.z * 90.0);
  p.x = p.x * (0.35 + aLuck.z) - (life - 0.5) * (9.0 + uGust * 16.0) + sin(uTime * 0.7 + aLuck.y * 30.0 + life * 9.0) * 1.4;
  p.y += sin(uTime * 1.1 + aLuck.w * 40.0) * 0.8;
  p.z += cos(uTime * 0.6 + aLuck.y * 50.0) * 1.2;
  // They gather around the light that follows the mouse, and jump when a wave passes.
  vec3 to = uWisp - p;
  p += to * uWispOn * 0.75 * exp(-dot(to, to) * 0.0045) * (0.4 + aLuck.y);
  p.y += wave(p, 14.0) * 6.0;
  p = mix(p, uCore, uDraw * (0.12 + aLuck.y * 0.25));
  vHot = (0.35 + 0.65 * sin(uTime * (3.0 + aLuck.y * 7.0) + aLuck.x * 60.0)) * smoothstep(0.0, 0.08, life) * smoothstep(1.0, 0.6, life);
  vec4 v = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * v;
  gl_PointSize = clamp((0.05 + aLuck.w * aLuck.w * 0.12) * uPixel / -v.z, 1.3, 26.0) * step(0.6, -v.z);
}`
export const emberFragment = common + /* glsl */ `
varying float vHot;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float g = smoothstep(1.0, 0.1, r);
  gl_FragColor = vec4(mix(EMBER, GOLD, g * vHot) * g * max(vHot, 0.0) * 3.2 * uBorn, 0.0);
}`
export const wispVertex = common + /* glsl */ `
uniform float uSize;
varying vec2 vQ;
void main() {
  vQ = position.xy * 2.0;
  vec4 v = modelViewMatrix * vec4(uWisp, 1.0);
  v.xy += position.xy * uSize;
  gl_Position = projectionMatrix * v;
}`
export const wispFragment = common + /* glsl */ `
varying vec2 vQ;
void main() {
  float r = length(vQ);
  float flame = texture2D(uNoise, vQ * 0.3 + vec2(0.0, -uTime * 0.35)).r;
  float g = exp(-r * r * 160.0) * 5.0 + exp(-r * (7.0 + flame * 5.0)) * 0.75;
  gl_FragColor = vec4(mix(EMBER, GOLD, exp(-r * 8.0)) * g * uWispOn * uBorn * smoothstep(1.0, 0.5, r), 0.0);
}`

export const birdVertex = common + /* glsl */ `
attribute vec4 aLuck;
uniform float uScare;
varying vec3 vP;
void main() {
  float a = uTime * (0.1 + aLuck.x * 0.07) * (1.0 + 0.0 * uScare) + aLuck.y * 6.28;
  float r = 34.0 + aLuck.z * 58.0 + uScare * 26.0;
  vec3 c = uCore + vec3(cos(a) * r, 14.0 + aLuck.w * 46.0 + sin(a * 2.0 + aLuck.x * 9.0) * 6.0 + uScare * 12.0, sin(a) * r * 0.5 + 64.0);
  vec3 p = position * (1.5 + aLuck.x);
  p.y += abs(position.x) * sin(uTime * (7.0 + aLuck.w * 4.0 + uScare * 5.0) + aLuck.y * 20.0) * 0.9;
  float t = -a;
  p.xz = mat2(cos(t), -sin(t), sin(t), cos(t)) * p.xz;
  vP = c + p;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.0);
}`
export const birdFragment = common + /* glsl */ `
varying vec3 vP;
void main() { gl_FragColor = vec4(veil(vec3(0.004, 0.005, 0.01), vP, 460.0) * uBorn, 1.0); }`

/** Through the light: it fills the picture, and then opens like an iris on what lies behind. */
export const irisVertex = /* glsl */ `varying vec2 vQ; void main() { vQ = position.xy * 2.0; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }`
export const irisFragment = common + /* glsl */ `
uniform float uIn;
uniform float uOut;
uniform float uWide;
varying vec2 vQ;
void main() {
  vec2 q = vQ * vec2(uWide, 1.0);
  float r = length(q);
  float smoke = texture2D(uNoise, q * 0.16 + vec2(uTime * 0.02, uOut * 0.3)).r + texture2D(uNoise, q * 0.5 - uTime * 0.03).r * 0.5;
  float open = uOut * (uWide + 1.6) - 0.4;
  float edge = r + (smoke - 0.75) * 1.1 - open;
  float a = uIn * smoothstep(-0.05, 0.25, edge);
  vec3 c = mix(GOLD * 0.95, EMBER * 0.75, clamp(r * 0.55 + smoke * 0.3, 0.0, 1.0));
  // It cools down while it opens.
  c = mix(c, vec3(0.02, 0.07, 0.12), smoothstep(0.05, 0.6, uOut) * smoothstep(0.1, 0.8, edge));
  c += EMBER * exp(-abs(edge - 0.1) * 9.0) * uOut * 1.2;
  gl_FragColor = vec4(c, a);
}`
