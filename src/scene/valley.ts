import { CanvasTexture, Color, DataTexture, FloatType, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, MathUtils, Matrix4, Mesh, OrthographicCamera, type PerspectiveCamera, PlaneGeometry, RepeatWrapping, RGBAFormat, Scene, ShaderMaterial, Vector2, Vector3, type WebGLRenderer, WebGLRenderTarget } from 'three'
import { HERO } from '../journey'
import { ride } from './ride'

// The world behind the door: the inside of a machine that thinks. Everything in it has a reason.
// - One straight path of light leads to a core at the end. The door, the path and the core are in one line.
// - Seven gates stand over the path, with the shape of the door: one for each chapter of the site, 02 to 08.
// - On both sides are blocks of data, the same left and right. Light runs from the path into them.
// It is a real place, in the same space as everything else, so the view through the door shifts as it should,
// and the ride can fly right into it. A touch of the door washes in the next hour of its day.

export type Hour = { zenith: string; high: string; horizon: string; sun: string; mist: string; lines: string; stone: string; size: number; aurora: number }
export const HOURS: Hour[] = [
  // First light: ice blue, with a white sun.
  { zenith: '#01040f', high: '#062066', horizon: '#3f86f0', sun: '#ffe9cf', mist: '#12409c', lines: '#6fc2ff', stone: '#050d22', size: 0.052, aurora: 0 },
  // Dusk: a huge scarlet sun.
  { zenith: '#07010c', high: '#40071f', horizon: '#d63a1e', sun: '#ff2a10', mist: '#6d0f24', lines: '#ff7a5a', stone: '#160309', size: 0.105, aurora: 0 },
  // Deep night: a small moon, and the northern lights.
  { zenith: '#010409', high: '#021a28', horizon: '#14686c', sun: '#dffcf4', mist: '#07404a', lines: '#5cffc8', stone: '#020d11', size: 0.036, aurora: 1 },
]

/** Noise that repeats without a seam: x is a mountain range with sharp ridges, y soft clouds. */
function makeNoise(size: number) {
  let seed = 11
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const grid = 256
  const turns = Float32Array.from({ length: grid * grid * 2 }, () => 0)
  for (let i = 0; i < grid * grid; i++) {
    const a = random() * Math.PI * 2
    turns[i * 2] = Math.cos(a)
    turns[i * 2 + 1] = Math.sin(a)
  }
  const at = (x: number, y: number, period: number) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0
    const dot = (ix: number, iy: number) => {
      const k = ((((y0 + iy) % period) + period * 3) % grid) * grid + ((((x0 + ix) % period) + period * 7) % grid)
      return turns[k * 2] * (fx - ix) + turns[k * 2 + 1] * (fy - iy)
    }
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
    return MathUtils.lerp(MathUtils.lerp(dot(0, 0), dot(1, 0), u), MathUtils.lerp(dot(0, 1), dot(1, 1), u), v) * 1.41
  }
  const data = new Float32Array(size * size * 4)
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = i / size, y = j / size
      let ridge = 0, weight = 1, amount = 0.5, soft = 0, sum = 0
      for (let o = 0, f = 4; o < 7; o++, f *= 2) {
        const n = at(x * f + o * 0.37, y * f + o * 0.71, f)
        const r = (1 - Math.abs(n)) ** 2
        // Ridges grow on ridges, and valleys stay calm.
        ridge += r * weight * amount
        weight = MathUtils.clamp(r * 1.7 - 0.25, 0, 1)
        soft += n * amount
        sum += amount
        amount *= 0.5
      }
      data.set([ridge / sum, 0.5 + soft * 0.8, 0, 1], (j * size + i) * 4)
    }
  const texture = new DataTexture(data, size, size, RGBAFormat, FloatType)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

/** The numbers of the chapters, 02 to 08, in the type of the site. */
function makeNumbers() {
  const sheet = document.createElement('canvas')
  sheet.width = 7 * 160
  sheet.height = 118
  const texture = new CanvasTexture(sheet)
  const write = () => {
    const pen = sheet.getContext('2d')!
    pen.fillStyle = '#000'
    pen.fillRect(0, 0, sheet.width, sheet.height)
    pen.fillStyle = '#fff'
    pen.font = `500 104px ${getComputedStyle(document.body).fontFamily}`
    pen.textBaseline = 'middle'
    for (let i = 0; i < 7; i++) pen.fillText(`0${i + 2}`, i * 160 + 12, 64)
    texture.needsUpdate = true
  }
  write()
  document.fonts.ready.then(write)
  return texture
}

