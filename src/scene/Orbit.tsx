import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, CanvasTexture, DoubleSide, Euler, Group, MathUtils, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, RingGeometry, ShaderMaterial, SphereGeometry, SRGBColorSpace, Vector3, Vector4 } from 'three'
import { HOLE, holeLift } from '../journey'
import { play } from '../sound'
import { ride } from './ride'
import { picture } from './screens'

// The interface around the black hole: Alican's real screens orbit it as sheets of
// light, inside a set of instrument rings that turn like a gyroscope.
// - The mouse is a target finder. It locks onto a screen, and a click opens its case study.
// - A click anywhere else makes all rings snap into line for a moment.
// - On scrolling, the hole pulls the screens in and stretches them into threads.

type Panel = { picture: string; project: string; name: string; size: [number, number]; angle: number; high: number; radius: number }
const PANELS: Panel[] = [
  { picture: 'spe-verify', project: 'spe', name: 'Locomotive app', size: [4.7, 2.64], angle: 0.0, high: 0.2, radius: 7.4 },
  { picture: 'pge-home-dark', project: 'pge', name: 'PGE mobile app', size: [1.55, 3.36], angle: 1.02, high: 0, radius: 7 },
  { picture: 'chat-start', project: 'chat', name: 'AI booking', size: [4.4, 2.48], angle: 2.05, high: 0.2, radius: 7.4 },
  { picture: 'apollo-guitar', project: 'apollo', name: 'Music store app', size: [1.55, 3.36], angle: 3.1, high: 0, radius: 7 },
  { picture: 'shop-main', project: 'shop-map', name: 'Live shop map', size: [4.7, 2.64], angle: 4.12, high: 0.2, radius: 7.4 },
  { picture: 'pge-outage-dark', project: 'pge', name: 'PGE outages', size: [1.55, 3.36], angle: 5.2, high: 0, radius: 7 },
]

/**
 * The pieces that rise off each screen: left, top, right and bottom in percent of the
 * picture, how high, and whether only the drawing itself rises, without its background.
 */
type Piece = [number, number, number, number, number, boolean?]
const row = (count: number, from: number, step: number, width: number, top: number, bottom: number, high: (i: number) => number): Piece[] =>
  Array.from({ length: count }, (_, i) => [from + i * step, top, Math.min(from + i * step + width, 100), bottom, high(i)])
const PIECES: Record<string, Piece[]> = {
  'chat-start': [
    [73.4, 8.7, 100, 29.2, 0.45], ...row(3, 74.3, 8.4, 8.05, 37.3, 46.4, (i) => 0.6 + i * 0.12),
    [43.9, 30, 61.8, 49.3, 0.65], [48.6, 50.9, 67.2, 59.4, 1], [43.9, 61, 61.8, 77.5, 0.65], [48.6, 79.1, 67.2, 87.5, 1],
  ],
  'shop-main': [[0, 0, 100, 14.4, 0.35], [1, 29, 99.6, 79, 0.7, true], ...row(9, 19, 8.86, 8.35, 92.2, 98.9, (i) => 0.65 + 0.35 * Math.sin(i * 1.9) ** 2)],
  'spe-verify': [
    [1.6, 18, 98.4, 26.4, 0.4], [46.4, 29.3, 96.9, 70, 0.45], [33.4, 29.3, 41.1, 33.8, 0.8], [3, 47, 44, 69, 1, true],
    [3.2, 83.4, 25.8, 88.2, 0.55], [26.9, 83.4, 49.5, 88.2, 0.65], [87.3, 92, 96.9, 96.6, 0.95],
  ],
  'apollo-guitar': [[3, 85, 98, 89.2, 0.5, true], [3, 72, 100, 79, 0.45, true], [31, 13, 70, 64, 1, true]],
  'pge-home-dark': [...row(3, 4.5, 36.4, 34, 89.5, 100, (i) => 0.4 + i * 0.12), [4.5, 78, 95.5, 86.4, 0.65], [4.5, 25.8, 95.5, 48.1, 1]],
  'pge-outage-dark': [[0, 12.5, 100, 33.6, 0.5], [4.5, 40, 95.5, 63, 1], [4.4, 79.6, 48.9, 88.1, 0.6], [51, 79.6, 95.6, 88.1, 0.8], [4.4, 89, 48.9, 97.6, 0.8], [51, 89, 95.6, 97.6, 0.6]],
}

