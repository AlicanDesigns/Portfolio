import { BONES } from './hand'

// The shaders of the hero: see Hero.tsx for what they show.

export const passVertex = /* glsl */ `
  void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`

/** One step in the life of every block. r, g: height and speed. b, a: height and speed of the waves on top. */
export const lifeFragment = /* glsl */ `
  uniform sampler2D uLife;
  uniform vec2 uGrid;
  uniform float uCell;
  uniform float uStep;
  uniform float uTime;
  uniform float uBorn;
  uniform float uCalm;
  uniform bool uSet;
  uniform vec4 uTap;
  uniform vec4 uDrag;
  uniform vec4 uA[${BONES}];
  uniform vec4 uB[${BONES}];

  float smax(float a, float b, float k) {
    float h = max(k - abs(a - b), 0.0) / k;
    return max(a, b) + h * h * k * 0.25;
  }
  float hand(vec2 p) {
    float top = -20.0;
    for (int i = 0; i < ${BONES}; i++) {
      vec2 ab = uB[i].xy - uA[i].xy;
      vec2 ap = p - uA[i].xy;
      float t = clamp(dot(ap, ab) / max(dot(ab, ab), 0.0001), 0.0, 1.0);
      float r = mix(uA[i].w, uB[i].w, t);
      vec2 d = ap - ab * t;
      float in2 = r * r - dot(d, d);
      if (in2 > 0.0) top = smax(top, mix(uA[i].z, uB[i].z, t) + sqrt(in2), 0.5);
    }
    return top;
  }

  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy);
    ivec2 end = ivec2(uGrid) - 1;
    vec4 s = texelFetch(uLife, at, 0);
    vec2 p = (gl_FragCoord.xy - uGrid * 0.5) * uCell;

    // A slow swell, as if the surface were breathing.
    float swell = sin(p.x * 0.071 + uTime * 0.55 + sin(p.y * 0.05 + uTime * 0.21) * 1.6) * sin(p.y * 0.083 - uTime * 0.4 + sin(p.x * 0.04) * 1.3);
    float target = swell * 1.15 * uCalm;
    target = max(target, hand(p) * 1.12);
    // On loading, the blocks come up from the middle outwards.
    target -= (1.0 - smoothstep(0.0, 1.0, uBorn * 2.0 - length(p) / 110.0)) * 14.0;

    if (uSet) { gl_FragColor = vec4(target, 0.0, 0.0, 0.0); return; }
    // Quick up, slower down: the surface keeps a trail of where the hand has been.
    float pull = target > s.r ? 150.0 : 34.0;
    s.g += ((target - s.r) * pull - s.g * (target > s.r ? 17.0 : 9.0)) * uStep;
    s.r += s.g * uStep;

    float around = texelFetch(uLife, clamp(at + ivec2(1, 0), ivec2(0), end), 0).b + texelFetch(uLife, clamp(at - ivec2(1, 0), ivec2(0), end), 0).b
                 + texelFetch(uLife, clamp(at + ivec2(0, 1), ivec2(0), end), 0).b + texelFetch(uLife, clamp(at - ivec2(0, 1), ivec2(0), end), 0).b;
    s.a += ((around - 4.0 * s.b) * 2300.0 / (uCell * uCell) * 0.64 - s.b * 6.0 - s.a * 1.5) * uStep;
    vec2 q = p - uTap.xy;
    s.a += uTap.z * exp(-dot(q, q) / (uTap.w * uTap.w));
    q = p - uDrag.xy;
    s.a += uDrag.z * exp(-dot(q, q) / (uDrag.w * uDrag.w)) * uStep;
    s.b = clamp(s.b + s.a * uStep, -9.0, 14.0);
    gl_FragColor = s;
  }
`

const shared = /* glsl */ `
  uniform sampler2D uLife;
  uniform vec2 uGrid;
  uniform float uCell;
  uniform float uTime;
  uniform float uHole;
  uniform float uBorn;
  uniform vec3 uEye;
  /** Hot light: white in the middle, then orange, pink and violet. */
  vec3 molten(float k) {
    vec3 c = mix(vec3(3.4, 1.75, 0.62), vec3(2.7, 0.52, 0.12), smoothstep(0.0, 0.22, k));
    c = mix(c, vec3(1.7, 0.09, 0.30), smoothstep(0.18, 0.5, k));
    return mix(c, vec3(0.32, 0.03, 0.85), smoothstep(0.45, 1.0, k));
  }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
`