const valley = /* glsl */ `
  #define LAKE -19.2
  uniform mat4 uEye;
  uniform mat4 uLens;
  uniform vec3 uFrom;
  /** Where the visitor stands, and how far the path leads to the right. */
  uniform vec2 uAxis;
  uniform sampler2D uNoise;
  uniform sampler2D uNumbers;
  uniform float uTime;
  uniform float uRise;
  uniform float uPixel;
  uniform vec3 uZenith[2];
  uniform vec3 uHigh[2];
  uniform vec3 uHorizon[2];
  uniform vec3 uSun[2];
  uniform vec3 uMist[2];
  uniform vec3 uLines[2];
  uniform vec3 uStone[2];
  uniform vec2 uSize;
  uniform vec2 uAurora;
  uniform mat4 uDoor;
  uniform vec3 uWash;
  varying vec2 vUv;
  vec3 zenith, high, horizon, sunny, misty, lines, stone;
  float big, aurora;
  vec3 sunAt;
  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 345.45));
    p += dot(p, p + 34.345);
    return fract(p.x * p.y);
  }
  #define CELL 3.5
  /** The middle of the path: from the eye of the visitor through the middle of the door. */
  float middle(float z) {
    return uAxis.x + (11.0 - z) * uAxis.y;
  }
  float gateAt(float k) {
    return -37.0 - k * 22.0 - k * k * 3.0;
  }
  /** How high a block stands. Left and right are the same. */
  float tall(vec2 id) {
    float k = id.x < 0.0 ? -id.x - 1.0 : id.x;
    if (k < 2.0) return LAKE - 9.0;
    vec2 p = vec2(k + 0.5, id.y + 0.5) * CELL;
    float wall = smoothstep(5.0, 62.0, p.x);
    float n = textureLod(uNoise, p / 190.0 + vec2(0.13, 0.41), 2.0).x, luck = hash(vec2(k, id.y) + 3.3);
    float h = 0.8 + luck * luck * 4.0 * (0.35 + wall) + wall * n * n * 88.0 + step(0.93, luck) * (3.0 + 9.0 * wall);
    return LAKE + min(floor(h / 0.8) * 0.8, 50.0);
  }
  /** Walks from block to block. Gives the distance, and which side was met: 1 left or right, 2 top, 3 front. */
  vec2 blocks(vec3 o, vec3 d, float far, int steps, out vec2 id) {
    vec2 e = vec2(o.x - middle(o.z), o.z), f = vec2(d.x + d.z * uAxis.y, d.z);
    f = mix(vec2(1e-5), f, step(vec2(1e-5), abs(f)));
    id = floor(e / CELL);
    vec2 way = sign(f), hop = abs(CELL / f), next = ((id + max(way, 0.0)) * CELL - e) / f;
    float t = 0.0, side = 1.0;
    for (int i = 0; i < 150; i++) {
      if (i >= steps) break;
      float h = tall(id), leave = min(next.x, next.y);
      if (o.y + d.y * t < h) return vec2(t, side);
      if (d.y < 0.0) {
        float top = (h - o.y) / d.y;
        if (top < leave) return vec2(top, 2.0);
      }
      t = leave;
      if (t > far || (d.y > 0.0 && o.y + d.y * t > 33.0)) break;
      if (next.x < next.y) { next.x += hop.x; id.x += way.x; side = 1.0; }
      else { next.y += hop.y; id.y += way.y; side = 3.0; }
    }
    return vec2(-1.0, 0.0);
  }
  vec3 block(vec3 p, vec3 d, float dist, float side, vec2 id) {
    float w = dist * uPixel, top = tall(id);
    vec2 q = vec2(p.x - middle(p.z), p.z) - id * CELL;
    float luck = hash(id + 1.7);
    float toward = side > 1.5 && side < 2.5 ? 0.5 : side > 2.5 ? 0.15 : 0.65;
    vec3 c = stone * (0.5 + toward) + sunny * toward * 0.035 * smoothstep(30.0, 200.0, dist);
    vec3 glow = vec3(0.0);
    if (side > 1.5 && side < 2.5) {
      vec2 b = min(q, CELL - q);
      float e = min(b.x, b.y);
      glow += lines * smoothstep(w * 1.5 + 0.05, w * 0.4 + 0.015, e) * 0.75;
      // A plate in the middle of some tops, like a chip on a board.
      float chip = max(abs(q.x - CELL * 0.5), abs(q.y - CELL * 0.5));
      glow += lines * step(0.6, luck) * (smoothstep(w * 1.4 + 0.04, w * 0.4, abs(chip - 0.85)) * 0.8 + step(chip, 0.8) * 0.06);
    } else {
      float a = side > 2.5 ? q.x : q.y, down = top - p.y;
      float seam = min(a, CELL - a);
      glow += lines * smoothstep(w * 1.6 + 0.05, w * 0.4 + 0.015, down) * 1.7;
      glow += lines * smoothstep(w * 1.4 + 0.03, w * 0.3, seam) * 0.2;
      glow += lines * exp(-down * 1.1) * 0.09;
      // Rows of data: short and long marks, some of them changing.
      float row = floor(down / 0.8), v = fract(down / 0.8) - 0.5;
      float r = hash(vec2(row, luck * 91.0) + id * 0.37), live = hash(vec2(row + floor(uTime * (0.4 + r)), luck * 57.0));
      float reach = 0.3 + 2.3 * hash(vec2(row * 1.7, luck * 33.0));
      float mark = smoothstep(w * 0.8 + 0.09, 0.05, abs(v) * 0.8) * step(0.45, a) * step(a, 0.45 + reach) * step(a, CELL - 0.45);
      glow += lines * mark * step(0.42, r) * step(0.6, down) * (0.14 + 0.9 * step(0.84, live)) * smoothstep(0.55, 0.12, w);
      // Light climbs up the tallest ones.
      float climb = fract((p.y - LAKE) * 0.045 - uTime * 0.16 + luck * 7.0);
      glow += (lines + 0.25) * step(0.86, luck) * smoothstep(w * 1.2 + 0.07, w * 0.4 + 0.02, abs(a - CELL * 0.5)) * (0.25 + 2.6 * pow(climb, 9.0));
    }
    return c + glow * exp(-dist * 0.0036);
  }
  vec3 sky(vec3 d, float clear) {
    float y = max(d.y, 0.0);
    vec3 c = mix(horizon, high, smoothstep(0.0, 0.2, y));
    c = mix(c, zenith, smoothstep(0.12, 0.5, y));
    float near = max(dot(d, sunAt), 0.0);
    // Thin clouds, lit from below by the sun.
    vec2 w = d.xz / (y + 0.09);
    float cloud = textureLod(uNoise, w * vec2(0.05, 0.028) + vec2(uTime * 0.0011, 0.0), 0.0).y * 0.62 + textureLod(uNoise, w * vec2(0.14, 0.062) - vec2(uTime * 0.002, 0.3), 0.0).y * 0.38;
    float bank = 0.5 * smoothstep(0.5, 0.78, cloud) * smoothstep(0.015, 0.09, y) * smoothstep(0.62, 0.2, y);
    c = mix(c, mix(high * 0.6, horizon, 0.35) + sunny * pow(near, 14.0) * 0.8, bank * 0.75);
    c += sunny * smoothstep(0.5, 0.6, cloud) * smoothstep(0.7, 0.6, cloud) * pow(near, 22.0) * 0.2 * smoothstep(0.015, 0.09, y);
    // Stars.
    vec2 s = vec2(atan(d.x, -d.z), d.y) * 210.0;
    vec2 id = floor(s);
    float luck = hash(id);
    vec2 off = fract(s) - 0.5 - (vec2(hash(id + 7.1), hash(id + 3.7)) - 0.5) * 0.7;
    c += vec3(0.8, 0.9, 1.0) * step(0.86, luck) * exp(-dot(off, off) * 90.0) * (luck - 0.82) * 7.0 * (0.7 + 0.3 * sin(uTime * 1.4 + luck * 90.0)) * smoothstep(0.1, 0.4, y) * (1.0 - bank) * clear;
    // Northern lights: curtains that hang down from the dark.
    if (aurora > 0.01) {
      float a = d.x / (0.35 + y);
      float wave = textureLod(uNoise, vec2(a * 0.16 + uTime * 0.004, 0.2 + uTime * 0.0021), 1.0).y - 0.5;
      for (int i = 0; i < 3; i++) {
        float k = float(i), foot = 0.13 + k * 0.065 + wave * (0.3 + k * 0.1) + 0.03 * sin(a * 4.0 + k * 2.0 + uTime * 0.2);
        float rays = 0.45 + 0.55 * textureLod(uNoise, vec2(a * 1.7 + k * 0.37, uTime * 0.006), 0.0).y;
        c += aurora * mix(vec3(0.1, 1.0, 0.62), vec3(0.5, 0.2, 1.0), smoothstep(0.0, 0.24, y - foot)) * smoothstep(-0.006, 0.012, y - foot) * exp(-max(y - foot, 0.0) * (11.0 - k * 2.0)) * rays * rays * 1.15;
      }
    }
    // The sun, and the light around it.
    float r = acos(min(near, 0.99999));
    float disc = smoothstep(big + uPixel * 1.2, big - uPixel * 1.2, r);
    c = mix(c, sunny * mix(vec3(1.0, 0.72, 0.5), vec3(1.25), smoothstep(-big, big * 0.8, d.y - sunAt.y)) * 1.35, disc);
    c += sunny * (exp(-max(r - big, 0.0) * 34.0) * 0.24 + exp(-max(r - big, 0.0) * 7.5) * 0.035) * (1.0 - disc);
    // The core: fine rings inside, and around it a dial that turns, with marks and arcs.
    vec2 on = vec2(dot(d - sunAt, normalize(cross(vec3(0.0, 1.0, 0.0), sunAt))), d.y - sunAt.y);
    float a = atan(on.y, on.x), turn = a / 6.2832, px = uPixel * 1.3;
    c *= 1.0 - disc * 0.2 * (0.5 + 0.5 * cos(r / big * 44.0)) * smoothstep(0.35, 0.95, r / big);
    float dial = smoothstep(px * 1.3, 0.0, abs(r - big * 1.3)) * 0.8;
    float marks = step(abs(fract(turn * 72.0 + uTime * 0.05) - 0.5), 0.14) * smoothstep(px, 0.0, abs(r - big * 1.42) - big * 0.045);
    float arcs = smoothstep(px, 0.0, abs(r - big * 1.62) - big * 0.022) * step(fract(turn * 3.0 - uTime * 0.03), 0.55);
    float rim = smoothstep(px * 1.2, 0.0, abs(r - big * 2.05)) * (0.35 + 1.2 * pow(fract(turn - uTime * 0.07), 8.0));
    if (near > 0.5) c += (lines * 0.85 + 0.12) * (dial + marks * 0.7 + arcs * 1.1 + rim) * uRise;
    return c;
  }
  /** The gates: one for each chapter that comes after this one, with its number. */
  vec4 gates(vec3 o, vec3 d, float far) {
    vec4 c = vec4(0.0);
    for (int i = 6; i >= 0; i--) {
      float k = float(i), z = gateAt(k), t = (z - o.z) / d.z;
      if (t < 0.0 || t > far) continue;
      vec3 p = o + d * t;
      vec2 half2 = vec2(6.2, 15.2);
      vec2 q = vec2(p.x - middle(z), p.y - LAKE - half2.y);
      vec2 b = abs(q) - half2;
      float e = max(b.x, b.y), w = uPixel * t;
      if (e > 6.0) continue;
      // In front of the core they fade into its light.
      float fade = exp(-t * 0.0032) * (1.0 - 0.86 * smoothstep(big * 1.12, big * 0.9, acos(min(dot(d, sunAt), 0.99999))));
      // A solid frame, with a bright line on both edges of it.
      float bar = smoothstep(w, -w, abs(e + 0.19) - 0.19);
      float edge = smoothstep(w * 1.3 + 0.05, w * 0.4 + 0.02, abs(e)) + 0.55 * smoothstep(w * 1.2 + 0.03, w * 0.3 + 0.01, abs(e + 0.38));
      vec2 corner = -b;
      float bracket = bar * step(max(corner.x, corner.y), 2.6);
      float along = b.x > b.y ? q.y : q.x;
      float tick = bar * step(abs(fract(along * 1.25) - 0.5), 0.09) * step(-0.24, e) * smoothstep(0.35, 0.1, w);
      // Light runs round the frame, one gate after the other.
      float beat = pow(0.5 + 0.5 * sin(uTime * 1.5 - k * 0.8), 6.0);
      vec3 g = lines * (edge * (1.5 + beat * 1.8) + bracket * 0.55 + tick * 0.5) + vec3(0.7, 0.85, 1.0) * edge * beat * 0.5;
      g += lines * exp(-abs(e) * 0.85) * (0.07 + 0.1 * beat);
      // The number hangs inside the top left corner.
      vec2 n = (q - vec2(-half2.x + 1.0, half2.y - 2.75)) / vec2(2.3, 1.7);
      if (n.x > 0.0 && n.x < 1.0 && n.y > 0.0 && n.y < 1.0) g += (lines + 0.35) * texture2D(uNumbers, vec2((n.x + k) / 7.0, n.y)).r * 1.5;
      float solid = bar * 0.85;
      c.rgb = c.rgb * (1.0 - solid * fade) + (g + stone * bar) * fade;
      c.a = max(c.a * (1.0 - solid * fade), solid * fade);
    }
    return c;
  }
  void main() {
    vec4 h = uLens * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
    vec3 d = normalize(mat3(uEye) * (h.xyz / h.w));
    vec3 o = uFrom;
    // The hour of the day changes in a ring that runs out from the touch.
    vec3 lo = (uDoor * vec4(o, 1.0)).xyz, ld = mat3(uDoor) * d;
    vec2 on = lo.xy - ld.xy * lo.z / ld.z;
    float r = length(on - uWash.xy);
    float m = smoothstep(uWash.z + 0.12, uWash.z - 0.5, r + (textureLod(uNoise, on * 0.05, 0.0).y - 0.5) * 1.3);
    zenith = mix(uZenith[0], uZenith[1], m); high = mix(uHigh[0], uHigh[1], m); horizon = mix(uHorizon[0], uHorizon[1], m);
    sunny = mix(uSun[0], uSun[1], m); misty = mix(uMist[0], uMist[1], m); lines = mix(uLines[0], uLines[1], m); stone = mix(uStone[0], uStone[1], m);
    big = mix(uSize.x, uSize.y, m); aurora = mix(uAurora.x, uAurora.y, m);
    sunAt = normalize(vec3(uAxis.y, mix(-0.12, 0.022 + big * 0.95, uRise), -1.0));

    float far = 900.0, hit = -1.0;
    float water = d.y < 0.0 ? (LAKE - o.y) / d.y : 1e5;
    vec2 id;
    vec2 met = blocks(o, d, min(water, 330.0), STEPS, id);
    hit = met.x;
    vec3 c;
    float dist;
    if (hit > 0.0) {
      dist = hit;
      c = block(o + d * dist, d, dist, met.y, id);
    } else if (water < 1e4) {
      dist = water;
      vec3 p = o + d * dist;
      // The lake: almost a mirror.
      vec2 g = (vec2(textureLod(uNoise, p.xz * vec2(0.013, 0.05) + uTime * 0.0035, 1.0).y, textureLod(uNoise, p.xz * vec2(0.017, 0.043) - uTime * 0.003 + 0.4, 0.0).y) - 0.5) * smoothstep(420.0, 30.0, dist);
      vec3 v = normalize(vec3(d.x + g.x * 0.022, -d.y + g.y * 0.04, d.z));
      v.y = abs(v.y);
      c = sky(v, 0.6);
      vec2 other;
      vec2 back = blocks(p + v * 0.01, v, 300.0, STEPS / 4, other);
      float dark = back.x;
      if (dark > 0.0) c = mix(block(p + v * dark, v, dist + dark, back.y, other), mix(misty, horizon, 0.3) * 0.25, 1.0 - exp(-(dist + dark) * 0.0045));
      vec4 more = gates(p, v, dark > 0.0 ? dark : 1e4);
      c = c * (1.0 - more.a) + more.rgb;
      float fresnel = 0.16 + 0.84 * pow(1.0 - v.y, 5.0);
      c = c * fresnel + stone * 0.12;
      // The path of light goes straight to the core. Two thinner lanes run beside it.
      float x = abs(p.x - middle(p.z) + g.x * 0.25);
      float wide = max(0.1, dist * uPixel * 0.8), thin = max(0.035, dist * uPixel * 0.7);
      float run = 0.7 + 1.6 * pow(fract(p.z * 0.021 + uTime * 0.32), 10.0);
      float air2 = exp(-dist * 0.0024) * uRise;
      c += (vec3(0.85, 0.95, 1.0) * 1.5 * exp(-x * x / (wide * wide)) + lines * (0.3 / (1.0 + x * x * 0.8) + 0.04 * exp(-x * 0.14))) * run * air2;
      float lane = min(abs(x - 2.4), abs(x - 4.8));
      float dash = step(fract(p.z * 0.11 + uTime * (x < 3.6 ? 0.5 : -0.35)), 0.3);
      c += lines * smoothstep(thin * 1.6, thin * 0.4, lane) * (0.22 + 0.9 * dash) * air2;
      // At every gate, light runs from the path into the blocks.
      for (int i = 0; i < 7; i++) {
        float off = abs(p.z - gateAt(float(i)) - 1.6);
        c += lines * smoothstep(thin * 1.8, thin * 0.4, off) * step(x, 7.0) * (0.35 + 2.2 * pow(fract(uTime * 0.45 - x * 0.09 + float(i) * 0.3), 8.0)) * air2;
      }
    } else {
      dist = far;
      c = sky(d, 1.0);
    }
    if (dist < far - 1.0) {
      // Air: the further away, the more it takes on the colour of the light. Mist lies on the lake.
      float toward = pow(max(dot(d, normalize(vec3(sunAt.x, 0.0, sunAt.z))), 0.0), 9.0);
      vec3 air = mix(misty, horizon, 0.12 + 0.5 * toward) * 0.24 + sunny * toward * 0.05;
      float low = min(o.y, o.y + d.y * dist) - LAKE;
      float haze = 1.0 - exp(-max(dist - 50.0, 0.0) * 0.0021 - max(dist - 60.0, 0.0) * 0.0052 * exp(-max(low, 0.0) * 0.3));
      c = mix(c, air, haze * (hit > 0.0 ? 1.0 : 0.62));
    }
    vec4 more = gates(o, d, dist);
    c = c * (1.0 - more.a) + more.rgb;
    c *= 0.12 + 0.88 * uRise;
    // Where one hour washes over the other, the edge glows.
    c += (lines + 0.4) * exp(-pow((r + (textureLod(uNoise, on * 0.05, 0.0).y - 0.5) * 1.3 - uWash.z + 0.2) * 9.0, 2.0)) * smoothstep(0.0, 0.4, uWash.z) * smoothstep(9.5, 5.0, uWash.z) * 0.9;
    gl_FragColor = vec4(max(c, 0.0), 1.0);
  }
`