/** How the orbit lies: across the glowing disk, not along it. */
const LEAN = new Euler(0.06, 0, 0.16)

const panelVertex = /* glsl */ `
  uniform vec4 uBox;
  uniform float uRise;
  uniform float uOpen;
  uniform float uAngle;
  uniform float uRadius;
  uniform float uHigh;
  uniform vec2 uSize;
  uniform float uFall;
  uniform float uLift;
  varying vec2 vUv;
  varying float vNear;
  varying float vPull;
  void main() {
    // One piece of the screen, or all of it.
    vec2 at = mix(uBox.xy, uBox.zw, uv);
    vUv = at;
    // Bent along the orbit. The side that leads falls first, so the sheet is drawn out into a thread.
    float side = (at.x - 0.5) * uSize.x / uRadius;
    float pull = smoothstep(0.0, 1.0, clamp(uFall * 1.9 - at.x * 0.55 - abs(at.y - 0.5) * 0.2, 0.0, 1.0));
    float r = mix(uRadius + uLift + uRise * uOpen * 0.95, 0.4, pull);
    float a = uAngle - side - pull * pull * 5.5;
    float y = (uHigh + (at.y - 0.5) * uSize.y * (1.0 + uLift * 0.12)) * pow(1.0 - pull, 1.6);
    vPull = pull;
    vec4 view = modelViewMatrix * vec4(cos(a) * r, y, sin(a) * r, 1.0);
    vNear = -view.z;
    gl_Position = projectionMatrix * view;
  }
`
const panelFragment = /* glsl */ `
  uniform vec4 uBox;
  uniform float uRise;
  uniform float uOpen;
  uniform float uCut;
  uniform sampler2D uMap;
  uniform float uReady;
  uniform float uBorn;
  uniform float uLock;
  uniform float uTime;
  uniform float uSeed;
  uniform vec2 uSize;
  varying vec2 vUv;
  varying float vNear;
  varying float vPull;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
  void main() {
    vec2 p = (vUv - 0.5) * uSize;
    float d = box(p, uSize * 0.5 - 0.06, uSize.x < 2.0 ? 0.2 : 0.08);
    float inside = 1.0 - smoothstep(-0.008, 0.008, d);
    // Built up from blocks of light when the page opens.
    vec2 cell = floor(vUv * uSize * 7.0);
    float block = smoothstep(0.0, 0.12, uBorn * 1.5 - hash(cell + uSeed) * 0.8 - vUv.y * 0.5);
    float edge = exp(-abs(d) * 34.0);
    float shine = exp(-pow((vUv.x + vUv.y * 0.35 - fract(uTime * 0.11 + uSeed * 0.37) * 2.4 + 0.5) * 5.0, 2.0));
    vec3 blue = vec3(0.22, 0.72, 1.6);
    vec3 picture = texture2D(uMap, vUv).rgb;
    vec3 real = picture;
    float ink = smoothstep(0.14, 0.34, 1.0 - min(picture.r, min(picture.g, picture.b)));
    // White screens become night versions of themselves: dark glass, with the ink as light.
    float paper = smoothstep(0.55, 0.8, dot(texture2D(uMap, vUv, 5.0).rgb, vec3(0.33)));
    float high = max(picture.r, max(picture.g, picture.b)), low = min(picture.r, min(picture.g, picture.b));
    float vivid = smoothstep(0.12, 0.4, high - low);
    vec3 night = vec3(0.012, 0.03, 0.06) + vec3(0.5, 0.95, 1.4) * pow(1.0 - dot(picture, vec3(0.3, 0.6, 0.1)), 1.2) * 1.1;
    picture = mix(picture * 0.92, mix(night, picture, vivid), paper);
    float scan = 0.93 + 0.07 * sin(vUv.y * uSize.y * 150.0);
    vec3 color = picture * scan * (0.82 + 0.35 * uLock) + blue * (0.035 + shine * 0.12);
    if (!gl_FrontFacing) {
      // From behind, only the light that comes through.
      color = blue * (0.05 + 0.35 * dot(texture2D(uMap, vUv).rgb, vec3(0.33))) * scan;
    }
    if (uRise > 0.0) {
      // A piece that has come loose: clear, bright, and with an edge that catches the light.
      vec2 half2 = (uBox.zw - uBox.xy) * uSize * 0.5;
      float rim = box((vUv - (uBox.xy + uBox.zw) * 0.5) * uSize, half2 - 0.004, min(0.075, min(half2.x, half2.y) * 0.6));
      float solid = mix(1.0 - smoothstep(-0.006, 0.006, rim), ink, uCut);
      vec3 clear = mix(real * (1.25 - 0.55 * dot(real, vec3(0.33))), picture * 1.3, uCut);
      color = gl_FrontFacing ? clear + blue * (exp(-abs(rim) * 70.0) * (1.0 - uCut) * 0.8 + shine * 0.1) : blue * 0.2;
      gl_FragColor = vec4(color, solid * smoothstep(0.02, 0.2, uOpen) * uReady * (1.0 - smoothstep(0.05, 0.4, vPull)) * smoothstep(1.4, 3.0, vNear));
      return;
    }
    // The glass they came from steps back.
    color *= 1.0 - 0.62 * uOpen;
    float front = exp(-pow((uBorn * 1.5 - hash(cell + uSeed) * 0.8 - vUv.y * 0.5 - 0.06) * 14.0, 2.0));
    color = mix(color, vec3(1.0, 2.0, 3.4), front * 0.8);
    color += blue * edge * (0.7 + 1.6 * uLock);
    // Stretched, it glows like the disk it falls into.
    color = mix(color, vec3(3.2, 1.7, 0.9) * (0.4 + dot(picture, vec3(0.6))), smoothstep(0.1, 0.8, vPull));
    float alpha = inside * (gl_FrontFacing ? 0.94 : 0.5) + edge * 0.5;
    alpha *= clamp(block, 0.0, 1.0) * uReady * smoothstep(1.4, 3.0, vNear) * (1.0 - smoothstep(0.82, 1.0, vPull));
    gl_FragColor = vec4(color, alpha);
  }
`

