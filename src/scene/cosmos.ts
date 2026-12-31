import { AdditiveBlending, BufferAttribute, CatmullRomCurve3, Color, DataTexture, Euler, FloatType, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, MathUtils, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, Quaternion, RepeatWrapping, RGBAFormat, Scene, ShaderMaterial, TubeGeometry, Vector2, Vector3, type WebGLRenderer, WebGLRenderTarget } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { HERO, smoothKeys } from '../journey'

// The world in the mirror: a calm sea on a moon, and over it a giant planet with rings. The line of light
// runs on across the water, up through the rings and down to that planet. The ride follows it, dives into
// the clouds, and what lies below them is the valley of the first project.
//
// It has its own space: the sea is at y = 0, and the visitor looks along -z. All of it is one picture,
// calculated for every pixel, so it stays sharp from however near it is seen.

type World = { deep: string; gas: string; glow: string; light: string; dark: string; accent: string; ring: string; sun: string }
const WORLDS: World[] = [
  // Gold over blue and violet.
  { deep: '#01020b', gas: '#1d49c4', glow: '#7d3fc0', light: '#ffe2b8', dark: '#7c4a2c', accent: '#d98a52', ring: '#e8cfa8', sun: '#fff1dc' },
  // Scarlet.
  { deep: '#080104', gas: '#c01e30', glow: '#ff7a3a', light: '#ffb79a', dark: '#5c1020', accent: '#ff4a2a', ring: '#ffc9b0', sun: '#ffe0cc' },
  // Ice over green and blue.
  { deep: '#01070b', gas: '#0f8f94', glow: '#3f6af0', light: '#e6fbff', dark: '#1f6a86', accent: '#7fe0d8', ring: '#c8ecf2', sun: '#f2ffff' },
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


const PLANET = { at: new Vector3(14, 118, -600), radius: 70, inner: 1.36, outer: 2.35 }
/** Which way the planet, and with it the rings, is tilted. */
const POLE = new Vector3(0.36, 0.9, 0.3).normalize()
const EAST = new Vector3(0, 0, 1).cross(POLE).normalize()
const NORTH = POLE.clone().cross(EAST)
const vec = (v: Vector3) => `vec3(${v.toArray().map((n) => n.toFixed(5)).join(', ')})`

const space = /* glsl */ `
  #define AT ${vec(PLANET.at)}
  #define SIZE ${PLANET.radius.toFixed(1)}
  #define POLE ${vec(POLE)}
  #define EAST ${vec(EAST)}
  #define NORTH ${vec(NORTH)}
  #define IN_ ${PLANET.inner.toFixed(2)}
  #define OUT_ ${PLANET.outer.toFixed(2)}
  uniform sampler2D uNoise;
  uniform vec3 uDeep;
  uniform vec3 uGas;
  uniform vec3 uGlow;
  uniform vec3 uLight;
  uniform vec3 uDark;
  uniform vec3 uAccent;
  uniform vec3 uRing;
  uniform vec3 uSun;
  uniform vec3 uHaze;
  uniform float uTime;
  uniform float uRise;
  uniform float uPixel;
  uniform float uDive;
  uniform mat4 uRay;
  uniform vec3 uEye;
  varying vec2 vAt;
  const vec3 SUN = vec3(-0.8, 0.42, 0.43);
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  vec4 look(vec2 p, float lod) { return textureLod(uNoise, p, max(lod, 0.0)); }

  /** Small sharp stars, and a few large ones. */
  vec3 stars(vec2 a, float cells, float share, float size) {
    vec2 g = a * cells, i = floor(g);
    float luck = hash(i);
    vec2 off = fract(g) - 0.5 - (vec2(hash(i + 7.1), hash(i + 3.7)) - 0.5) * 0.6;
    float wide = max(size, uPixel * cells * 0.8);
    float b = step(1.0 - share, luck) * exp(-dot(off, off) / (wide * wide)) * min(size * size / (wide * wide) * 3.0, 1.0);
    return mix(vec3(0.7, 0.82, 1.0), vec3(1.0, 0.86, 0.7), hash(i + 1.3)) * b * (0.3 + 1.7 * pow(hash(i + 9.9), 3.0));
  }
  /** Clouds of gas between the stars: filaments, lit from inside. */
  vec3 heaven(vec3 d) {
    vec2 a = vec2(atan(d.x, -d.z), asin(clamp(d.y, -1.0, 1.0)));
    vec2 q = a * 0.42 + vec2(0.13, 0.31);
    vec2 pull = vec2(look(q * 0.8 + uTime * 0.0004, 1.0).y, look(q * 0.8 + 0.5, 1.0).y) - 0.5;
    vec2 w = q + pull * 0.34;
    float soft = look(w, 0.5).y, fine = look(w * 2.7 + pull * 0.2, 0.0).y, thread = look(w * 0.9 + 0.2, 0.0).x;
    // It lies across the sky as one broad river.
    float river = exp(-pow((a.y - 0.2 - a.x * 0.75 + pull.x * 0.35) * 3.0, 2.0));
    float gas = smoothstep(0.32, 0.82, soft * 0.65 + fine * 0.35) * (0.18 + river);
    vec3 c = uDeep + uGas * gas * 0.24 + uGlow * pow(gas, 2.4) * 0.4 + uGlow * pow(thread, 4.0) * river * 0.24;
    c += uSun * pow(gas, 5.0) * 0.5;
    // Dark dust in front of it.
    c *= mix(1.0, 0.3, smoothstep(0.52, 0.74, look(w * 1.6 + 0.7, 0.0).y) * river);
    return c + stars(a, 60.0, 0.035, 0.035) * 1.5 + stars(a + 3.3, 150.0, 0.07, 0.06) * 0.7 + stars(a + 8.1, 18.0, 0.035, 0.022) * 4.0;
  }
  /** The rings: how dense they are this far out. */
  float dense(float r, float lod) {
    float x = (r - IN_) / (OUT_ - IN_);
    float d = 0.35 + 0.9 * look(vec2(r * 0.41, 0.37), lod - 1.0).y - 0.45 * look(vec2(r * 1.9, 0.77), lod + 1.0).y + 0.5 * (look(vec2(r * 7.0, 0.11), lod + 3.0).y - 0.5);
    d *= smoothstep(0.0, 0.05, x) * smoothstep(1.0, 0.97, x) * (0.35 + 0.65 * smoothstep(0.08, 0.3, x));
    d *= 1.0 - 0.94 * smoothstep(0.012, 0.006, abs(x - 0.63)) - 0.6 * smoothstep(0.006, 0.002, abs(x - 0.87));
    return clamp(d, 0.0, 1.0);
  }
  vec2 ball(vec3 o, vec3 d, vec3 at, float r) {
    vec3 m = o - at;
    float b = dot(m, d), c = dot(m, m) - r * r, h = b * b - c;
    if (h < 0.0) return vec2(-1.0, sqrt(max(dot(m, m) - b * b, 0.0)) / r);
    return vec2(-b - sqrt(h), 0.0);
  }
  vec3 planet(vec3 p, vec3 d, float t) {
    vec3 n = normalize(p - AT);
    float lat = dot(n, POLE), lon = atan(dot(n, EAST), dot(n, NORTH)) / 6.28319 + uTime * 0.0012;
    float nv = max(dot(n, -d), 0.0), foot = log2(512.0 * t * uPixel / SIZE / 6.28319 / max(nv, 0.15));
    // Belts of cloud, pulled into whirls where they meet.
    float shear = look(vec2(lon * 3.0, lat * 1.1), foot + 1.6).y - 0.5, curl = look(vec2(lon * 9.0 + shear * 0.5, lat * 4.0), foot + 3.2).y - 0.5;
    float y = lat + shear * 0.075 + curl * 0.028;
    float belt = look(vec2(0.21, y * 0.62), 2.0).y, thin2 = look(vec2(0.67, y * 2.6), 1.5).y;
    vec3 c = mix(uDark, uLight, smoothstep(0.3, 0.7, belt * 0.7 + thin2 * 0.3));
    c = mix(c, uAccent, smoothstep(0.56, 0.72, thin2) * 0.6);
    float wisp = look(vec2(lon * 11.0 + curl * 0.8, y * 6.0), foot + 3.6).y * 0.6 + look(vec2(lon * 23.0 - curl, y * 9.0 + shear), foot + 4.6).y * 0.4;
    c *= 0.5 + wisp;
    float sun = dot(n, SUN), day = smoothstep(-0.12, 0.55, sun);
    // The rings throw their shadow on it.
    float s = -dot(p - AT, POLE) / dot(SUN, POLE);
    float shade = s > 0.0 ? dense(length(p + SUN * s - AT) / SIZE, 1.0) * 0.8 : 0.0;
    c = c * c * 1.5 * day * (1.0 - shade) * uSun;
    // Air at the rim: bright where the sun is, blue at night.
    float rim = pow(1.0 - nv, 3.2);
    return c + (uGas * 0.5 + uLight * 0.45) * rim * smoothstep(-0.35, 0.5, sun) * 1.1 + uGas * rim * 0.06;
  }
  vec4 rings(vec3 o, vec3 d, out float t) {
    float down = dot(d, POLE);
    t = -dot(o - AT, POLE) / down;
    if (t <= 0.0) return vec4(0.0);
    vec3 p = o + d * t - AT;
    float r = length(p) / SIZE;
    if (r < IN_ || r > OUT_) return vec4(0.0);
    float lod = log2(512.0 * t * uPixel / SIZE / max(abs(down), 0.05) * 0.41);
    float a = dense(r, lod);
    // From nearby it turns out to be ice and stones.
    float near = smoothstep(90.0, 14.0, t), way = atan(dot(p, EAST), dot(p, NORTH)) / 6.28319;
    float grain = look(vec2(way * 120.0 + r * 17.0, r * 34.0), lod + 6.0).y * 0.5 + look(vec2(way * 420.0 - r * 71.0, r * 130.0), lod + 8.0).y * 0.5;
    a *= mix(1.0, 0.25 + 0.95 * smoothstep(0.38, 0.62, grain), near);
    float lit = 0.75 + 0.55 * look(vec2(r * 2.3, 0.51), lod + 1.0).y;
    vec2 back = ball(AT + p, SUN, AT, SIZE);
    float dark = back.x > 0.0 ? 0.03 : smoothstep(1.0, 1.03, dot(p, SUN) < 0.0 ? back.y : 9.0);
    return vec4(uRing * uSun * lit * dark * (0.5 + 0.35 * near), a * 0.94);
  }
  vec3 moon(vec3 o, vec3 d, vec3 c, vec3 at, float r, vec3 tone) {
    vec2 hit = ball(o, d, at, r);
    float soft = uPixel * length(at - o) / r;
    if (hit.x < 0.0) return c;
    vec3 n = normalize(o + d * hit.x - at);
    float bumps = look(n.xy * 0.4 + 0.3, 1.0).x * 0.7 + look(n.xy * 1.3, 1.0).y * 0.5;
    return mix(c, tone * bumps * smoothstep(-0.05, 0.6, dot(n, SUN)) + uGas * 0.012, smoothstep(0.0, soft * 6.0, dot(n, -d)));
  }
  vec3 sky(vec3 o, vec3 d) {
    vec3 c = heaven(d);
    c = moon(o, d, c, vec3(-128.0, 330.0, -1300.0), 26.0, vec3(0.8, 0.82, 0.88));
    c = moon(o, d, c, vec3(118.0, 92.0, -820.0), 7.0, uLight * 0.8);
    float t1;
    vec4 ice = rings(o, d, t1);
    vec2 hit = ball(o, d, AT, SIZE);
    if (hit.x > 0.0) {
      if (t1 > hit.x) c = mix(c, ice.rgb, ice.a);
      float soft = clamp((SIZE - length(cross(AT - o, d))) / (hit.x * uPixel), 0.0, 1.0);
      c = mix(c, planet(o + d * hit.x, d, hit.x), soft);
      if (t1 <= hit.x) c = mix(c, ice.rgb, ice.a);
    } else {
      // A thin line of air around the planet.
      vec3 close = normalize(o + d * max(dot(AT - o, d), 0.0) - AT);
      c += (uGas * 0.6 + uLight * 0.4) * exp(-(hit.y - 1.0) * 26.0) * step(1.0, hit.y) * smoothstep(-0.3, 0.6, dot(close, SUN)) * 0.6 * step(0.0, dot(AT - o, d));
      c = mix(c, ice.rgb, ice.a);
    }
    return c;
  }
`
const picture = /* glsl */ `
  ${space}
  /** Far mountains of ice along the horizon. */
  float range(float a, float k) { return look(vec2(a * 0.5 + k, 0.2 + k), 0.0).x * 0.7 + look(vec2(a * 2.3 + k, 0.6), 0.0).x * 0.3; }
  void main() {
    vec4 far = uRay * vec4(vAt, 1.0, 1.0);
    vec3 d = normalize(far.xyz / far.w - uEye), o = uEye;
    float low = 1.0 - smoothstep(12.0, 90.0, o.y), a = atan(d.x, -d.z);
    vec3 mist = uGas * 0.11 + uGlow * 0.04 + uLight * 0.008;
    vec3 c;
    bool sea = d.y < -0.0004 && low > 0.0;
    vec3 look2 = d;
    float glint = 0.0;
    if (sea) {
      float t = -o.y / d.y;
      vec2 p = o.xz + d.xz * t;
      float lod = log2(max(t * uPixel / max(-d.y, 0.02), 0.0001) * 512.0 * 0.05);
      // Long, slow waves. Far away the sea is a mirror.
      vec2 e = vec2(0.006, 0.0), q = p * vec2(0.012, 0.03) + vec2(uTime * 0.002, uTime * 0.004), w = p * vec2(0.05, 0.13) - uTime * vec2(0.003, 0.009);
      vec2 g = vec2(look(q + e, lod).y - look(q - e, lod).y, look(q + e.yx, lod).y - look(q - e.yx, lod).y) * 0.9
        + vec2(look(w + e, lod + 1.5).y - look(w - e, lod + 1.5).y, look(w + e.yx, lod + 1.5).y - look(w - e.yx, lod + 1.5).y) * 0.42;
      vec3 n = normalize(vec3(-g.x * 0.45, 1.0, -g.y));
      look2 = reflect(d, n);
      look2.y = abs(look2.y);
      o = vec3(p.x, 0.01, p.y);
      glint = 0.06 + 0.94 * pow(1.0 - max(dot(n, -d), 0.0), 4.0);
    }
    c = sky(o, look2);
    // Two rows of mountains, the nearer one darker. The water carries them too.
    float el = look2.y, ra = atan(look2.x, -look2.z), w = uPixel * 1.5;
    float h1 = range(ra * 1.3, 0.1) * 0.115 - 0.025, h2 = range(ra * 1.9, 0.43) * 0.075 - 0.024;
    vec3 stone = mist * 0.5 + uGas * 0.05 * smoothstep(h1 - 0.05, h1, el) + uSun * 0.05 * smoothstep(h1 - 0.006, h1, el) * smoothstep(0.5, -0.5, ra);
    c = mix(c, stone, smoothstep(h1 + w, h1 - w, el) * low);
    c = mix(c, uDeep + mist * 0.3 * smoothstep(0.03, 0.0, el), smoothstep(h2 + w, h2 - w, el) * low);
    c += mist * exp(-abs(el) * 34.0) * low * 0.8;
    if (sea) {
      c = c * glint * 0.9 + uDeep * 0.6 + uGas * 0.012;
      c = mix(c, mist * 1.3, exp(d.y * 90.0) * 0.6);
      if (low < 1.0) c = mix(sky(uEye, d), c, low);
    }
    c *= uRise;
    // Into the clouds of the planet.
    float puff = look(vec2(a * 0.7 + uDive * 0.3, d.y * 0.8 - uDive * 0.9), 0.0).y * 0.65 + look(vec2(a * 2.1, d.y * 2.4 - uDive * 2.6), 0.0).y * 0.35;
    c = mix(c, uHaze * (0.55 + 1.1 * puff), smoothstep(0.0, 1.0, uDive * 1.7 - (1.0 - puff) * 0.7));
    gl_FragColor = vec4(clamp(c, 0.0, 30.0), 1.0);
  }
`
/** The line never gets thinner than a pixel, so it doesn't break into dots. */
const wireVertex = /* glsl */ `
  attribute vec2 aWay;
  uniform float uPixel;
  uniform float uThick;
  uniform vec3 uShift;
  varying float vAlong;
  varying float vThin;
  varying float vDeep;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vN = normal;
    vAlong = aWay.x;
    // Its beginning stays with the light on the glass.
    vec3 at = position + uShift * max(1.0 - aWay.x / LENGTH, 0.0);
    float thick = max(uThick, uPixel * distance(cameraPosition, at) * 0.5);
    vV = cameraPosition - at;
    vThin = uThick / thick;
    vec3 w = at + normal * thick;
    vDeep = distance(position, ${vec(PLANET.at)}) - ${PLANET.radius.toFixed(1)};
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  }
`
const wire = /* glsl */ `
  uniform float uOn;
  uniform float uTime;
  uniform float uDive;
  uniform float uCore;
  varying float vAlong;
  varying float vThin;
  varying float vDeep;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    if (vDeep < 0.0) discard;
    float on = smoothstep(0.0, 9.0, uOn - vAlong) * smoothstep(0.0, 5.0, vDeep) * (1.0 - uDive);
    float pulse = pow(0.5 + 0.5 * sin(vAlong * 0.09 - uTime * 2.4), 30.0);
    vec3 c = (vec3(0.45, 1.1, 2.6) + vec3(2.4, 2.9, 3.6) * pulse + vec3(1.1)) * on * mix(0.22, 1.0, vThin);
    // The light around it is soft, and strongest in the middle.
    if (uCore < 0.5) c = vec3(0.3, 0.75, 2.2) * on * pow(abs(dot(normalize(vN), normalize(vV))), 5.0);
    gl_FragColor = vec4(c * uCore, 1.0);
  }
`

/** Round tubes with no thickness of their own: the shader gives it to them. */
function tubes(curves: CatmullRomCurve3[], detail: number) {
  const parts = curves.map((curve) => {
    const tube = new TubeGeometry(curve, detail, 1, 5, false)
    const { position, normal, uv } = tube.attributes
    const size = curve.getLength()
    const way = new Float32Array(position.count * 2)
    for (let i = 0; i < position.count; i++) {
      position.setXYZ(i, position.getX(i) - normal.getX(i), position.getY(i) - normal.getY(i), position.getZ(i) - normal.getZ(i))
      way[i * 2] = uv.getX(i) * size
    }
    tube.setAttribute('aWay', new BufferAttribute(way, 2))
    return tube
  })
  return mergeGeometries(parts)!
}


const COLOURS = ['deep', 'gas', 'glow', 'light', 'dark', 'accent', 'ring', 'sun'] as const

/** From the hero to this world: where a place beside the mirror would be on the other side of it. */
const SCALE = 1.6
const GATE = new Vector3(4.6, 0, 15)
const toWorld = (() => {
  const [x, y, z] = HERO.at
  const floor = y - HERO.door[1] / 2
  return new Matrix4().makeTranslation(GATE.x, GATE.y, GATE.z).multiply(new Matrix4().makeRotationY(0.16)).multiply(new Matrix4().makeScale(SCALE, SCALE, SCALE)).multiply(new Matrix4().makeTranslation(-x, -floor, -z))
})()
const turnToWorld = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.16)