export const blockVertex = /* glsl */ `
  attribute vec2 aAt;
  attribute float aTop;
  ${shared}
  varying vec3 vAt;
  varying vec3 vNormalAt;
  varying vec4 vBlock;
  varying vec2 vPlace;
  varying float vWave;
  void main() {
    vec4 s = texelFetch(uLife, ivec2(aAt), 0);
    float tall = s.r + s.b;
    vec2 middle = (aAt + 0.5 - uGrid * 0.5) * uCell;
    float seed = hash(aAt);
    // The way through: the blocks shrink like the pixels of a picture that dissolves.
    float away = length(middle) + (seed - 0.5) * 9.0 + sin(atan(middle.y, middle.x) * 5.0) * 1.2;
    float left = uHole > 0.0 ? smoothstep(uHole - 5.0, uHole + 1.0, away) : 1.0;
    float rim = uHole > 0.0 ? smoothstep(16.0, 0.0, away - uHole) : 0.0;
    tall += rim * 4.0 * sin(seed * 40.0 + uTime * 5.0);
    vec3 at = vec3(middle.x + position.x * uCell * left, position.y + (aTop > 0.5 ? tall : -46.0), middle.y + position.z * uCell * left);
    vAt = at;
    vNormalAt = normal;
    vBlock = vec4(tall, seed, rim, s.g + s.a);
    vPlace = aAt;
    vWave = s.b;
    gl_Position = left < 0.02 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(at, 1.0);
  }
`