const ringFragment = /* glsl */ `
  uniform float uKind;
  uniform float uTime;
  uniform float uBorn;
  uniform float uFade;
  uniform float uSnap;
  varying vec2 vAt;
  varying float vNear;
  float band(float r, float at, float width) { float w = fwidth(r); return smoothstep(width + w, width, abs(r - at)); }
  void main() {
    float r = length(vAt);
    float a = atan(vAt.y, vAt.x) / 6.2831853 + 0.5;
    float w = fwidth(a) < 0.5 ? fwidth(a) : 0.001;
    float drawn = step(a, uBorn * 1.02);
    float c = 0.0;
    if (uKind < 0.5) {
      // A scale with 240 marks, every tenth one long.
      float n = a * 240.0;
      float mark = smoothstep(0.1 + w * 240.0, 0.1, abs(fract(n + 0.5) - 0.5));
      float big = step(0.95, 1.0 - min(mod(floor(n + 0.5), 10.0), 1.0));
      c += band(r, 0.985, 0.0008) * 0.8;
      c += mark * step(mix(0.968, 0.945, big), r) * step(r, 0.982) * mix(0.4, 1.0, big);
    } else if (uKind < 1.5) {
      // Three thick arcs that chase each other, and a dashed track.
      float run = fract(a * 3.0 + uTime * 0.05);
      c += band(r, 0.972, 0.008) * smoothstep(0.0, 0.5, run) * step(run, 0.62) * 0.75;
      c += band(r, 0.94, 0.0008) * step(0.5, fract(a * 180.0)) * 0.7;
      c += band(r, 0.972, 0.014) * smoothstep(0.004, 0.0, abs(run - 0.62) / 3.0) * 1.6;
    } else {
      // Readings: bars of different length that keep changing, like a sound meter bent into a circle.
      float n = a * 260.0, id = floor(n);
      float level = 0.5 + 0.5 * sin(id * 0.35 + uTime * 1.4) * sin(id * 0.11 - uTime * 0.9);
      level *= smoothstep(0.15, 0.3, a) * smoothstep(0.85, 0.7, a);
      float bar = smoothstep(0.3 + w * 260.0, 0.3, abs(fract(n) - 0.5));
      c += bar * step(0.955, r) * step(r, 0.955 + 0.006 + 0.036 * level) * (0.2 + 0.5 * level);
      c += band(r, 0.95, 0.0006) * 0.7;
    }
    vec3 color = mix(vec3(0.3, 0.85, 1.5), vec3(1.1, 1.9, 2.7), uSnap) * c * drawn * uFade * smoothstep(1.0, 5.0, vNear);
    gl_FragColor = vec4(color, 1.0);
  }
`
const ringVertex = /* glsl */ `
  varying vec2 vAt;
  varying float vNear;
  void main() {
    vAt = position.xy;
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vNear = -view.z;
    gl_Position = projectionMatrix * view;
  }
`
/** [size, kind, how it leans, turns around, speed] */
const RINGS: { size: number; kind: number; lean: Euler; axis: Vector3; speed: number }[] = [
  { size: 4.7, kind: 1, lean: new Euler(1.25, 0.2, 0), axis: new Vector3(0.3, 1, 0).normalize(), speed: 0.16 },
  { size: 5.25, kind: 0, lean: new Euler(0.35, -0.5, 0.3), axis: new Vector3(1, 0.25, 0).normalize(), speed: 0.1 },
  { size: 8.6, kind: 2, lean: new Euler(1.4, 0.16, 0), axis: new Vector3(0, 1, 0.1).normalize(), speed: 0.04 },
]

