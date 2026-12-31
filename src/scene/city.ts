import { BackSide, BoxGeometry, BufferAttribute, CatmullRomCurve3, Color, DataTexture, Euler, FloatType, HalfFloatType, InstancedBufferAttribute, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, MathUtils, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, Quaternion, RepeatWrapping, RGBAFormat, Scene, ShaderMaterial, SphereGeometry, TubeGeometry, Vector2, Vector3, type WebGLRenderer, WebGLRenderTarget } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { HERO, smoothKeys } from '../journey'
import { tower } from './tower'

// The world in the mirror: the city that the line of light powers. Its towers are the ones of the first
// project. Seen from the hero it is a window. The ride goes through it, along the wire, and up, until the
// city lies below as flat as a map. That map is the picture on a phone, and there the first project begins.
//
// It has its own space: the towers stand at x = 0, in a row away from the visitor (z gets smaller), on a ground at y = 0.

type Hour = { zenith: string; high: string; horizon: string; sun: string; mist: string; size: number; aurora: number }
const HOURS: Hour[] = [
  // First light: ice blue, with a white sun.
  { zenith: '#01020b', high: '#0c1a55', horizon: '#4d86f5', sun: '#fff0e2', mist: '#1c4fb4', size: 0.05, aurora: 0 },
  // Dusk: a large scarlet sun.
  { zenith: '#06010c', high: '#3c0a2a', horizon: '#e2482a', sun: '#ff3a1c', mist: '#6d0f24', size: 0.098, aurora: 0 },
  // Deep night: a small moon, and the northern lights.
  { zenith: '#010409', high: '#04283a', horizon: '#1d8088', sun: '#dffcf4', mist: '#07404a', size: 0.04, aurora: 1 },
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

const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647

const GAP = 14.3
const TOP = 15.3
const TOWERS = Array.from({ length: 13 }, (_, i) => -i * GAP)
/** The arms of a tower, seen from the front: how high, and how far out the wire hangs. */
const WIRES: [number, number][] = [[10.25, 3.08], [12.05, 3.88], [13.85, 2.68]]

const air = /* glsl */ `
  uniform sampler2D uNoise;
  uniform vec3 uZenith;
  uniform vec3 uHigh;
  uniform vec3 uHorizon;
  uniform vec3 uSun;
  uniform vec3 uMist;
  uniform float uSize;
  uniform float uAurora;
  uniform float uRise;
  uniform float uOn;
  uniform float uTime;
  varying vec3 vWorld;
  vec3 toSun() { return normalize(vec3(-0.012, mix(-0.06, 0.082, uRise), -1.0)); }
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  /** The sky without its clouds, sun and stars. */
  vec3 haze(vec3 d) {
    float up = max(d.y, 0.0), near = max(dot(d, toSun()), 0.0);
    vec3 c = mix(uHorizon * 0.4, uHigh * 0.8, smoothstep(0.0, 0.24, up));
    c = mix(c, uZenith, smoothstep(0.1, 0.52, up));
    c *= mix(0.3, 1.0, pow(near, 3.0));
    c += uHorizon * pow(near, 34.0) * 0.36 + uSun * (pow(near, 220.0) * 0.3 + pow(near, 1500.0) * 0.4);
    return c * mix(0.12, 1.0, uRise);
  }
  vec3 sky(vec3 d) {
    vec3 c = haze(d), s = toSun();
    // Long thin clouds, lit from below.
    vec2 w = d.xz / (max(d.y, 0.0) + 0.09);
    float cloud = textureLod(uNoise, w * vec2(0.035, 0.012) + vec2(uTime * 0.0009, 0.3), 0.0).y * 0.6 + textureLod(uNoise, w * vec2(0.11, 0.032) + vec2(uTime * 0.0016, 0.0), 0.0).y * 0.4;
    float veil = smoothstep(0.5, 0.72, cloud) * smoothstep(0.01, 0.1, d.y) * smoothstep(0.75, 0.2, d.y);
    c = mix(c, uHorizon * 0.5 + uSun * 0.28 * pow(max(dot(d, s), 0.0), 9.0), veil * 0.5 * uRise);
    // The sun: a clean disc.
    float off = acos(clamp(dot(d, s), -1.0, 1.0));
    float disc = smoothstep(uSize, uSize - 0.0016, off);
    c = mix(c, uSun * mix(1.7, 2.7, smoothstep(-uSize, uSize, d.y - s.y)), disc * smoothstep(0.0, 0.25, uRise) * (1.0 - veil * 0.45));
    // Stars, high up.
    vec2 g = vec2(atan(d.x, -d.z), d.y) * 130.0;
    float star = hash(floor(g));
    c += vec3(0.75, 0.86, 1.0) * step(0.982, star) * smoothstep(0.16, 0.0, length(fract(g) - 0.5)) * smoothstep(0.16, 0.45, d.y) * (0.4 + 1.4 * fract(star * 91.0));
    if (uAurora > 0.0) {
      float a = atan(d.x, -d.z), wave = textureLod(uNoise, vec2(a * 0.16 + uTime * 0.004, 0.2 + uTime * 0.002), 1.0).y - 0.5;
      float rays = 0.45 + 0.55 * textureLod(uNoise, vec2(a * 1.7, uTime * 0.006), 0.0).y;
      float h = d.y - 0.2 - wave * 0.3;
      c += mix(vec3(0.05, 0.9, 0.5), vec3(0.25, 0.2, 0.9), smoothstep(0.0, 0.32, h)) * smoothstep(-0.02, 0.02, h) * exp(-max(h, 0.0) * 7.0) * rays * 0.75 * uAurora;
    }
    return c;
  }
  /** Distance turns everything into the colour of the sky behind it. */
  vec3 inAir(vec3 c, float thick) {
    vec3 v = vWorld - cameraPosition;
    float far = length(v);
    vec3 d = v / far;
    float low = exp(-max(vWorld.y, 0.0) * 0.03);
    return mix(c, haze(normalize(vec3(d.x, max(d.y, 0.012), d.z))) * 0.86 + uMist * 0.03, 1.0 - exp(-pow(far / thick, 1.5) * (0.35 + 0.65 * low)));
  }
  /** The power comes on from here to there. */
  float lit(float z, float luck) { return smoothstep(0.0, 6.0, uOn + z - luck * 9.0); }
`
const plain = 'varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }'
const skyDome = `${air} void main() { gl_FragColor = vec4(clamp(sky(normalize(vWorld - cameraPosition)), 0.0, 40.0), 1.0); }`

const land = /* glsl */ `
  ${air}
  varying vec3 vN;
  void main() {
    vec3 n = normalize(vN), s = toSun();
    float grit = textureLod(uNoise, vWorld.xz * 0.021, 0.0).x;
    vec3 c = mix(vec3(0.004, 0.008, 0.02), uHigh * 0.1, 0.35 + 0.3 * n.y);
    // Snow where it is high and not too steep, lit by the sky.
    float snow = smoothstep(16.0, 34.0, vWorld.y + grit * 16.0) * smoothstep(0.45, 0.75, n.y);
    c = mix(c, uHorizon * 0.16 + uMist * 0.08 + vec3(0.02), snow * 0.8);
    c += uSun * pow(max(dot(n, normalize(vec3(s.x - sign(vWorld.x) * 0.5, 0.35, s.z))), 0.0), 3.0) * (0.05 + snow * 0.22) * uRise;
    gl_FragColor = vec4(clamp(inAir(c, 175.0), 0.0, 40.0), 1.0);
  }
`
/** Streets every so far, and one broad avenue below the wires. */
const [BLOCK_X, BLOCK_Z] = [9.5, GAP]
const ground = /* glsl */ `
  ${air}
  float road(float x, float half1) { float w = fwidth(x) * 0.8; return smoothstep(half1 + w, half1 - w, abs(x)) * min(half1 / max(w, half1 * 0.5), 1.0); }
  void main() {
    vec3 v = normalize(cameraPosition - vWorld);
    float far = length(cameraPosition - vWorld);
    vec2 p = vWorld.xz;
    float edge = smoothstep(52.0, 40.0, abs(p.x)) * smoothstep(26.0, 18.0, p.y) * smoothstep(-188.0, -160.0, p.y);
    vec2 cell = vec2((fract(p.x / ${BLOCK_X.toFixed(1)} + 0.5) - 0.5) * ${BLOCK_X.toFixed(1)}, (fract(p.y / ${BLOCK_Z.toFixed(1)}) - 0.5) * ${BLOCK_Z.toFixed(1)});
    float on = lit(p.y, 0.2);
    vec3 c = vec3(0.003, 0.006, 0.015) + uHigh * 0.02;
    // Wet ground: it carries the light of the sky.
    vec2 g = vec2(textureLod(uNoise, p * 0.11, 1.0).y, textureLod(uNoise, p * 0.13 + 0.4, 1.0).y) - 0.5;
    vec3 r = reflect(-v, normalize(vec3(g.x * 0.07, 1.0, g.y * 0.1)));
    r.y = abs(r.y);
    float fresnel = 0.025 + 0.6 * pow(1.0 - max(v.y, 0.0), 5.0);
    c += haze(r) * fresnel * (0.5 + 0.25 * textureLod(uNoise, p * vec2(0.05, 0.02), 0.0).y);
    // Streets, seen as thin lines of warm light.
    float street = max(road(cell.x, 0.16), road(cell.y, 0.16));
    c += vec3(1.0, 0.52, 0.2) * street * edge * on * 0.62;
    c += vec3(1.0, 0.5, 0.2) * (exp(-abs(cell.x) * 1.7) + exp(-abs(cell.y) * 1.7)) * edge * on * 0.05;
    // Cars: small lights on their way.
    float lane = floor(p.x / ${BLOCK_X.toFixed(1)} + 0.5), way = mod(lane, 2.0) * 2.0 - 1.0;
    float at = fract(p.y * 0.055 + way * uTime * 0.05 + hash(vec2(lane, 3.0)));
    c += (way > 0.0 ? vec3(2.2, 0.25, 0.12) : vec3(2.0, 1.8, 1.4)) * exp(-pow((at - 0.5) / 0.012, 2.0)) * road(cell.x - way * 0.25, 0.09) * edge * on * step(0.5, abs(lane));
    // The avenue takes its light from the wire above it.
    c += vec3(0.12, 0.5, 1.5) * (exp(-abs(p.x) * 0.9) * 0.26 + road(p.x, 0.12) * 0.9) * smoothstep(-2.0, 1.0, -p.y + 8.0) * on * smoothstep(-190.0, -120.0, p.y);
    gl_FragColor = vec4(clamp(inAir(c, 150.0), 0.0, 40.0), 1.0);
  }
`
const blockVertex = /* glsl */ `
  attribute vec4 aHouse;
  varying vec3 vWorld;
  varying vec3 vFace;
  varying vec3 vIn;
  varying vec4 vHouse;
  void main() {
    vHouse = aHouse;
    vFace = normal;
    vIn = (position + vec3(0.0, 0.5, 0.0)) * aHouse.xyz;
    vec4 w = instanceMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`
const block = /* glsl */ `
  ${air}
  varying vec3 vFace;
  varying vec3 vIn;
  varying vec4 vHouse;
  void main() {
    vec3 v = normalize(cameraPosition - vWorld);
    float roof = step(0.5, vFace.y);
    vec3 c = mix(vec3(0.006, 0.01, 0.022), uHigh * 0.09, 0.25 + 0.35 * roof) + haze(vec3(0.0, 0.33, -0.944)) * 0.05 * roof;
    vec2 side = abs(vFace.x) > 0.5 ? vec2(vIn.z, vHouse.z) : vec2(vIn.x, vHouse.x);
    // Rim of light along the edges that see the sun.
    vec2 near = vec2(side.y * 0.5 - abs(side.x), vHouse.y - vIn.y);
    c += (uHorizon * 0.25 + uSun * 0.12) * uRise * (1.0 - roof) * exp(-near.y * 26.0) * 0.8 * clamp(1.4 - fwidth(near.y) * 9.0, 0.0, 1.0);
    if (roof < 0.5) {
      float many = max(floor(side.y / 0.25), 1.0), floors = max(floor(vHouse.y / 0.33), 1.0);
      vec2 q = vec2((side.x / side.y + 0.5) * many, vIn.y / vHouse.y * floors), f = abs(fract(q) - 0.5), w = fwidth(q);
      float pane = smoothstep(0.27 + w.x, 0.27 - w.x, f.x) * smoothstep(0.3 + w.y, 0.3 - w.y, f.y);
      float luck = hash(floor(q) + vHouse.w * 71.0 + vFace.xz * 13.0);
      float on = step(luck, 0.44) * lit(vWorld.z, fract(luck * 17.0));
      vec3 light = mix(vec3(1.9, 0.98, 0.36), vec3(1.25, 1.35, 1.6), step(0.37, luck)) * pane * on * (0.3 + 1.3 * fract(luck * 53.0));
      // Too small to see one by one: then they are one soft light.
      c += mix(light, vec3(0.045, 0.024, 0.016) * lit(vWorld.z, 0.5), clamp(max(w.x, w.y) * 1.25 - 0.45, 0.0, 1.0));
      c += vec3(0.9, 0.45, 0.16) * exp(-vIn.y * 2.2) * 0.12 * lit(vWorld.z, 0.3);
    } else {
      float e = min(vHouse.x * 0.5 - abs(vIn.x), vHouse.z * 0.5 - abs(vIn.z)), w = fwidth(e);
      c += vec3(0.1, 0.3, 0.75) * smoothstep(0.07 + w, 0.07, e) * 0.35;
    }
    gl_FragColor = vec4(clamp(inAir(c, 150.0), 0.0, 40.0), 1.0);
  }
`
const steelVertex = /* glsl */ `
  attribute float aUp;
  varying vec3 vWorld;
  varying vec3 vN;
  varying float vUp;
  void main() {
    vUp = aUp;
    vN = mat3(instanceMatrix) * normal;
    vec4 w = instanceMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`
const steel = /* glsl */ `
  ${air}
  varying vec3 vN;
  varying float vUp;
  void main() {
    vec3 n = normalize(vN), v = normalize(cameraPosition - vWorld), s = toSun();
    vec3 c = vec3(0.012, 0.018, 0.034) + uHigh * 0.1 * (0.5 + 0.5 * n.y);
    // Light from behind runs along the edges of the steel.
    c += (uSun * 0.5 + uHorizon * 0.5) * pow(1.0 - max(dot(n, v), 0.0), 3.0) * uRise * 0.55;
    // The current at the top shines down on it.
    float on = lit(vWorld.z, 0.0);
    c += vec3(0.16, 0.56, 1.6) * on * (pow(vUp, 5.0) * 0.6 + pow(vUp, 1.6) * 0.09) * (0.6 + 0.4 * n.y);
    gl_FragColor = vec4(clamp(inAir(c, 170.0), 0.0, 40.0), 1.0);
  }
`
/** A wire never gets thinner than a pixel, so it doesn't break into dots. */
const wireVertex = /* glsl */ `
  attribute vec2 aWay;
  uniform float uPixel;
  uniform float uThick;
  varying vec3 vWorld;
  varying float vAlong;
  varying float vThin;
  void main() {
    vAlong = aWay.x;
    vec4 w = vec4(position, 1.0);
    float pixel = uPixel * distance(cameraPosition, position), thick = max(uThick, pixel * 0.7);
    vThin = uThick / thick;
    w.xyz += normal * thick;
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`
const wire = /* glsl */ `
  ${air}
  uniform float uCurrent;
  varying float vAlong;
  varying float vThin;
  void main() {
    vec3 c = (uSun * 0.35 + uHorizon * 0.4) * uRise * 0.4 + vec3(0.02, 0.03, 0.05);
    if (uCurrent > 0.5) {
      float on = smoothstep(0.0, 2.0, uOn - vAlong + 14.0);
      float pulse = pow(0.5 + 0.5 * sin(vAlong * 0.22 - uTime * 2.4), 30.0);
      c = (vec3(0.5, 1.25, 2.7) + vec3(3.0, 3.6, 4.4) * pulse + vec3(1.1)) * on;
      gl_FragColor = vec4(c, on * mix(0.5, 1.0, vThin));
      return;
    }
    gl_FragColor = vec4(inAir(c, 170.0), clamp(vThin * 1.4, 0.0, 1.0) * 0.85);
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

const COLOURS = ['zenith', 'high', 'horizon', 'sun', 'mist'] as const

/** From the hero to the city: where a place beside the mirror would be on the other side of it. */
const SCALE = 1.6
const GATE = new Vector3(4.6, 0, 15)
const toCity = (() => {
  const [x, y, z] = HERO.at
  const floor = y - HERO.door[1] / 2
  return new Matrix4().makeTranslation(GATE.x, GATE.y, GATE.z).multiply(new Matrix4().makeRotationY(0.16)).multiply(new Matrix4().makeScale(SCALE, SCALE, SCALE)).multiply(new Matrix4().makeTranslation(-x, -floor, -z))
})()
const turnToCity = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.16)

// The flight on the other side: along the wire, up, and over, until the city lies below like a map.
// [time, x, height, z, turn, pitch, roll, field of view]
const flight = smoothKeys([
  [0.3, 4.4, 6.6, 21, 0, 0.05, 0, 52],
  [0.52, 5.4, 8.2, 7, 0.05, 0.1, -0.06, 74],
  [0.7, 5.6, 11.6, -13, 0.12, 0.03, -0.2, 88],
  [0.88, 4.4, 20, -36, 0.08, -0.16, 0.24, 84],
  [1.04, -1.4, 38, -60, -0.03, -0.72, 0.12, 66],
  [1.18, 0, 72, -76, 0, -1.4, 0, 44],
  [1.3, 0, 90, -82, 0, -1.5708, 0, 32],
  [2.1, 0, 78, -86, 0, -1.5708, 0, 30],
])

export class City {
  /** The view of it, as the visitor sees it: the same spot on screen is the same spot here. */
  readonly view: WebGLRenderTarget
  readonly noise: DataTexture
  /** 0 to 1: the sun comes up, and the power comes on. */
  rise = 0
  readonly uniforms
  private scene = new Scene()
  private eye = new PerspectiveCamera(45, 1, 0.2, 900)
  private dome: Mesh
  private hour = 0
  private from: Hour = HOURS[0]
  private mixed = 1
  private size = new Vector2()
  private key: number[] = []
  private spot = new Vector3()
  private turned = new Quaternion()
  private euler = new Euler(0, 0, 0, 'YXZ')
  constructor(few: boolean) {
    this.view = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: few ? 2 : 4 })
    this.noise = makeNoise(few ? 256 : 512)
    const first = HOURS[0]
    const u = (this.uniforms = {
      uNoise: { value: this.noise }, uZenith: { value: new Color(first.zenith) }, uHigh: { value: new Color(first.high) }, uHorizon: { value: new Color(first.horizon) }, uSun: { value: new Color(first.sun) }, uMist: { value: new Color(first.mist) },
      uSize: { value: first.size }, uAurora: { value: first.aurora }, uRise: { value: 0 }, uOn: { value: 0 }, uTime: { value: 0 }, uPixel: { value: 0.001 },
    })
    const own = (vertexShader: string, fragmentShader: string, more = {}) => new ShaderMaterial({ uniforms: u, vertexShader, fragmentShader, ...more })
    const add = (mesh: Mesh, order = 0) => {
      mesh.renderOrder = order
      mesh.frustumCulled = false
      this.scene.add(mesh)
      return mesh
    }
    this.dome = add(new Mesh(new SphereGeometry(700, 48, 32), own(plain, skyDome, { side: BackSide, depthWrite: false })), -1)

    // Mountains on both sides, with a gap at the end where the sun comes up.
    const land1 = new PlaneGeometry(620, 560, few ? 130 : 260, few ? 110 : 220).rotateX(-Math.PI / 2).translate(0, 0, -230)
    const place = land1.attributes.position
    const pixels = this.noise.image.data as Float32Array, side = this.noise.image.width
    const look = (x: number, y: number) => {
      const fx = (((x % 1) + 1) % 1) * side, fy = (((y % 1) + 1) % 1) * side
      const [x0, y0] = [Math.floor(fx), Math.floor(fy)]
      const at = (i: number, j: number) => pixels[(((y0 + j) % side) * side + ((x0 + i) % side)) * 4]
      return MathUtils.lerp(MathUtils.lerp(at(0, 0), at(1, 0), fx - x0), MathUtils.lerp(at(0, 1), at(1, 1), fx - x0), fy - y0)
    }
    for (let i = 0; i < place.count; i++) {
      const x = place.getX(i), z = place.getZ(i)
      const away = Math.abs(x) - Math.max(z + 170, 0) * 0.02
      const open = MathUtils.smoothstep(away, z < -190 ? 22 : 54, z < -190 ? 210 : 165)
      place.setY(i, -0.6 + open * (look(x / 330 + 0.21, z / 330 + 0.6) ** 1.5 * 150 + look(x / 90, z / 90) * 14 - 8))
    }
    land1.computeVertexNormals()
    add(new Mesh(land1, own('varying vec3 vWorld; varying vec3 vN; void main() { vWorld = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }', land)))
    add(new Mesh(new PlaneGeometry(150, 270).rotateX(-Math.PI / 2).translate(0, 0, -95), own(plain, ground)))

    // The city: blocks between the streets, higher in the middle.
    const next = random(77)
    const houses: { at: Vector3; size: Vector3; luck: number }[] = []
    for (let i = -4; i < 5; i++)
      for (let j = -1; j < 12; j++) {
        const [cx, cz] = [i * BLOCK_X - BLOCK_X / 2 + BLOCK_X / 2, -j * BLOCK_Z]
        // The streets run between the blocks, the towers stand in the avenue.
        for (let a = 0; a < 2; a++)
          for (let b = 0; b < 3; b++) {
            if (next() < 0.13) continue
            const x = cx + (a ? 1 : -1) * 2.35 + BLOCK_X / 2, z = cz - BLOCK_Z / 2 + (b - 1) * 4.1 + BLOCK_Z / 2
            const middle = Math.exp(-(((x + 0) / 22) ** 2) - ((z + 84) / 42) ** 2)
            if (Math.abs(x) < 2.2 || z > 11.5) continue
            const h = 0.8 + next() * 1.6 + middle * next() ** 1.5 * 12 + (j >= 0 && next() < 0.12 ? next() * 3.5 : 0)
            houses.push({ at: new Vector3(x + (next() - 0.5) * 0.7, 0, z + (next() - 0.5) * 0.7), size: new Vector3(1.7 + next() * 1.9, h, 1.7 + next() * 1.7), luck: next() })
          }
      }
    const cube = new BoxGeometry(1, 1, 1)
    cube.setAttribute('aHouse', new InstancedBufferAttribute(Float32Array.from(houses.flatMap((h) => [h.size.x, h.size.y, h.size.z, h.luck])), 4))
    const blocks = new InstancedMesh(cube, own(blockVertex, block), houses.length)
    const m = new Matrix4(), straight = new Quaternion()
    houses.forEach((h, i) => blocks.setMatrixAt(i, m.compose(h.at.setY(h.size.y / 2), straight, h.size)))
    add(blocks)

    const masts = new InstancedMesh(tower(), own(steelVertex, steel), TOWERS.length)
    straight.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2)
    TOWERS.forEach((z, i) => masts.setMatrixAt(i, m.compose(new Vector3(0, 0, z), straight, new Vector3(1, 1, 1))))
    add(masts)

    // Six wires, and the one that carries the light. It begins at the mirror, where the line touches the glass.
    const hang = (x: number, y: number, from: number, to: number, sag: number) => [0, 0.25, 0.5, 0.75].map((k) => new Vector3(x, y - sag * 4 * k * (1 - k), MathUtils.lerp(from, to, k)))
    const curves = WIRES.flatMap(([y, x]) => [-x, x].map((side1) => new CatmullRomCurve3([...TOWERS.slice(0, -1).flatMap((z, i) => hang(side1, y, z, TOWERS[i + 1], 0.9)), new Vector3(side1, y, TOWERS.at(-1))])))
    const thin = own(wireVertex, wire, { transparent: true, depthWrite: false })
    thin.uniforms = { ...u, uThick: { value: 0.022 }, uCurrent: { value: 0 } }
    add(new Mesh(tubes(curves, 420), thin), 1)
    const start = new Vector3(...HERO.core).applyMatrix4(toCity)
    const bright = new CatmullRomCurve3([start, start.clone().lerp(new Vector3(0, TOP, 0), 0.35).setY(MathUtils.lerp(start.y, TOP, 0.2)), start.clone().lerp(new Vector3(0, TOP, 0), 0.72).setY(MathUtils.lerp(start.y, TOP, 0.62)), ...TOWERS.slice(0, -1).flatMap((z, i) => hang(0, TOP, z, TOWERS[i + 1], 0.7)), new Vector3(0, TOP, TOWERS.at(-1))])
    const live = own(wireVertex, wire, { transparent: true, depthWrite: false })
    live.uniforms = { ...u, uThick: { value: 0.045 }, uCurrent: { value: 1 } }
    add(new Mesh(tubes([bright], 700), live), 2)
  }
  /** The next hour of the day. */
  turn() {
    this.from = this.mixed >= 1 ? HOURS[this.hour] : this.from
    this.hour = (this.hour + 1) % HOURS.length
    this.mixed = 0
  }
  reset() {
    this.hour = 0
    this.mixed = 1
    this.paint()
  }
  private paint() {
    const u = this.uniforms, to = HOURS[this.hour], k = MathUtils.smootherstep(this.mixed, 0, 1)
    const other = new Color()
    for (const key of COLOURS) {
      const uniform = { zenith: u.uZenith, high: u.uHigh, horizon: u.uHorizon, sun: u.uSun, mist: u.uMist }[key]
      uniform.value.set(this.from[key]).lerp(other.set(to[key]), k)
    }
    u.uSize.value = MathUtils.lerp(this.from.size, to.size, k)
    u.uAurora.value = MathUtils.lerp(this.from.aurora, to.aurora, k)
  }
  /** The colour of the light that falls out of the mirror. */
  shine(target: Color) {
    return target.copy(this.uniforms.uHorizon.value).multiplyScalar(0.55).lerp(this.uniforms.uSun.value, 0.12).multiplyScalar(this.rise)
  }
  tick(dt: number) {
    this.uniforms.uTime.value += dt
    if (this.mixed >= 1) return
    this.mixed = Math.min(this.mixed + dt / 1.5, 1)
    this.paint()
    if (this.mixed >= 1) this.from = HOURS[this.hour]
  }
  /** Draws the part of the screen where it can be seen: left, bottom, right, top, from 0 to 1. */
  draw(gl: WebGLRenderer, camera: PerspectiveCamera, time: number, share: number, [x0, y0, x1, y1]: number[]) {
    gl.getDrawingBufferSize(this.size)
    const width = Math.max(Math.round(this.size.x * share), 4), height = Math.max(Math.round(this.size.y * share), 4)
    if (this.view.width !== width || this.view.height !== height) this.view.setSize(width, height)
    // In front of the mirror it is a window. Behind it, the flight has a way of its own.
    const eye = this.eye, free = MathUtils.smoothstep(time, 0.34, 0.54)
    eye.position.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(toCity)
    eye.quaternion.copy(camera.quaternion).premultiply(turnToCity)
    eye.fov = camera.fov
    if (free > 0) {
      const k = flight(time, this.key)
      eye.position.lerp(this.spot.set(k[0], k[1], k[2]), free)
      eye.quaternion.slerp(this.turned.setFromEuler(this.euler.set(k[4], k[3], k[5])), free)
      eye.fov = MathUtils.lerp(camera.fov, k[6] * (camera.aspect < 1 ? 1.25 : 1), free)
    }
    eye.aspect = camera.aspect
    eye.updateProjectionMatrix()
    eye.updateMatrixWorld()
    this.dome.position.copy(eye.position)
    const u = this.uniforms
    u.uRise.value = this.rise
    u.uOn.value = this.rise * 215 - 20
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
      if (part.geometry !== tower()) part.geometry.dispose()
      ;(part.material as ShaderMaterial).dispose()
    })
  }
}