// The flight behind the line: low over the water, up, through the rings, and down to the planet.
// [time, x, height, z, looking at x, y, z, roll, field of view]
const flight = smoothKeys([
  [0.3, 4.4, 6.6, 21, 6, 22, -200, 0, 50],
  [0.48, 2.6, 6, -30, 8, 50, -300, -0.05, 62],
  [0.62, 0, 18, -170, 12, 100, -600, -0.14, 70],
  [0.76, -4, 58, -340, 12, 106, -600, -0.26, 74],
  [0.87, 2, 86, -440, 13, 110, -600, -0.16, 76],
  [0.98, 6, 92, -500, 13, 114, -600, 0.02, 72],
  [1.12, 4, 96, -532, 13, 116, -600, 0.05, 64],
  [1.3, 6, 104, -538, 14, 118, -600, 0.05, 60],
])

export class Cosmos {
  /** The view of it, as the visitor sees it: the same spot on screen is the same spot here. */
  readonly view: WebGLRenderTarget
  readonly noise: DataTexture
  /** 0 to 1: the light comes on. */
  rise = 0
  readonly uniforms
  private scene = new Scene()
  private eye = new PerspectiveCamera(45, 1, 0.2, 2000)
  private world = 0
  private start = new Vector3()
  private from: World = WORLDS[0]
  private mixed = 1
  private size = new Vector2()
  private key: number[] = []
  private spot = new Vector3()
  private to = new Vector3()
  private turned = new Quaternion()
  private roll = new Quaternion().setFromEuler(new Euler())
  private facing = new Matrix4()
  constructor(few: boolean) {
    this.view = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: few ? 0 : 4 })
    this.noise = makeNoise(few ? 256 : 512)
    const u = (this.uniforms = {
      uNoise: { value: this.noise }, uDeep: { value: new Color() }, uGas: { value: new Color() }, uGlow: { value: new Color() }, uLight: { value: new Color() }, uDark: { value: new Color() }, uAccent: { value: new Color() }, uRing: { value: new Color() }, uSun: { value: new Color() },
      uHaze: { value: new Color('#17386b') }, uRise: { value: 0 }, uOn: { value: 0 }, uTime: { value: 0 }, uPixel: { value: 0.001 }, uDive: { value: 0 }, uRay: { value: new Matrix4() }, uEye: { value: new Vector3() }, uShift: { value: new Vector3() },
    })
    this.paint()
    const sheet = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ uniforms: u, vertexShader: 'varying vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.9999, 1.0); }', fragmentShader: picture, depthWrite: false, depthTest: false }))
    sheet.renderOrder = -1
    // The line goes on where it touches the glass.
    const start = this.start.set(...HERO.core).applyMatrix4(toWorld)
    const end = new Vector3(8, 100, -560)
    const way = new CatmullRomCurve3([0, 0.33, 0.67, 1].map((k) => start.clone().lerp(end, k).add(new Vector3(0, -34 * k * (1 - k), 0))))
    const line = tubes([way], 500)
    const parts: Mesh[] = [sheet]
    for (const [thick, core] of [[0.7, 0.3], [0.05, 1]])
      parts.push(new Mesh(line, new ShaderMaterial({ defines: { LENGTH: way.getLength().toFixed(1) }, uniforms: { ...u, uThick: { value: thick }, uCore: { value: core } }, vertexShader: wireVertex, fragmentShader: wire, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending })))
    for (const part of parts) {
      part.frustumCulled = false
      this.scene.add(part)
    }
  }
  /** Where the light touches the glass. The line goes on from there. */
  touch(place: Vector3, share: number) {
    this.uniforms.uShift.value.copy(place).applyMatrix4(toWorld).sub(this.start).multiplyScalar(share)
  }
  /** The next world. */
  turn() {
    this.from = this.mixed >= 1 ? WORLDS[this.world] : this.from
    this.world = (this.world + 1) % WORLDS.length
    this.mixed = 0
  }
  reset() {
    this.world = 0
    this.mixed = 1
    this.paint()
  }
  private paint() {
    const u = this.uniforms, to = WORLDS[this.world], k = MathUtils.smootherstep(this.mixed, 0, 1)
    const other = new Color()
    for (const key of COLOURS) {
      const uniform = { deep: u.uDeep, gas: u.uGas, glow: u.uGlow, light: u.uLight, dark: u.uDark, accent: u.uAccent, ring: u.uRing, sun: u.uSun }[key]
      uniform.value.set(this.from[key]).lerp(other.set(to[key]), k)
    }
  }
  /** The colour of the light that falls out of the mirror. */
  shine(target: Color) {
    return target.copy(this.uniforms.uGas.value).multiplyScalar(0.7).lerp(this.uniforms.uLight.value, 0.14).multiplyScalar(this.rise)
  }
  tick(dt: number) {
    this.uniforms.uTime.value += dt
    if (this.mixed >= 1) return
    this.mixed = Math.min(this.mixed + dt / 1.5, 1)
    this.paint()
    if (this.mixed >= 1) this.from = WORLDS[this.world]
  }
  /** Draws the part of the screen where it can be seen: left, bottom, right, top, from 0 to 1. */
  draw(gl: WebGLRenderer, camera: PerspectiveCamera, time: number, share: number, [x0, y0, x1, y1]: number[]) {
    gl.getDrawingBufferSize(this.size)
    const width = Math.max(Math.round(this.size.x * share), 4), height = Math.max(Math.round(this.size.y * share), 4)
    if (this.view.width !== width || this.view.height !== height) this.view.setSize(width, height)
    // In front of the mirror it is a window. Behind it, the flight has a way of its own.
    const eye = this.eye, free = MathUtils.smoothstep(time, 0.34, 0.54)
    eye.position.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(toWorld)
    eye.quaternion.copy(camera.quaternion).premultiply(turnToWorld)
    eye.fov = camera.fov
    if (free > 0) {
      const k = flight(time, this.key)
      this.spot.set(k[0], k[1], k[2])
      this.facing.lookAt(this.spot, this.to.set(k[3], k[4], k[5]), eye.up)
      this.turned.setFromRotationMatrix(this.facing).multiply(this.roll.set(0, 0, Math.sin(k[6] / 2), Math.cos(k[6] / 2)))
      eye.position.lerp(this.spot, free)
      eye.quaternion.slerp(this.turned, free)
      eye.fov = MathUtils.lerp(camera.fov, k[7] * (camera.aspect < 1 ? 1.2 : 1), free)
    }
    eye.aspect = camera.aspect
    eye.updateProjectionMatrix()
    eye.updateMatrixWorld()
    const u = this.uniforms
    u.uEye.value.copy(eye.position)
    u.uRay.value.multiplyMatrices(eye.matrixWorld, eye.projectionMatrixInverse)
    u.uRise.value = this.rise
    u.uOn.value = this.rise * 760 - 20
    u.uDive.value = MathUtils.smoothstep(time, 0.95, 1.14)
    u.uPixel.value = (2 * Math.tan(MathUtils.degToRad(eye.fov / 2))) / height
    const left = MathUtils.clamp(Math.floor(x0 * width), 0, width), low = MathUtils.clamp(Math.floor(y0 * height), 0, height)
    const wide = MathUtils.clamp(Math.ceil(x1 * width), 0, width) - left, tall = MathUtils.clamp(Math.ceil(y1 * height), 0, height) - low
    if (wide <= 0 || tall <= 0) return
    const before = gl.getRenderTarget()
    this.view.scissorTest = true
    this.view.scissor.set(left, low, wide, tall)
    gl.setRenderTarget(this.view)
    // The effects of the page have switched the automatic cleaning off.
    gl.clear()
    gl.render(this.scene, eye)
    gl.setRenderTarget(before)
  }
  dispose() {
    this.view.dispose()
    this.noise.dispose()
    this.scene.traverse((part) => {
      if (!(part instanceof Mesh)) return
      part.geometry.dispose()
      ;(part.material as ShaderMaterial).dispose()
    })
  }
}
