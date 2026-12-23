import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { AdditiveBlending, AlwaysDepth, BufferAttribute, BufferGeometry, DynamicDrawUsage, Euler, MathUtils, Matrix4, Mesh, Quaternion, ShaderMaterial, Vector2, Vector3 } from 'three'
import { play } from '../sound'
import { ride } from './ride'
import type { Triple } from './screens'

// The hero: one single line of light. Left alone it is a tangle, like the needs a
// project starts with. Where the visitor moves, the same line untangles into
// drawings of interfaces. A click brings all of it together, and so does scrolling:
// then its three phones fly on to become the first project (see Blueprint).

/** The middle of the tangle. */
const CENTER = new Vector3(3.1, 0.7, 0)
const PHONE_CENTER = new Vector3(0.62, 3.2, 0)
const PHONE_SCALE = 0.49
const LOAD_SECONDS = 2.2
const STEP = 0.045

/** Where the drawing is in the world. It shrinks until it fits beside the text, or above it on upright screens. */
const layout = { place: CENTER.clone(), scale: 1 }
function arrange(width: number, height: number) {
  const narrow = width < height
  // Half the width that is visible at this depth.
  const half = (4.556 * width) / height
  layout.place.copy(narrow ? PHONE_CENTER : CENTER)
  if (!narrow) layout.place.x = MathUtils.clamp(half * 0.36, 1.6, CENTER.x)
  layout.scale = narrow ? PHONE_SCALE : MathUtils.clamp((half - 0.5 - layout.place.x) / 5.5, 0.45, 1)
}
/** From the drawing's own space to the world. */
export const heroPlace = (p: Vector3) => p.sub(CENTER).multiplyScalar(layout.scale).add(layout.place)
export const heroScale = () => layout.scale

/** The three phones, shared with Blueprint: scale 1 is the finished size, 3.5 by 7.35. */
export const HERO_PHONES: { at: Triple; turn: Triple; scale: number }[] = [
  { at: [0.75, 1.5, 0.3], turn: [0.05, 0.42, 0.06], scale: 0.4 },
  { at: [3.9, -1.55, 1.5], turn: [-0.08, -0.12, -0.05], scale: 0.4 },
  { at: [6.55, 0.35, -0.3], turn: [0.04, -0.46, -0.08], scale: 0.42 },
]

// --- The drawing: everything in one stroke -------------------------------

type Flat = [number, number]
type Sample = { p: Vector3; link: number; phone: number; thing: number }