const COLOURS = ['zenith', 'high', 'horizon', 'sun', 'mist', 'lines', 'stone'] as const

export class Valley {
  /** The view of it, as the camera sees it: the same spot on screen is the same spot here. */
  readonly view: WebGLRenderTarget
  /** 0 to 1: the sun comes up. */
  rise = 0
  readonly uniforms
  private scene = new Scene()
  private flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private noise: DataTexture
  private numbers = makeNumbers()
  private material: ShaderMaterial
  private hour = 0
  private washing = 99
  private size = new Vector2()
  constructor(few: boolean, door: Matrix4) {
    this.view = new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false })
    this.noise = makeNoise(few ? 512 : 1024)
    const pair = (key: (typeof COLOURS)[number]) => ({ value: [new Color(HOURS[0][key]), new Color(HOURS[0][key])] })
    this.uniforms = {
      uEye: { value: new Matrix4() }, uLens: { value: new Matrix4() }, uFrom: { value: new Vector3() }, uAxis: { value: new Vector2(0, 0.16) }, uNoise: { value: this.noise }, uNumbers: { value: this.numbers }, uTime: { value: 0 }, uRise: { value: 0 }, uPixel: { value: 0.001 },
      uZenith: pair('zenith'), uHigh: pair('high'), uHorizon: pair('horizon'), uSun: pair('sun'), uMist: pair('mist'), uLines: pair('lines'), uStone: pair('stone'),
      uSize: { value: new Vector2(HOURS[0].size, HOURS[0].size) }, uAurora: { value: new Vector2() },
      uDoor: { value: door.clone().invert() }, uWash: { value: new Vector3(0, 0, -9) },
    }
    this.material = new ShaderMaterial({
      uniforms: this.uniforms,
      defines: { STEPS: few ? 64 : 96 },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: valley,
      depthTest: false,
      depthWrite: false,
    })
    const quad = new Mesh(new PlaneGeometry(2, 2), this.material)
    quad.frustumCulled = false
    this.scene.add(quad)
  }
  /** The next hour of the day washes in, from this spot on the door. */
  turn(x: number, y: number) {
    this.settle()
    const next = HOURS[(this.hour + 1) % HOURS.length]
    const u = this.uniforms
    for (const [key, uniform] of [['zenith', u.uZenith], ['high', u.uHigh], ['horizon', u.uHorizon], ['sun', u.uSun], ['mist', u.uMist], ['lines', u.uLines], ['stone', u.uStone]] as const) uniform.value[1].set(next[key])
    u.uSize.value.y = next.size
    u.uAurora.value.y = next.aurora
    u.uWash.value.set(x, y, 0)
    this.washing = 0
  }
  /** The new hour is everywhere now. */
  private settle() {
    if (this.washing > 90) return
    this.washing = 99
    this.hour = (this.hour + 1) % HOURS.length
    const u = this.uniforms
    for (const uniform of [u.uZenith, u.uHigh, u.uHorizon, u.uSun, u.uMist, u.uLines, u.uStone]) uniform.value[0].copy(uniform.value[1])
    u.uSize.value.x = u.uSize.value.y
    u.uAurora.value.x = u.uAurora.value.y
    u.uWash.value.z = -9
  }
  reset() {
    this.settle()
    while (this.hour) {
      this.turn(0, 0)
      this.settle()
    }
  }
  /** The colour of the light that falls out of the door. */
  shine(target: Color) {
    const u = this.uniforms, k = MathUtils.clamp(u.uWash.value.z / 6, 0, 1)
    return target.copy(u.uMist.value[0]).lerp(u.uMist.value[1], k).multiplyScalar(this.rise)
  }
  /** Draws the part of the screen where it can be seen: left, bottom, right, top, from 0 to 1. */
  draw(gl: WebGLRenderer, camera: PerspectiveCamera, dt: number, share: number, [x0, y0, x1, y1]: number[]) {
    if (this.washing < 90) {
      this.washing += dt
      this.uniforms.uWash.value.z = this.washing * 3.1 + this.washing ** 2 * 1.4
      if (this.uniforms.uWash.value.z > 11) this.settle()
    }
    gl.getDrawingBufferSize(this.size)
    const width = Math.max(Math.round(this.size.x * share), 4), height = Math.max(Math.round(this.size.y * share), 4)
    if (this.view.width !== width || this.view.height !== height) this.view.setSize(width, height)
    const u = this.uniforms
    u.uEye.value.copy(camera.matrixWorld)
    u.uLens.value.copy(camera.projectionMatrixInverse)
    u.uFrom.value.setFromMatrixPosition(camera.matrixWorld)
    // On a phone the visitor stands further to the right. The path still leads through the middle of the door.
    const stand = ride.narrow ? 1.4 : 0
    u.uAxis.value.set(stand, (HERO.at[0] - stand) / (11 - HERO.at[2]))
    u.uTime.value += dt
    u.uRise.value = this.rise
    u.uPixel.value = (2 * Math.tan(MathUtils.degToRad(camera.fov / 2))) / height
    const left = MathUtils.clamp(Math.floor(x0 * width), 0, width), low = MathUtils.clamp(Math.floor(y0 * height), 0, height)
    const wide = MathUtils.clamp(Math.ceil(x1 * width), 0, width) - left, tall = MathUtils.clamp(Math.ceil(y1 * height), 0, height) - low
    if (wide <= 0 || tall <= 0) return
    const before = gl.getRenderTarget()
    this.view.scissorTest = true
    this.view.scissor.set(left, low, wide, tall)
    gl.setRenderTarget(this.view)
    gl.render(this.scene, this.flat)
    gl.setRenderTarget(before)
  }
  dispose() {
    this.view.dispose()
    this.noise.dispose()
    this.numbers.dispose()
    this.material.dispose()
  }
}