export const blockFragment = /* glsl */ `
  ${shared}
  uniform int uRays;
  uniform vec3 uTouch;
  varying vec3 vAt;
  varying vec3 vNormalAt;
  varying vec4 vBlock;
  varying vec2 vPlace;
  varying float vWave;

  float heightAt(vec2 p, float lod) {
    vec4 s = textureLod(uLife, p / (uCell * uGrid) + 0.5, lod);
    return s.r + s.b;
  }

  void main() {
    vec3 n = normalize(vNormalAt);
    vec3 eye = normalize(uEye - vAt);
    float tall = vBlock.x, seed = vBlock.y;
    bool top = n.y > 0.4;

    // How the surface runs here. The flat tops lean along with it a little, so a form reads as one body.
    float e = uCell * 1.4;
    vec2 slope = vec2(heightAt(vAt.xz + vec2(e, 0.0), 0.6) - heightAt(vAt.xz - vec2(e, 0.0), 0.6), heightAt(vAt.xz + vec2(0.0, e), 0.6) - heightAt(vAt.xz - vec2(0.0, e), 0.6)) / (2.0 * e);
    vec2 tilt = clamp(slope, -1.6, 1.6);
    vec3 m = top ? normalize(n + vec3(-tilt.x, 0.0, -tilt.y) * 0.85 + (vec3(hash(vPlace + 3.0), 0.5, hash(vPlace + 9.0)) - 0.5) * 0.07) : n;

    // Sunlight, with real shadows: a ray walks from here over the other blocks towards the light.
    const vec3 SUN = vec3(-0.56, 0.62, -0.55);
    float sun = 1.0;
    vec3 from = vAt + n * 0.12;
    float walk = 0.5 + hash(gl_FragCoord.xy) * 0.35;
    for (int i = 0; i < 18; i++) {
      if (i >= uRays) break;
      vec3 q = from + SUN * walk;
      float gap = q.y - heightAt(q.xz, 0.0);
      sun = min(sun, 0.5 + gap * 3.4 / (1.0 + walk * 0.35));
      if (sun < 0.0) break;
      walk *= 1.27;
    }
    sun = smoothstep(0.0, 1.0, sun);

    // How deep this spot lies between its neighbours.
    float near = heightAt(vAt.xz, 2.0), wide = heightAt(vAt.xz, 3.6), far = heightAt(vAt.xz, 5.0);
    float buried = max(heightAt(vAt.xz, 1.2) - tall, 0.0) * 0.5 + max(near - tall, 0.0) * 0.4 + max(wide - tall, 0.0) * 0.24 + max(far - tall, 0.0) * 0.1;
    float open = 1.0 / (1.0 + buried * 1.6);
    float beside = heightAt(vAt.xz + n.xz * uCell * 0.75, 0.0);
    float out1 = vAt.y - beside;
    if (!top) open *= 0.25 + 0.75 * smoothstep(-0.4, 3.5, out1);

    // Ultramarine, and up high it turns to coral and then to cream.
    // A wave alone never gets that hot.
    float high = tall - max(vWave, 0.0) * 0.5 + (seed - 0.5) * 0.9;
    vec3 paint = mix(vec3(0.002, 0.012, 0.22), vec3(0.004, 0.040, 0.72), smoothstep(-4.0, 3.0, high));
    paint = mix(paint, vec3(0.30, 0.016, 0.50), smoothstep(1.8, 3.4, high));
    paint = mix(paint, vec3(0.95, 0.075, 0.060), smoothstep(3.0, 5.6, high));
    paint = mix(paint, vec3(1.0, 0.36, 0.17), smoothstep(5.5, 10.0, high));
    paint *= 0.86 + 0.28 * seed;

    float light = max(dot(m, SUN), 0.0) * sun;
    vec3 color = paint * (light * vec3(1.75, 1.7, 1.8) + open * mix(vec3(0.08, 0.08, 0.22), vec3(0.24, 0.30, 0.55), m.y * 0.5 + 0.5));
    // Satin: a soft highlight, and the sky at a flat angle.
    vec3 half1 = normalize(SUN + eye);
    color += mix(vec3(0.10, 0.22, 1.0), vec3(1.0, 0.8, 0.65), smoothstep(3.0, 6.0, high)) * pow(max(dot(m, half1), 0.0), 60.0) * sun * 0.4;
    color += vec3(0.05, 0.16, 1.0) * pow(1.0 - max(dot(m, eye), 0.0), 4.0) * open * 0.2;
    // One lamp follows the hand. The rest of the surface lies in the dusk.
    vec2 lamp = (vAt.xz - uTouch.xy - vec2(16.0, 0.0)) * vec2(0.8, 1.0);
    color *= mix(0.2, 1.0, exp(-dot(lamp, lamp) / 2100.0));

    // The light below the surface. It leaks out wherever the blocks are pushed apart.
    float relief = length(slope);
    float awake = clamp((relief - 0.09) * 0.8 + abs(vBlock.w) * 0.03 + max(wide - 1.5, 0.0) * 0.12, 0.0, 1.0);
    if (top) {
      float spill = max(near - tall, 0.0) * 0.16 + max(wide - tall, 0.0) * 0.10;
      color += molten(0.34 + 0.3 * exp(-spill * 3.0)) * spill * spill * 0.75 / (1.0 + spill);
    } else {
      float k = clamp(out1 / 5.0, 0.0, 1.0);
      color += molten(k) * exp(-max(out1, 0.0) * 0.52) * awake * 0.95 * smoothstep(-1.2, 0.2, out1);
    }
    // Where the finger touches, the surface answers.
    vec2 q = vAt.xz - uTouch.xy;
    color += (top ? 0.35 : 1.0) * molten(0.25) * exp(-dot(q, q) / 16.0) * uTouch.z;

    // The walls on the way through, with light running along them.
    if (vBlock.z > 0.0 && !top) {
      float down = tall - vAt.y;
      float run = pow(0.5 + 0.5 * sin(vAt.y * 0.22 + seed * 6.28 + uTime * 7.0), 6.0);
      vec3 wall = molten(clamp(0.05 + down * 0.026 + seed * 0.25, 0.0, 1.0)) * (0.10 + run * 0.9 * step(0.45, seed)) * smoothstep(46.0, 30.0, down);
      color = mix(color, wall, smoothstep(0.0, 0.5, vBlock.z));
    } else if (top) color += molten(0.3) * vBlock.z * vBlock.z * 0.6;

    // Far away it sinks into the blue hour.
    float dist = length(uEye - vAt);
    color = mix(color, vec3(0.006, 0.010, 0.085), smoothstep(105.0, 190.0, dist) * 0.92);
    color *= smoothstep(0.0, 0.7, uBorn * 2.0 - length(vAt.xz) / 130.0);
    gl_FragColor = vec4(color, 1.0);
  }
`

/** What shows through the gaps between the blocks. */
export const floorVertex = /* glsl */ `
  varying vec3 vAt;
  void main() {
    vAt = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
export const floorFragment = /* glsl */ `
  uniform float uHole;
  varying vec3 vAt;
  void main() {
    if (uHole > 0.0) discard;
    gl_FragColor = vec4(0.006, 0.010, 0.085, 1.0);
  }
`