function drawInterfaces() {
  const samples: Sample[] = []
  let place = new Matrix4()
  let phone = 0
  let thing = -1
  const to = (x: number, y: number) => new Vector3(x, y, 0).applyMatrix4(place)
  const run = (from: Vector3, end: Vector3, link: number, step: number) => {
    const n = Math.max(1, Math.ceil(from.distanceTo(end) / step))
    for (let i = 1; i <= n; i++) samples.push({ p: from.clone().lerp(end, i / n), link, phone, thing })
  }
  /** Draws through these points. The way there from the last shape is a link, which fades out. */
  const stroke = (list: Flat[]) => {
    const world = list.map(([x, y]) => to(x, y))
    const last = samples[samples.length - 1]
    if (last) {
      // The same spot again, so the fading starts exactly where the stroke ends.
      samples.push({ p: last.p.clone(), link: 1, phone, thing })
      run(last.p, world[0], 1, 0.16)
    }
    samples.push({ p: world[0], link: 1, phone, thing }, { p: world[0].clone(), link: 0, phone, thing })
    for (let i = 1; i < world.length; i++) run(world[i - 1], world[i], 0, STEP)
  }
  const arc = (x: number, y: number, r: number, from: number, end: number, n = 10): Flat[] =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = MathUtils.lerp(from, end, i / n)
      return [x + Math.cos(a) * r, y + Math.sin(a) * r]
    })
  const { PI } = Math
  /** A rounded box by its middle. */
  const box = (x: number, y: number, w: number, h: number, r: number) => {
    const a = w / 2 - r
    const b = h / 2 - r
    const n = r > 0.15 ? 10 : 5
    const path = [...arc(x + a, y + b, r, PI / 2, 0, n), ...arc(x + a, y - b, r, 0, -PI / 2, n), ...arc(x - a, y - b, r, -PI / 2, -PI, n), ...arc(x - a, y + b, r, -PI, -PI * 1.5, n)]
    stroke([...path, path[0]])
  }
  const circle = (x: number, y: number, r: number) => stroke(arc(x, y, r, 0, PI * 2, 26))
  const bar = (x: number, y: number, w: number) => stroke([[x, y], [x + w, y]])
  const picture = (x: number, y: number, w: number, h: number) => {
    box(x, y, w, h, 0.06)
    stroke([[x - w / 2, y + h / 2], [x + w / 2, y - h / 2]])
    stroke([[x + w / 2, y + h / 2], [x - w / 2, y - h / 2]])
  }
  /** Starts the next thing on the canvas. Each comes together as a whole. */
  const on = (at: Triple, turn: Triple, scale = 1) => {
    thing++
    place = new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(scale, scale, scale))
  }

  // A user flow, top left.
  on([-3.1, 2.75, -1.2], [0.05, 0.35, 0.03])
  box(-1.5, 0.35, 0.95, 0.6, 0.08)
  stroke([[-1.02, 0.35], [-0.45, 0.35]])
  stroke([[-0.57, 0.43], [-0.45, 0.35], [-0.57, 0.27]])
  stroke([[0.05, 0.85], [0.55, 0.35], [0.05, -0.15], [-0.45, 0.35], [0.05, 0.85]])
  stroke([[0.55, 0.35], [1.1, 0.35], [1.1, 0.75], [1.55, 0.75]])
  box(2.03, 0.75, 0.95, 0.55, 0.08)
  stroke([[0.05, -0.15], [0.05, -0.62], [1.55, -0.62]])
  box(2.03, -0.62, 0.95, 0.55, 0.27)

  // A first phone.
  const drawPhone = (index: number) => {
    const { at, turn, scale } = HERO_PHONES[index]
    // Same drawing as the glass wireframe that takes over from it.
    on(at, turn, scale * 2.3)
    phone = 1
    const w = 3.5 / 2.3
    const h = 7.35 / 2.3
    const m = 0.2
    box(0, 0, w, h, 0.12)
    const ph = h * 0.46
    picture(0, h / 2 - m - ph / 2, w - m * 2, ph)
    const top = h / 2 - m - ph - 0.2
    bar(-w / 2 + m, top - 0.03, (w - m * 2) * 0.62)
    bar(-w / 2 + m, top - 0.19, (w - m * 2) * 0.88)
    bar(-w / 2 + m, top - 0.29, (w - m * 2) * 0.7)
    box(0, -h / 2 + m + 0.13, w - m * 2, 0.26, 0.13)
    phone = 0
  }
  drawPhone(0)

  // A web page behind the phones.
  on([3.75, 1.85, -1.6], [0.02, -0.06, 0.02])
  box(0, 0, 4.7, 3.1, 0.12)
  stroke([[-2.35, 1.2], [2.35, 1.2]])
  for (const x of [-2.12, -1.94, -1.76]) circle(x, 1.37, 0.05)
  box(0.2, 1.37, 2.4, 0.17, 0.085)
  bar(-2, 0.75, 1.7)
  bar(-2, 0.55, 1.35)
  bar(-2, 0.25, 1.9)
  bar(-2, 0.12, 1.6)
  box(-1.62, -0.25, 0.78, 0.26, 0.13)
  picture(1.15, 0.35, 1.9, 1.25)
  for (const x of [-1.42, 0, 1.42]) {
    box(x, -1, 1.2, 0.72, 0.07)
    bar(x - 0.42, -1.16, 0.6)
  }

  // Numbers that make sense.
  on([7, 3, -0.6], [0.05, -0.4, -0.03])
  box(0, 0, 2.3, 1.55, 0.12)
  bar(-0.95, 0.52, 0.7)
  stroke(Array.from({ length: 40 }, (_, i) => [-0.95 + (i / 39) * 1.9, -0.18 + (i / 39) * 0.42 + Math.sin(i * 0.33) * 0.16] as Flat))
  for (let i = 0; i < 7; i++) stroke([[-0.9 + i * 0.3, -0.58], [-0.9 + i * 0.3, -0.42 + ((i * 3) % 5) * 0.03]])
  circle(0.95, 0.27, 0.07)

  drawPhone(2)

  // Buttons, switches and a slider.
  on([6.9, -2.55, 0.6], [-0.05, -0.32, -0.04])
  box(0, 0, 2.3, 1.7, 0.12)
  box(-0.7, 0.48, 0.52, 0.26, 0.13)
  circle(-0.57, 0.48, 0.08)
  bar(-0.25, 0.48, 0.95)
  box(-0.7, 0.08, 0.52, 0.26, 0.13)
  circle(-0.83, 0.08, 0.08)
  bar(-0.25, 0.08, 0.7)
  stroke([[-0.92, -0.42], [0.3, -0.42]])
  circle(0.4, -0.42, 0.1)
  stroke([[0.5, -0.42], [0.92, -0.42]])

  drawPhone(1)

  // The pen tool's own curve, with its handles.
  on([1.35, -2.3, 0.6], [0, 0.2, 0])
  const curve = Array.from({ length: 50 }, (_, i): Flat => {
    const t = i / 49
    const s = 1 - t
    return [-1.1 * s ** 3 - 0.9 * 3 * s * s * t + 0.5 * 3 * s * t * t + 1.0 * t ** 3, -0.45 * s ** 3 + 1.1 * 3 * s * s * t - 1.1 * 3 * s * t * t + 0.5 * t ** 3]
  })
  stroke(curve)
  stroke([[-1.1, -0.45], [-0.9, 0.75]])
  circle(-0.9, 0.8, 0.05)
  box(-1.1, -0.45, 0.14, 0.14, 0.01)
  box(1, 0.5, 0.14, 0.14, 0.01)
  return samples
}