const finderFragment = /* glsl */ `
  uniform vec2 uBox;
  uniform float uLock;
  uniform float uShow;
  uniform float uTime;
  varying vec2 vAt;
  void main() {
    // Four corners. They close in on a screen, and stay loose without one.
    vec2 p = abs(vAt);
    vec2 b = uBox;
    float w = fwidth(vAt.x);
    float arm = min(min(b.x, b.y) * 0.42, 0.34);
    float line = max(smoothstep(0.013 + w, 0.013, abs(p.x - b.x)) * step(b.y - arm, p.y) * step(p.y, b.y + 0.013),
                     smoothstep(0.013 + w, 0.013, abs(p.y - b.y)) * step(b.x - arm, p.x) * step(p.x, b.x + 0.013));
    float cross = (1.0 - uLock) * max(smoothstep(0.006 + w, 0.006, p.x) * step(0.05, p.y) * step(p.y, 0.12), smoothstep(0.006 + w, 0.006, p.y) * step(0.05, p.x) * step(p.x, 0.12));
    float dotted = (1.0 - uLock) * smoothstep(0.02 + w, 0.02, length(vAt));
    vec3 color = mix(vec3(0.5, 1.2, 1.9), vec3(1.5, 2.5, 3.4), uLock) * (line + cross + dotted);
    gl_FragColor = vec4(color * uShow, 1.0);
  }
`

/** The name of the screen in the finder, as a texture. */
function nameTexture(name: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 128
  const c = canvas.getContext('2d')!
  const draw = () => {
    c.clearRect(0, 0, 1024, 128)
    c.fillStyle = '#ffffff'
    c.textBaseline = 'middle'
    c.font = "600 60px 'Hanken Grotesk Variable', sans-serif"
    c.fillText(name, 4, 64)
    const wide = c.measureText(name).width
    c.font = "400 60px 'Hanken Grotesk Variable', sans-serif"
    c.fillStyle = '#8fdcff'
    c.fillText('Open', wide + 34, 64)
  }
  draw()
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  document.fonts.load("600 60px 'Hanken Grotesk Variable'").then(() => {
    draw()
    texture.needsUpdate = true
  })
  return texture
}

