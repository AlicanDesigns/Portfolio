import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Group, InstancedBufferAttribute, InstancedBufferGeometry, MathUtils, Mesh, Quaternion, ShaderMaterial, Vector2, Vector3, type PerspectiveCamera } from 'three'
import { HERO } from '../journey'
import { play } from '../sound'
import { touch } from '../touch'
import { makePieces, makeSplinters } from './fragments'
import { ride } from './ride'
import { Glow } from './screens'

// The hero: where the line of light begins.
// - Alican's logo, as dark stone, floats in nine heavy pieces. The only light comes from
//   the line that runs through the middle of it.
// - The end of the line follows the mouse, and its light travels over the stone.
// - A click drives the pieces apart. Press and hold, and they close to the whole logo.
// - Scrolling follows the line through the opening, down to the first project. At the very
//   end of the site the same line draws the logo again.

const ease = MathUtils.smoothstep

const stone = /* glsl */ `
  uniform vec3 uCore;
  uniform float uPower;
  uniform float uTime;
  uniform float uSeam;
  uniform vec3 uLineA;
  uniform vec3 uLineB;
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vNormalLocal;
  varying mat3 vTurn;
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  /** Noise together with its slope. */
  vec4 noised(vec3 x) {
    vec3 i = floor(x), w = fract(x);
    vec3 u = w * w * w * (w * (w * 6.0 - 15.0) + 10.0), du = 30.0 * w * w * (w * (w - 2.0) + 1.0);
    float a = hash(i), b = hash(i + vec3(1, 0, 0)), c = hash(i + vec3(0, 1, 0)), d = hash(i + vec3(1, 1, 0));
    float e = hash(i + vec3(0, 0, 1)), f = hash(i + vec3(1, 0, 1)), g = hash(i + vec3(0, 1, 1)), h = hash(i + vec3(1, 1, 1));
    float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + g, k6 = a - b - e + f, k7 = -a + b + c - d + e - f - g + h;
    return vec4(a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z,
      du * vec3(k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y));
  }
  void main() {
    // Broken stone on the sides, a calmer cut on the front.
    vec3 nl = normalize(vNormalLocal);
    float cut = smoothstep(0.8, 0.97, abs(nl.z)) * uSeam;
    vec4 n1 = noised(vLocal * 1.7), n2 = noised(vLocal * 5.1 + 3.0), n3 = noised(vLocal * 14.0), n4 = noised(vLocal * 37.0);
    vec3 slope = n1.yzw * 0.22 + n2.yzw * 0.26 + n3.yzw * 0.2 + n4.yzw * 0.11;
    vec3 n = normalize(vTurn * normalize(nl - (slope - nl * dot(slope, nl)) * mix(1.0, 0.5, cut)));
    float grain = 0.5 + 0.5 * n2.x * n3.x + 0.25 * (n4.x - 0.5);
    vec3 v = normalize(cameraPosition - vWorld);
    vec3 base = mix(vec3(0.05, 0.055, 0.07), vec3(0.12, 0.13, 0.155), grain) * mix(1.0, 0.85, cut);

    // The end of the line, and the rest of it.
    vec3 to = uCore - vWorld;
    float d = length(to);
    to /= d;
    vec3 blue = vec3(0.09, 0.36, 1.0);
    float wrap = max(dot(n, to) * 0.92 + 0.08, 0.0);
    vec3 c = base * blue * wrap * uPower * 40.0 / (1.0 + d * d * 0.32);
    vec3 h = normalize(to + v);
    c += (blue * 1.4 + 0.25) * pow(max(dot(n, h), 0.0), 42.0) * uPower * 2.2 / (1.0 + d * d * 0.22) * (0.4 + grain);
    vec3 ab = uLineB - uLineA;
    vec3 q = uLineA + ab * clamp(dot(vWorld - uLineA, ab) / dot(ab, ab), 0.0, 1.0) - vWorld;
    float e = length(q);
    c += base * blue * max(dot(n, q / e), 0.0) * uPower * 9.0 / (1.0 + e * e * 0.4);
    // A cold, faint light from above shows the weight of the rest.
    c += base * vec3(0.5, 0.6, 0.85) * (max(dot(n, normalize(vec3(-0.5, 0.75, 0.55))), 0.0) * 0.5 + 0.035);
    c += vec3(0.05, 0.12, 0.34) * pow(1.0 - max(dot(n, v), 0.0), 4.0) * 0.5;
    c = mix(c, vec3(0.004, 0.011, 0.04), smoothstep(16.0, 46.0, distance(cameraPosition, vWorld)));
    gl_FragColor = vec4(c, 1.0);
  }
`
const pieceVertex = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vNormalLocal;
  varying mat3 vTurn;
  uniform vec3 uHome;
  void main() {
    // The pattern runs on from piece to piece, as in one block.
    vLocal = position + uHome;
    vNormalLocal = normal;
    vTurn = mat3(modelMatrix);
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`
const splinterVertex = /* glsl */ `
  attribute vec4 aAt;
  uniform float uTime;
  uniform float uPush;
  uniform vec3 uCore;
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vNormalLocal;
  varying mat3 vTurn;
  void main() {
    float luck = fract(aAt.x * 3.71 + aAt.y * 1.93);
    float a = uTime * (0.06 + luck * 0.16) + luck * 60.0, b = a * 0.7 + luck * 9.0;
    mat3 turn = mat3(cos(a), 0.0, -sin(a), 0.0, 1.0, 0.0, sin(a), 0.0, cos(a)) * mat3(cos(b), sin(b), 0.0, -sin(b), cos(b), 0.0, 0.0, 0.0, 1.0);
    vLocal = position + luck * 50.0;
    vNormalLocal = normal;
    vTurn = turn;
    vec3 at = aAt.xyz + vec3(sin(uTime * 0.21 + luck * 30.0), cos(uTime * 0.17 + luck * 50.0), 0.0) * 0.25;
    at += normalize(at - uCore) * uPush * (0.6 + luck);
    vWorld = turn * position * aAt.w + at;
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  }
`

export function Hero({ still, light }: { still: boolean; light: boolean }) {
  const [few] = useState(light)
  const root = useRef<Group>(null)
  const things = useMemo(() => {
    const shared = {
      uCore: { value: new Vector3(...HERO.core) },
      uPower: { value: 0 },
      uTime: { value: 0 },
      uPush: { value: 0 },
      uLineA: { value: new Vector3(...HERO.from) },
      uLineB: { value: new Vector3(...HERO.core) },
    }
    const pieces = makePieces().map((piece) => {
      const mesh = new Mesh(piece.geometry, new ShaderMaterial({ uniforms: { ...shared, uHome: { value: piece.home }, uSeam: { value: 1 } }, vertexShader: pieceVertex, fragmentShader: stone }))
      return { ...piece, mesh, shove: new Vector3() }
    })
    const { geometry, places } = makeSplinters(few ? 26 : 64)
    const many = new InstancedBufferGeometry()
    many.setIndex(geometry.index)
    for (const key of ['position', 'normal']) many.setAttribute(key, geometry.attributes[key])
    many.setAttribute('aAt', new InstancedBufferAttribute(places, 4))
    many.instanceCount = places.length / 4
    const splinters = new Mesh(many, new ShaderMaterial({ uniforms: { ...shared, uSeam: { value: 0 } }, vertexShader: splinterVertex, fragmentShader: stone }))
    splinters.frustumCulled = false
    return { shared, pieces, splinters }
  }, [few])
  const state = useRef({ age: 0, idle: 99, down: false, held: 0, apart: 0, speed: 0, flash: 0, start: new Vector2() })
  const tools = useMemo(() => ({ pointer: new Vector2(), goal: new Vector3(), spot: new Vector3(), way: new Vector3(), turn: new Quaternion() }), [])

  useEffect(() => {
    if (still) return
    const s = state.current
    const free = (event: Event) => ride.u < 0.05 && !location.hash.startsWith('#work/') && !(event.target as Element).closest?.('a, button, dialog')
    const move = (event: PointerEvent) => {
      tools.pointer.set((event.clientX / innerWidth) * 2 - 1, 1 - (event.clientY / innerHeight) * 2)
      if (event.pointerType === 'mouse' || touch.held) s.idle = 0
      if (!touch.undecided) return
      const dx = Math.abs(event.clientX - s.start.x)
      const dy = Math.abs(event.clientY - s.start.y)
      if (Math.max(dx, dy) < 8) return
      // A finger that goes up or down wants to travel on. Sideways, it leads the light.
      touch.undecided = false
      touch.held = dx > dy
      if (!touch.held) s.down = false
    }
    const down = (event: PointerEvent) => {
      if (!free(event) || event.button || !event.isPrimary) return
      move(event)
      s.idle = 0
      s.down = true
      s.held = 0
      s.start.set(event.clientX, event.clientY)
      touch.undecided = event.pointerType !== 'mouse'
    }
    const up = () => {
      touch.held = touch.undecided = false
      if (!s.down) return
      s.down = false
      s.speed += s.held > 0.4 ? 11 : 6.5
      s.flash = s.held > 0.4 ? 1.6 : 1
      play(s.held > 0.4 ? 'open' : 'pop')
      s.held = 0
    }
    const cancel = () => {
      touch.held = touch.undecided = s.down = false
      s.held = 0
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerdown', down)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    return () => {
      cancel()
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerdown', down)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
    }
  }, [still, tools])

  useFrame(({ camera }, delta) => {
    if (!root.current) return
    const { shared, pieces } = things
    const s = state.current
    const u = ride.u
    root.current.visible = still ? u < 0.5 : u < 1.3
    if (!root.current.visible) return
    const dt = Math.min(delta, 0.05)
    if (ride.hurry && s.age < 1.6) s.age = 1.6
    s.age = still ? 20 : s.age + dt
    s.idle += dt
    shared.uTime.value = s.age
    if (s.down) s.held += dt

    // The end of the line leans towards the mouse. Alone it circles slowly.
    const awake = !still && s.idle < 6
    const lens = camera as PerspectiveCamera
    const stay = 1 - ease(u, 0.02, 0.2)
    if (awake) {
      const tall = Math.tan(MathUtils.degToRad(lens.fov / 2))
      tools.way.set(tools.pointer.x * tall * lens.aspect, tools.pointer.y * tall, -1).applyQuaternion(camera.quaternion)
      tools.spot.copy(tools.way).multiplyScalar((HERO.core[2] - camera.position.z) / tools.way.z).add(camera.position)
      tools.goal.copy(tools.spot).sub(tools.way.set(...HERO.core))
      tools.goal.setLength(Math.min(tools.goal.length() * 0.34, 1.7)).z = 0.5
    } else tools.goal.set(Math.sin(s.age * 0.5) * 0.35, Math.cos(s.age * 0.37) * 0.3, Math.sin(s.age * 0.29) * 0.6)
    tools.goal.multiplyScalar(still ? 0 : stay)
    ride.lead.lerp(tools.goal, 1 - Math.exp(-3.4 * dt))
    shared.uCore.value.copy(ride.tip)

    // The line arrives, the stone lights up, and then it breaks.
    const lit = still ? 1 : ease(s.age, 1.1, 2.6)
    s.flash = MathUtils.damp(s.flash, 0, 2.6, dt)
    const gather = s.down ? Math.min(s.held / 0.9, 1) : 0
    const rest = still ? 0.46 : ease(s.age, 1.9, 3.4) * (0.46 + 0.07 * Math.sin(s.age * 0.6)) * (1 - gather) + ease(u, 0.05, 0.5) * 0.9
    if (still) s.apart = rest
    else
      for (let i = 0; i < 2; i++) {
        // A heavy spring: it overshoots a little, and settles.
        s.speed += ((rest - s.apart) * 26 - s.speed * 6.4) * (dt / 2)
        s.apart = Math.max(s.apart + s.speed * (dt / 2), 0)
      }
    shared.uPower.value = lit * (1 + 0.06 * Math.sin(s.age * 2.1) + s.flash * 1.1 + gather * 0.7)
    shared.uPush.value = Math.max(s.apart - 0.46, 0) * 1.6

    pieces.forEach(({ mesh, home, away, axis, turn, shove }, i) => {
      mesh.position.set(...HERO.at).add(home).addScaledVector(away, s.apart * 1.15)
      mesh.position.y += Math.sin(s.age * 0.5 + i * 1.7) * 0.07 * Math.min(s.apart, 1)
      // Stone near the mouse gives way.
      tools.way.copy(mesh.position).sub(tools.spot).setZ(0)
      const near = awake && !s.down ? Math.exp(-tools.way.lengthSq() * 0.3) * 0.55 * stay : 0
      tools.way.setLength(near).z = -near * 0.9
      shove.lerp(tools.way, 1 - Math.exp(-4 * dt))
      mesh.position.add(shove)
      mesh.quaternion.setFromAxisAngle(axis, turn * s.apart * (1 + 0.25 * Math.sin(s.age * 0.33 + i)) + shove.length() * 0.35)
    })
  })

  return (
    <group ref={root} userData={{ warmUp: true }}>
      <Glow at={[HERO.at[0], HERO.at[1], -22]} size={[56, 38]} color="#1a49e0" strength={0.3} hide={[0.25, 0.65]} />
      {things.pieces.map(({ mesh }, i) => (
        <primitive key={i} object={mesh} />
      ))}
      <primitive object={things.splinters} />
    </group>
  )
}