// --- The line itself ------------------------------------------------------

const vertexShader = /* glsl */ `
  attribute vec3 aNext;
  attribute vec2 aAt;      // place in the line, and the step to the next spot
  attribute vec3 aKind;    // side, link, phone
  attribute float aOrder;  // 0 tangled, 1 drawn
  uniform float uTime;
  uniform float uLoad;
  uniform float uOrdered;
  uniform float uBusy;     // how much is drawn right now
  uniform vec3 uCenter;
  uniform vec3 uMouse;     // the last one is how strongly it pushes
  uniform vec2 uSize;
  uniform vec2 uFade;      // everything, phones
  uniform vec3 uPlace;     // where an upright screen puts it
  uniform float uScale;
  varying vec3 vColor;
  varying float vSide;
  const float TAU = 6.28318;

  vec3 tangle(float t) {
    float a = t * TAU;
    float time = uTime;
    vec3 p = vec3(
      sin(a * 23.0 + 1.5 * sin(a * 7.0 + time * 0.23)),
      sin(a * 29.0 + 0.8 + 1.2 * sin(a * 5.0 - time * 0.19)),
      sin(a * 17.0 + 2.1 + 1.4 * sin(a * 3.0 + time * 0.16))
    );
    p /= 0.34 + 0.66 * length(p);
    // A few loops swing far out, as in a ball of wool that is coming loose.
    p *= 0.82 + 0.75 * pow(0.5 + 0.5 * sin(a * 4.0 + 1.0 + time * 0.07), 7.0);
    float turn = time * 0.09;
    p.xz = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * p.xz;
    p *= vec3(3.7, 2.75, 2.3) * (1.0 + 0.025 * sin(time * 0.8));
    p += uCenter;
    // The strands bend away from the mouse, like something soft.
    vec2 off = p.xy - uMouse.xy;
    p.xy += normalize(off + 0.001) * exp(-dot(off, off) / 3.0) * 0.9 * uMouse.z;
    return p;
  }
  vec3 spot(vec3 drawn, float t, float e) {
    vec3 p = mix(tangle(t), drawn, e);
    // On the way they swing around instead of going straight.
    float swing = sin(e * 3.14159);
    p += vec3(sin(t * 190.0), cos(t * 230.0), 1.4) * swing * 0.42;
    p.y += sin(uTime * 0.6 + drawn.x * 0.5) * 0.05 * e * (1.0 - uOrdered);
    return uPlace + (p - uCenter) * uScale;
  }

  void main() {
    float e = aOrder * aOrder * (3.0 - 2.0 * aOrder);
    vec4 here = projectionMatrix * viewMatrix * vec4(spot(position, aAt.x, e), 1.0);
    vec4 next = projectionMatrix * viewMatrix * vec4(spot(aNext, aAt.x + aAt.y, e), 1.0);
    vec2 way = (next.xy / next.w - here.xy / here.w) * uSize;
    way = length(way) > 0.0001 ? normalize(way) : vec2(1.0, 0.0);
    float near = clamp(11.0 / here.w, 0.5, 2.4);
    float width = uSize.y * mix(0.0021, 0.0023, e) * near;
    here.xy += vec2(-way.y, way.x) * aKind.x * width / uSize * here.w;
    gl_Position = here;
    vSide = aKind.x;

    float light = 0.5 + 0.5 * sin(aAt.x * TAU * 11.0 - uTime * 1.5);
    float pulse = pow(light, 60.0);
    vec3 loose = mix(vec3(0.03, 0.12, 0.62), vec3(0.16, 0.5, 1.5), light * light) * clamp(near * near, 0.25, 1.7) + vec3(1.2, 2.6, 4.2) * pulse;
    // The rest of the tangle steps back where something is being drawn.
    loose *= 1.0 - 0.45 * uBusy;
    vec3 drawn = vec3(0.72, 1.0, 1.35) + vec3(0.5, 1.0, 1.6) * pulse;
    vColor = mix(loose, drawn * (1.0 - aKind.y), e) * uFade.x * mix(1.0, uFade.y, aKind.z);
    // Lights up while it changes.
    vColor += vec3(0.2, 0.7, 1.6) * sin(e * 3.14159) * uFade.x * (1.0 - aKind.y * e);
    vColor *= smoothstep(0.0, 0.004, uLoad - aAt.x);
    vColor += vec3(4.0, 7.0, 10.0) * exp(-abs(uLoad - aAt.x) * 900.0) * step(uLoad, 0.999);
  }
`
const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vSide;
  void main() {
    if (max(vColor.r, vColor.b) < 0.004) discard;
    gl_FragColor = vec4(vColor * (1.0 - smoothstep(0.35, 1.0, abs(vSide))), 1.0);
  }