const PHONE_HOLE = new Vector3(0, 4.3, -9)

export function Orbit({ still, light }: { still: boolean; light: boolean }) {
  const things = useMemo(() => {
    const time = { value: 0 }
    const born = { value: 0 }
    const root = new Group()
    root.userData.warmUp = true
    // Nothing can be seen through the hole itself.
    const shade = new Mesh(new SphereGeometry(2.5, 48, 32), new MeshBasicMaterial({ colorWrite: false }))
    shade.renderOrder = 4.5
    root.add(shade)
    const orbit = new Group()
    orbit.rotation.copy(LEAN)
    orbit.position.y = 0.95
    root.add(orbit)
    const sheet = new PlaneGeometry(1, 1, 60, 10)
    const panels = PANELS.map((panel, i) => {
      const texture = picture(panel.picture)
      const uniforms = {
        uOpen: { value: 0 }, uMap: { value: texture }, uReady: { value: 0 }, uBorn: { value: 0 }, uLock: { value: 0 }, uTime: time, uSeed: { value: i + 1 }, uSize: { value: panel.size },
            uAngle: { value: panel.angle }, uRadius: { value: panel.radius }, uHigh: { value: panel.high }, uFall: { value: 0 }, uLift: { value: 0 },
      }
      const cut = ([left, top, right, bottom, rise, bare]: Piece) => {
        const mesh = new Mesh(sheet, new ShaderMaterial({
          uniforms: { ...uniforms, uBox: { value: new Vector4(left / 100, 1 - bottom / 100, right / 100, 1 - top / 100) }, uRise: { value: rise }, uCut: { value: bare ? 1 : 0 } },
          vertexShader: panelVertex,
          fragmentShader: panelFragment,
          transparent: true,
          side: DoubleSide,
          depthWrite: false,
        }))
        mesh.frustumCulled = false
        orbit.add(mesh)
        return mesh
      }
      const mesh = cut([0, 0, 100, 100, 0])
      // The highest pieces are drawn last.
      const pieces = light ? [] : [...PIECES[panel.picture]].sort((a, b) => a[4] - b[4]).map(cut)
      return { mesh, pieces, texture, panel, at: new Vector3() }
    })
    const rings = RINGS.map((ring) => {
      const mesh = new Mesh(
        new RingGeometry(0.86, 1, 180, 1),
        new ShaderMaterial({ uniforms: { uKind: { value: ring.kind }, uTime: time, uBorn: born, uFade: { value: 1 }, uSnap: { value: 0 } }, vertexShader: ringVertex, fragmentShader: ringFragment, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending }),
      )
      mesh.scale.setScalar(ring.size)
      mesh.renderOrder = 5
      root.add(mesh)
      return mesh
    })
    const finder = new Mesh(
      new PlaneGeometry(6, 6),
      new ShaderMaterial({ uniforms: { uBox: { value: [0.3, 0.3] }, uLock: { value: 0 }, uShow: { value: 0 }, uTime: time }, vertexShader: ringVertex, fragmentShader: finderFragment, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending }),
    )
    finder.renderOrder = 20
    const label = new Mesh(new PlaneGeometry(2.4, 0.3), new MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, opacity: 0 }))
    label.renderOrder = 21
    const names = PANELS.map((panel) => nameTexture(panel.name))
    root.add(finder, label)
    return { root, orbit, panels, rings, finder, label, names, time, born }
  }, [light])

  const state = useRef({ age: 0, idle: 99, target: -1, click: -99, box: [0.3, 0.3], at: new Vector3(), turn: 0, pace: 1 })
  useEffect(() => {
    if (still) return
    const s = state.current
    const onMove = (event: PointerEvent) => {
      s.idle = event.pointerType === 'mouse' && !(event.target as Element).closest?.('a, button, dialog') ? 0 : 99
    }
    const onClick = (event: MouseEvent) => {
      if (ride.u > 0.05 || location.hash.startsWith('#work/') || (event.target as Element).closest?.('a, button, dialog')) return
      s.click = s.age
      if (s.target >= 0) location.hash = `#work/${PANELS[s.target].project}`
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('click', onClick)
    return () => {
      document.body.style.cursor = ''
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('click', onClick)
    }
  }, [still])

  const tools = useMemo(() => ({ base: new Quaternion(), spin: new Quaternion(), face: new Quaternion(), at: new Vector3(), side: new Vector3(), ray: new Vector3() }), [])
  useFrame(({ camera, pointer, size }, delta) => {
    const s = state.current
    const dt = Math.min(delta, 0.05)
    const { root, orbit, panels, rings, finder, label, names } = things
    root.visible = ride.u < 0.5
    if (!root.visible) {
      if (s.target >= 0) document.body.style.cursor = ''
      s.target = -1
      return
    }
    s.age = still ? 20 : s.age + dt
    s.idle += dt
    things.time.value = s.age
    things.born.value = still ? 1 : MathUtils.smootherstep(s.age, 1.2, 3.6)
    const fall = MathUtils.smoothstep(ride.u, 0.03, 0.3)
    const wide = size.width / size.height

    root.position.copy(ride.narrow ? PHONE_HOLE : HOLE)
    if (!ride.narrow) root.position.x *= MathUtils.clamp(wide / 1.75, 0.65, 1.12)
    if (!ride.narrow) root.position.y += holeLift(size.height)
    root.position.lerp(HOLE, MathUtils.smoothstep(ride.u, 0.02, 0.3))
    root.scale.setScalar(ride.narrow ? 0.72 : 1)

    // The orbit waits while a screen is in the finder.
    s.pace = MathUtils.damp(s.pace, s.target >= 0 ? 0 : 1, 5, dt)
    if (!still) s.turn += dt * 0.075 * s.pace
    root.updateWorldMatrix(true, false)
    orbit.updateWorldMatrix(false, false)

    const before = s.target
    let best = 1
    let target = -1
    panels.forEach(({ mesh, panel, texture, at }, i) => {
      const u = mesh.material.uniforms
      const angle = panel.angle - s.turn
      u.uAngle.value = angle
      u.uFall.value = MathUtils.clamp(fall * 1.35 - i * 0.05, 0, 1)
      if (texture.userData.ready) u.uReady.value = MathUtils.damp(u.uReady.value, 1, 4, dt)
      u.uBorn.value = still ? 1 : texture.userData.ready ? Math.min(u.uBorn.value + dt / 1.8, MathUtils.clamp((s.age - 1.6 - i * 0.22) / 1.6, 0, 1)) : 0
      const r = panel.radius + u.uLift.value
      orbit.localToWorld(at.set(Math.cos(angle) * r, panel.high, Math.sin(angle) * r))
      // Is the mouse on it? Only screens that face the visitor count.
      if (s.idle < 30 && ride.u < 0.03 && Math.sin(angle) > 0.12 && !light) {
        const depth = tools.at.copy(at).sub(camera.position).length()
        tools.at.copy(at).project(camera)
        const unit = 1 / (Math.tan(MathUtils.degToRad(22.5)) * depth)
        const x = Math.abs(tools.at.x - pointer.x) / ((panel.size[0] / 2) * Math.max(Math.abs(Math.sin(angle)), 0.35) * unit / wide)
        const y = Math.abs(tools.at.y - pointer.y) / ((panel.size[1] / 2) * unit)
        const off = Math.max(x, y) - (i === before ? 0.15 : 0)
        if (off < best) {
          best = off
          target = i
        }
      }
    })
    if (target !== before) {
      s.target = target
      document.body.style.cursor = target >= 0 ? 'pointer' : ''
      if (target >= 0) play('tick')
    }
    panels.forEach(({ mesh, pieces }, i) => {
      const u = mesh.material.uniforms
      u.uLock.value = MathUtils.damp(u.uLock.value, i === target ? 1 : 0, 9, dt)
      u.uLift.value = MathUtils.damp(u.uLift.value, i === target ? 0.7 : 0, 7, dt)
      // The interface comes off the glass when it passes the front, and further when it is pointed at.
      const front = Math.sin(PANELS[i].angle - s.turn)
      const open = i === target ? 1 : MathUtils.smoothstep(front, 0.45, 0.95) * 0.7
      u.uOpen.value = still ? open : MathUtils.damp(u.uOpen.value, open * MathUtils.smoothstep(u.uBorn.value, 0.85, 1), 3.5, dt)
      // Those at the back first.
      mesh.renderOrder = 6 + front * 0.9
      pieces.forEach((piece, k) => {
        piece.renderOrder = mesh.renderOrder + 0.002 * (k + 1)
        piece.visible = u.uOpen.value > 0.01
      })
    })

    // The rings turn by themselves. After a click they snap to face the visitor, and drift off again.
    const since = s.age - s.click
    const snap = still ? 0 : MathUtils.smootherstep(since, 0, 0.55) * (1 - MathUtils.smootherstep(since, 1.3, 3.4))
    tools.face.copy(camera.quaternion)
    rings.forEach((mesh, i) => {
      const ring = RINGS[i]
      tools.base.setFromEuler(ring.lean)
      tools.spin.setFromAxisAngle(ring.axis, s.age * ring.speed + pointer.x * 0.25 * (i % 2 ? 1 : -1) + fall * (3 + i * 2))
      mesh.quaternion.copy(tools.spin).multiply(tools.base).slerp(tools.face, snap)
      mesh.scale.setScalar(ring.size * (1 - fall * 0.75) * (1 + 0.05 * Math.sin(Math.min(since * 7, Math.PI))))
      mesh.material.uniforms.uSnap.value = snap
      mesh.material.uniforms.uFade.value = (1 - MathUtils.smoothstep(ride.u, 0.12, 0.34)) * (0.85 + snap)
    })

    // The finder follows the mouse, or holds on to its target.
    const shown = !still && !light && s.idle < 30 && ride.u < 0.05 ? 1 : 0
    const f = finder.material.uniforms
    f.uShow.value = MathUtils.damp(f.uShow.value, shown, 6, dt)
    f.uLock.value = MathUtils.damp(f.uLock.value, target >= 0 ? 1 : 0, 10, dt)
    if (target >= 0) tools.at.copy(panels[target].at)
    else {
      tools.ray.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(camera.position).normalize()
      tools.at.copy(camera.position).addScaledVector(tools.ray, 13)
    }
    root.worldToLocal(tools.at)
    s.at.lerp(tools.at, 1 - Math.exp(-14 * dt))
    const goal = target >= 0 ? [(PANELS[target].size[0] / 2) * Math.max(Math.abs(Math.sin(PANELS[target].angle - s.turn)), 0.4) + 0.2, PANELS[target].size[1] / 2 + 0.22] : [0.26, 0.26]
    s.box[0] = MathUtils.damp(s.box[0], goal[0], 12, dt)
    s.box[1] = MathUtils.damp(s.box[1], goal[1], 12, dt)
    f.uBox.value = s.box
    finder.position.copy(s.at)
    finder.quaternion.copy(camera.quaternion)
    label.quaternion.copy(camera.quaternion)
    tools.side.set(-s.box[0] + 1.2, s.box[1] + 0.24, 0).applyQuaternion(camera.quaternion)
    label.position.copy(s.at).add(tools.side)
    if (target >= 0 && label.material.map !== names[target]) {
      const first = !label.material.map
      label.material.map = names[target]
      if (first) label.material.needsUpdate = true
    }
    label.material.opacity = target >= 0 ? f.uLock.value : 0
  }, -0.4)

  return <primitive object={things.root} />
}
