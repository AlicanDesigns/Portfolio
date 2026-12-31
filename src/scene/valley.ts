import { Color, DataTexture, FloatType, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, MathUtils, Matrix4, Mesh, OrthographicCamera, type PerspectiveCamera, PlaneGeometry, RepeatWrapping, RGBAFormat, Scene, ShaderMaterial, Vector2, Vector3, type WebGLRenderer, WebGLRenderTarget } from 'three'

// The world behind the door: a valley at the first light of day. It is a real place, in the same space
// as everything else, so the view through the door shifts as it should, and the ride can fly right into it.
// Thin lines of light mark the heights, as on a map: somebody designed this place.
// Each world has its own hour of the day. A touch of the door washes in the next one.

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

const valley = /* glsl */ `
  #define LAKE -19.2
  uniform mat4 uEye;
  uniform mat4 uLens;
  uniform vec3 uFrom;
  uniform sampler2D uNoise;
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
  float middle(float z) {
    return (11.0 - z) * 0.17 + sin(z * 0.024) * 5.0;
  }
  /** How high the land is. A wide lake runs down the middle, and the mountains close in far behind. */
  float land(vec2 p, float lod) {
    float side = abs(p.x - middle(p.y)), z0 = p.y;
    float wall = smoothstep(8.0, 60.0 - z0 * 0.09, side);
    float back = smoothstep(-330.0, -520.0, p.y) * 0.55;
    float n = textureLod(uNoise, p / 230.0 + vec2(0.13, 0.41), lod).x;
    n = n * n * 1.55;
    float m = textureLod(uNoise, p.yx / 57.0 + 0.3, lod + 1.9).x;
    return LAKE - 3.2 + (wall * 0.95 + back * 0.62) * (n * 62.0 + 2.0) + wall * m * 5.5;
  }
  vec3 sky(vec3 d, float clear) {
    float y = max(d.y, 0.0);
    vec3 c = mix(horizon, high, smoothstep(0.0, 0.2, y));
    c = mix(c, zenith, smoothstep(0.12, 0.5, y));
    float near = max(dot(d, sunAt), 0.0);
    // Thin clouds, lit from below by the sun.
    vec2 w = d.xz / (y + 0.09);
    float cloud = textureLod(uNoise, w * vec2(0.05, 0.028) + vec2(uTime * 0.0011, 0.0), 0.0).y * 0.62 + textureLod(uNoise, w * vec2(0.14, 0.062) - vec2(uTime * 0.002, 0.3), 0.0).y * 0.38;
    float bank = smoothstep(0.5, 0.78, cloud) * smoothstep(0.015, 0.09, y) * smoothstep(0.62, 0.2, y);
    c = mix(c, mix(high * 0.6, horizon, 0.35) + sunny * pow(near, 14.0) * 0.8, bank * 0.75);
    c += sunny * smoothstep(0.5, 0.6, cloud) * smoothstep(0.7, 0.6, cloud) * pow(near, 22.0) * 0.55 * smoothstep(0.015, 0.09, y);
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
    // A thin ring stands around it, like a target drawn by hand.
    c += lines * smoothstep(uPixel * 1.6, 0.0, abs(r - big * 1.85)) * 0.3;
    return c;
  }
  /** More doors stand in the lake. Each one leads somewhere. */
  vec4 doors(vec3 o, vec3 d, float far) {
    vec4 c = vec4(0.0);
    for (int i = 0; i < 5; i++) {
      float k = float(i);
      float z = -104.0 - k * 41.0 - k * k * 3.0;
      float t = (z - o.z) / d.z;
      if (t < 0.0 || t > far) continue;
      vec3 p = o + d * t;
      vec2 q = vec2(p.x - middle(z) - (mod(k, 2.0) < 0.5 ? -7.5 : 6.5) * (1.0 + k * 0.12), p.y - LAKE - 4.6);
      vec2 b = abs(q) - vec2(2.1, 4.6);
      float e = max(b.x, b.y), w = uPixel * t;
      float line = smoothstep(w * 1.3 + 0.07, w * 0.4 + 0.03, abs(e));
      float inside = smoothstep(w, -w, e);
      float fade = exp(-t * 0.0045);
      c.rgb += lines * (line * 2.3 + inside * (0.12 + 0.5 * smoothstep(4.6, -4.6, q.y))) * fade + lines * exp(-max(e, 0.0) * 0.9) * 0.1 * fade;
      c.a = max(c.a, inside * 0.55 * fade);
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
    sunAt = normalize(vec3(0.185, mix(-0.12, 0.075 + big * 0.35, uRise), -1.0));

    float far = 900.0, hit = -1.0;
    float water = d.y < 0.0 ? (LAKE - o.y) / d.y : 1e5;
    // Walk along the look until it meets the land.
    float t = max(8.0, d.y < 0.0 ? 0.0 : 8.0), was = t;
    float stop = min(d.y > 0.0 ? (34.0 - o.y) / d.y : 1e5, min(water, 620.0));
    for (int i = 0; i < STEPS; i++) {
      vec3 p = o + d * t;
      float gap = p.y - land(p.xz, clamp(log2(t * uPixel * 9.0), 0.0, 6.0));
      if (gap < 0.0) { hit = t; break; }
      was = t;
      t += max(gap * 0.5, 0.1 + t * 0.0028);
      if (t > stop) break;
    }
    vec3 c;
    float dist;
    if (hit > 0.0) {
      float a = was, b = hit;
      for (int i = 0; i < 6; i++) {
        float mid = (a + b) * 0.5;
        vec3 p = o + d * mid;
        if (p.y < land(p.xz, clamp(log2(mid * uPixel * 9.0), 0.0, 6.0))) b = mid; else a = mid;
      }
      dist = b;
      vec3 p = o + d * dist;
      float e = max(dist * uPixel * 1.5, 0.25), lod = clamp(log2(dist * uPixel * 2.4), 0.0, 6.0);
      vec3 n = normalize(vec3(land(p.xz - vec2(e, 0.0), lod) - land(p.xz + vec2(e, 0.0), lod), 2.0 * e, land(p.xz - vec2(0.0, e), lod) - land(p.xz + vec2(0.0, e), lod)));
      float sun = max(dot(n, normalize(sunAt + vec3(0.0, 0.12, 0.0))), 0.0);
      float up = 0.5 + 0.5 * n.y;
      c = stone * (0.35 + 0.9 * up) + high * 0.07 * up;
      // Low light only reaches the ridges and what is turned to it.
      c += sunny * sun * (0.18 + 0.5 * smoothstep(-14.0, 16.0, p.y)) * mix(stone * 3.0, vec3(0.5), 0.35);
      c += horizon * pow(1.0 - max(dot(n, -d), 0.0), 4.0) * 0.32;
      // Height lines, as thin as the screen allows, every fifth one stronger.
      float lift = p.y - LAKE, slope = max(sqrt(1.0 - n.y * n.y), 0.12);
      float w = dist * uPixel * slope / max(abs(dot(n, d)), 0.16) * 1.25;
      float gapping = 1.7, l = abs(fract(lift / gapping + 0.5) - 0.5) * gapping, l5 = abs(fract(lift / (gapping * 5.0) + 0.5) - 0.5) * gapping * 5.0;
      float thin = smoothstep(w * 1.5, w * 0.3, l) * smoothstep(0.8, 0.25, w), thick = smoothstep(w * 2.0, w * 0.5, l5) * smoothstep(3.4, 1.1, w);
      // A pulse of light climbs up the mountains.
      float pulse = pow(0.5 + 0.5 * sin(lift * 0.24 - uTime * 0.55 + dist * 0.015), 10.0);
      c += lines * (thin * 0.75 + thick * 1.5) * (0.6 + 2.2 * pulse) * exp(-dist * 0.0034);
    } else if (water < 1e4) {
      dist = water;
      vec3 p = o + d * dist;
      // The lake: almost a mirror.
      vec2 g = (vec2(textureLod(uNoise, p.xz * vec2(0.013, 0.05) + uTime * 0.0035, 0.0).y, textureLod(uNoise, p.xz * vec2(0.017, 0.043) - uTime * 0.003 + 0.4, 0.0).y) - 0.5) * smoothstep(420.0, 30.0, dist);
      vec3 v = normalize(vec3(d.x + g.x * 0.05, -d.y + g.y * 0.07, d.z));
      v.y = abs(v.y);
      c = sky(v, 0.6);
      float tt = 3.0, dark = -1.0;
      for (int i = 0; i < STEPS / 5; i++) {
        vec3 q = p + v * tt;
        float gap = q.y - land(q.xz, 2.5);
        if (gap < 0.0) { dark = tt; break; }
        tt += max(gap * 0.7, 1.2 + tt * 0.045);
        if (tt > 480.0 || q.y > 34.0) break;
      }
      if (dark > 0.0) c = mix(stone * 0.9 + high * 0.07, mix(misty, horizon, 0.45) * 0.62, 1.0 - exp(-(dist + dark) * 0.0052));
      vec4 more = doors(p, v, dark > 0.0 ? dark : 1e4);
      c = c * (1.0 - more.a) + more.rgb;
      float fresnel = 0.16 + 0.84 * pow(1.0 - v.y, 5.0);
      c = c * fresnel + stone * 0.12;
      // The line of light goes on across the lake, all the way to the sun.
      float x = abs(p.x - middle(p.z) + sin(p.z * 0.09 + uTime * 0.25) * 0.5 + g.x * 0.9);
      float wide = max(0.09, dist * uPixel * 0.8);
      float run = 0.65 + 0.35 * sin(p.z * 0.16 + uTime * 1.6);
      c += (vec3(0.85, 0.95, 1.0) * 1.5 * exp(-x * x / (wide * wide)) + lines * (0.3 / (1.0 + x * x * 0.8) + 0.05 * exp(-x * 0.14))) * run * exp(-dist * 0.0024) * uRise;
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
    vec4 more = doors(o, d, dist);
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
  private material: ShaderMaterial
  private hour = 0
  private washing = 99
  private size = new Vector2()
  constructor(few: boolean, door: Matrix4) {
    this.view = new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false })
    this.noise = makeNoise(few ? 512 : 1024)
    const pair = (key: (typeof COLOURS)[number]) => ({ value: [new Color(HOURS[0][key]), new Color(HOURS[0][key])] })
    this.uniforms = {
      uEye: { value: new Matrix4() }, uLens: { value: new Matrix4() }, uFrom: { value: new Vector3() }, uNoise: { value: this.noise }, uTime: { value: 0 }, uRise: { value: 0 }, uPixel: { value: 0.001 },
      uZenith: pair('zenith'), uHigh: pair('high'), uHorizon: pair('horizon'), uSun: pair('sun'), uMist: pair('mist'), uLines: pair('lines'), uStone: pair('stone'),
      uSize: { value: new Vector2(HOURS[0].size, HOURS[0].size) }, uAurora: { value: new Vector2() },
      uDoor: { value: door.clone().invert() }, uWash: { value: new Vector3(0, 0, -9) },
    }
    this.material = new ShaderMaterial({
      uniforms: this.uniforms,
      defines: { STEPS: few ? 90 : 190 },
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
    this.material.dispose()
  }
}