`

export function Tangle({ still }: { still: boolean }) {
  const { gl, size, camera } = useThree()
  const { mesh, samples, things } = useMemo(() => {
    const samples = drawInterfaces()
    const n = samples.length
    const position = new Float32Array(n * 6)
    const next = new Float32Array(n * 6)
    const at = new Float32Array(n * 4)
    const kind = new Float32Array(n * 6)
    const index: number[] = []
    samples.forEach(({ p, link, phone }, i) => {
      const last = i === n - 1
      // At the end of a stroke the line keeps its direction.
      const ends = last || samples[i + 1].p.distanceTo(p) < 0.0001
      const ahead = ends && i ? p.clone().multiplyScalar(2).sub(samples[i - 1].p) : samples[i + 1].p
      for (const side of [0, 1]) {
        const v = i * 2 + side
        position.set([p.x, p.y, p.z], v * 3)
        next.set([ahead.x, ahead.y, ahead.z], v * 3)
        at.set([i / n, 1 / n], v * 2)
        kind.set([side ? 1 : -1, link, phone], v * 3)
      }
      if (!last) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    })
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(position, 3))
    geometry.setAttribute('aNext', new BufferAttribute(next, 3))
    geometry.setAttribute('aAt', new BufferAttribute(at, 2))
    geometry.setAttribute('aKind', new BufferAttribute(kind, 3))
    geometry.setAttribute('aOrder', new BufferAttribute(new Float32Array(n * 2), 1).setUsage(DynamicDrawUsage))
    geometry.setIndex(index)
    const material = new ShaderMaterial({
      uniforms: {
        uTime: { value: 7 },
        uLoad: { value: 0 },
        uOrdered: { value: 0 },
        uBusy: { value: 0 },
        uCenter: { value: CENTER },
        uMouse: { value: new Vector3() },
        uSize: { value: new Vector2(1, 1) },
        uFade: { value: new Vector2(1, 1) },
        uPlace: { value: CENTER.clone() },
        uScale: { value: 1 },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      blending: AdditiveBlending,
      // Leaves its depth behind, so the depth blur knows where it is.
      depthFunc: AlwaysDepth,
      side: 2,
    })
    const mesh = new Mesh(geometry, material)
    mesh.frustumCulled = false
    // What is on the canvas: the room each thing takes, and how far it is drawn.
    const things: { left: number; right: number; low: number; high: number; first: number; count: number; amount: number }[] = []
    samples.forEach(({ p, link, thing }, i) => {
      const t = (things[thing] ??= { left: 99, right: -99, low: 99, high: -99, first: i, count: 0, amount: 0 })
      t.count++
      if (link) return
      t.left = Math.min(t.left, p.x)
      t.right = Math.max(t.right, p.x)
      t.low = Math.min(t.low, p.y)
      t.high = Math.max(t.high, p.y)
    })
    return { mesh, samples, things }
  }, [])
  const state = useRef({ load: still ? 1 : 0, age: 0, idle: 99, x: 0, y: 0, wave: -99, waveX: CENTER.x, waveY: CENTER.y, greeted: still })
  const ray = useMemo(() => new Vector3(), [])

  // The mouse in the drawing's own flat space.
  const find = useMemo(
    () => (x: number, y: number) => {
      ray.set(x, y, 0.5).unproject(camera).sub(camera.position)
      ray.multiplyScalar(-camera.position.z / ray.z).add(camera.position)
      return ray.sub(layout.place).divideScalar(layout.scale).add(CENTER)
    },
    [camera, ray],
  )

  useEffect(() => {
    if (still) return
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') state.current.idle = 0
    }
    const onClick = (event: MouseEvent) => {
      if (ride.u > 0.05 || location.hash.startsWith('#work/') || (event.target as Element).closest?.('a, button, dialog')) return
      const s = state.current
      const p = find((event.clientX / innerWidth) * 2 - 1, 1 - (event.clientY / innerHeight) * 2)
      s.wave = s.age
      s.waveX = p.x
      s.waveY = p.y
      play('pop')
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('click', onClick)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('click', onClick)
    }
  }, [find, still])

  useFrame(({ pointer }, delta) => {
    mesh.visible = ride.u < 0.7
    if (!mesh.visible) return
    const s = state.current
    const u = (mesh.material as ShaderMaterial).uniforms
    const dt = Math.min(delta, 0.05)
    s.age += dt
    s.load = Math.min(1, s.load + dt / LOAD_SECONDS)
    u.uLoad.value = 1 - (1 - s.load) ** 2
    if (!still) u.uTime.value += dt
    u.uSize.value.set(size.width, size.height).multiplyScalar(gl.getPixelRatio())
    arrange(size.width, size.height)
    u.uPlace.value.copy(layout.place)
    u.uScale.value = layout.scale
    const scrolled = MathUtils.smoothstep(ride.u, 0.004, 0.05)
    u.uOrdered.value = scrolled
    u.uFade.value.set(1 - MathUtils.smoothstep(ride.u, 0.3, 0.6), 1 - MathUtils.smoothstep(ride.u, 0.1, 0.18))

    // Once it is there, it shows by itself what it can become.
    if (!s.greeted && s.age > LOAD_SECONDS - 0.3) {
      s.greeted = true
      s.wave = s.age
    }
    // The mouse untangles. Without one, a calm wandering spot does.
    s.idle += dt
    const own = s.idle > 5
    if (own) ray.set(CENTER.x + 3.4 * Math.sin(s.age * 0.43), CENTER.y + 2 * Math.sin(s.age * 0.67 + 1), 0)
    else find(pointer.x, pointer.y)
    s.x = MathUtils.damp(s.x, ray.x, own ? 1.5 : 14, dt)
    s.y = MathUtils.damp(s.y, ray.y, own ? 1.5 : 14, dt)
    u.uMouse.value.set(s.x, s.y, still || own ? 0 : 1)

    const since = s.age - s.wave
    const awake = s.age > LOAD_SECONDS
    let busy = 0
    for (const t of things) {
      const off = (x: number, y: number) => Math.hypot(Math.max(t.left - x, 0, x - t.right), Math.max(t.low - y, 0, y - t.high))
      const wanted = still ? t.left > 1.5 : scrolled > 0.02 || (awake && off(s.x, s.y) < 0.3) || (since < 3.6 && off(s.waveX, s.waveY) < since * 9)
      // Comes together in under a second, and takes its time to fall apart.
      if (still) t.amount = wanted ? 1 : 0
      else t.amount = MathUtils.clamp(t.amount + (wanted ? dt / (scrolled > 0.02 ? 0.4 : 0.85) : -dt / 2.4), 0, 1)
      busy = Math.max(busy, t.amount)
    }
    u.uBusy.value = busy
    const attribute = mesh.geometry.getAttribute('aOrder') as BufferAttribute
    const data = attribute.array as Float32Array
    samples.forEach(({ thing }, i) => {
      const t = things[thing]
      // Drawn from the first stroke to the last.
      data[i * 2] = data[i * 2 + 1] = MathUtils.clamp(t.amount * 1.6 - ((i - t.first) / t.count) * 0.6, 0, 1)
    })
    attribute.needsUpdate = true
  })

  return <primitive object={mesh} />
}
