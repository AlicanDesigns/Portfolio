import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { BufferAttribute, BufferGeometry, Group, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, MathUtils, Matrix4, Mesh, OrthographicCamera, PerspectiveCamera, Plane, PlaneGeometry, Raycaster, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget } from 'three'
import { play } from '../sound'
import { touch } from '../touch'
import { makeHand, POSES, type Pose } from './hand'
import { ride } from './ride'
import { blockFragment, blockVertex, floorFragment, floorVertex, lifeFragment, passVertex } from './surface'

// The hero: a surface made of thousands of blocks, and a hand below it.
// - The surface is the interface, the light underneath is the experience. It only shows
//   where someone touches it.
// - The hand reaches for the mouse. Without one it practises: tap, swipe, pinch, spread.
// - Every block has weight. A graphics program moves them all: each one is pushed up by the
//   hand, falls back slowly, and passes waves on to its neighbours.
// - A click taps the surface. Press and hold makes a fist, and letting go a big wave.
// - Scrolling dives straight into it. The blocks shrink away in the middle, and through
//   that opening appears the valley of the first project.
//
// All of it has its own space, and its own camera path in there, held in front of the
// real camera. So the ride through the rest of the site doesn't need to know about it.

/** The arm comes in from here, outside the picture. */
const SHOULDER = new Vector2(116, -34)

function makeBlock() {
  // A square with a bevelled edge on top. Nobody sees the bottom.
  const w = 0.47
  const c = 0.055
  const place: number[] = []
  const normal: number[] = []
  const top: number[] = []
  const quad = (points: number[][], n: number[], tops: number[]) => {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      place.push(...points[i])
      normal.push(...n)
      top.push(tops[i])
    }
  }
  const t = w - c
  quad([[-t, 0, t], [t, 0, t], [t, 0, -t], [-t, 0, -t]], [0, 1, 0], [1, 1, 1, 1])
  for (let k = 0; k < 4; k++) {
    const turn = ([x, y, z]: number[]) => {
      for (let i = 0; i < k; i++) [x, z] = [z, -x]
      return [x, y, z]
    }
    quad([[-w, -c, w], [w, -c, w], [t, 0, t], [-t, 0, t]].map(turn), turn([0, 0.707, 0.707]), [1, 1, 1, 1])
    quad([[-w, 0, w], [w, 0, w], [w, -c, w], [-w, -c, w]].map(turn), turn([0, 0, 1]), [0, 0, 1, 1])
  }
  return { place: new Float32Array(place), normal: new Float32Array(normal), top: new Float32Array(top) }
}

/** What the hand does by itself: a pose, a place for its fingertip, and maybe a tap when it gets there. */
const PRACTICE: { pose: Pose; at: [number, number]; time: number; tap?: number }[] = [
  { pose: POSES.reach, at: [-16, -8], time: 2.6 },
  { pose: POSES.point, at: [-18, -6], time: 1.5, tap: 0.8 },
  { pose: POSES.point, at: [-2, -14], time: 1.3, tap: 0.8 },
  { pose: POSES.swipe, at: [8, -10], time: 1 },
  { pose: POSES.swipe, at: [-34, -12], time: 1.1 },
  { pose: POSES.pinch, at: [-12, -8], time: 1.3 },
  { pose: POSES.open, at: [-20, -14], time: 1.6, tap: 0.35 },
  { pose: POSES.pinch, at: [-12, -8], time: 1.2 },
  { pose: POSES.open, at: [-18, -12], time: 2, tap: 0.35 },
]

const mix = MathUtils.lerp
const ease = MathUtils.smoothstep

export function Hero({ still, light }: { still: boolean; light: boolean }) {
  const { gl } = useThree()
  // Decided once. If the computer turns out to be slow later on, only the shadows get simpler.
  const [few] = useState(light)
  const things = useMemo(() => {
    const grid = few ? new Vector2(208, 112) : new Vector2(376, 196)
    const cell = few ? 1.15 : 0.66
    const target = () => {
      const t = new WebGLRenderTarget(grid.x, grid.y, { type: HalfFloatType, depthBuffer: false, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true })
      return t
    }
    const lives = [target(), target()]
    const shared = {
      uLife: { value: lives[0].texture },
      uGrid: { value: grid },
      uCell: { value: cell },
      uTime: { value: 0 },
      uBorn: { value: 0 },
      uHole: { value: 0 },
      uEye: { value: new Vector3() },
      uRays: { value: 18 },
      uTouch: { value: new Vector3() },
    }
    const hand = makeHand()
    const life = new ShaderMaterial({
      uniforms: {
        uLife: { value: null },
        uGrid: shared.uGrid,
        uCell: shared.uCell,
        uTime: shared.uTime,
        uBorn: shared.uBorn,
        uStep: { value: 1 / 120 },
        uCalm: { value: 1 },
        uSet: { value: true },
        uTap: { value: new Vector4(0, 0, 0, 1) },
        uDrag: { value: new Vector4(0, 0, 0, 1) },
        uA: { value: hand.a },
        uB: { value: hand.b },
      },
      vertexShader: passVertex,
      fragmentShader: lifeFragment,
      depthTest: false,
      depthWrite: false,
    })
    const pass = new Scene()
    const screen = new Mesh(new PlaneGeometry(2, 2), life)
    screen.frustumCulled = false
    pass.add(screen)

    const block = makeBlock()
    const geometry = new InstancedBufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(block.place, 3))
    geometry.setAttribute('normal', new BufferAttribute(block.normal, 3))
    geometry.setAttribute('aTop', new BufferAttribute(block.top, 1))
    const at = new Float32Array(grid.x * grid.y * 2)
    // From the front to the back, so hidden blocks cost little.
    for (let i = 0, z = grid.y - 1; z >= 0; z--) for (let x = 0; x < grid.x; x++) at.set([x, z], i++ * 2)
    geometry.setAttribute('aAt', new InstancedBufferAttribute(at, 2))
    geometry.instanceCount = grid.x * grid.y
    // Drawn after everything else, on a cleared depth: it covers the world behind it.
    const blocks = new Mesh<BufferGeometry, ShaderMaterial>(geometry, new ShaderMaterial({ uniforms: shared, vertexShader: blockVertex, fragmentShader: blockFragment, transparent: true, depthWrite: true }))
    blocks.renderOrder = 71
    const floor = new Mesh(new PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2).translate(0, -46, 0), new ShaderMaterial({ uniforms: shared, vertexShader: floorVertex, fragmentShader: floorFragment, transparent: true, depthWrite: true }))
    floor.renderOrder = 70
    floor.onBeforeRender = (renderer) => renderer.clearDepth()
    const root = new Group()
    root.matrixAutoUpdate = false
    root.userData.warmUp = true
    root.add(floor, blocks)
    for (const mesh of [floor, blocks]) mesh.frustumCulled = false
    return { root, lives, shared, life, pass, hand, eye: new PerspectiveCamera(), flat: new OrthographicCamera(-1, 1, 1, -1, 0, 1) }
  }, [few])
  useEffect(() => () => things.lives.forEach((t) => t.dispose()), [things])

  const state = useRef({ age: 0, left: 0, fresh: true, idle: 99, held: 0, down: false, fist: false, step: 0, since: 0, tapped: false, press: 0, glow: 0, taps: [] as [number, number, number][], tip: new Vector2(30, -40), speed: new Vector2(), lean: new Vector2(), start: new Vector2() })
  const tools = useMemo(() => ({ ray: new Raycaster(), plane: new Plane(new Vector3(0, 1, 0), -3), hit: new Vector3(), goal: new Vector2(), look: new Vector3(), at: new Vector3(), up: new Vector3(), back: new Matrix4(), pointer: new Vector2() }), [])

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
      // A finger that goes up or down wants to travel on. Sideways, it leads the hand.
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
      s.taps.push([s.tip.x, s.tip.y, s.fist ? -620 : -300])
      play(s.fist ? 'open' : 'pop')
      s.fist = false
    }
    const cancel = () => {
      touch.held = touch.undecided = s.down = s.fist = false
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

  useFrame(({ camera, size }, delta) => {
    const { root, lives, shared, life, pass, hand, eye, flat } = things
    const s = state.current
    const u = ride.u
    root.visible = still ? u < 0.5 : u < 1.72
    if (!root.visible) return
    const dt = Math.min(delta, 0.05)
    s.age = still ? 20 : s.age + dt
    s.idle += dt
    const narrow = ride.narrow
    shared.uTime.value = s.age
    shared.uBorn.value = ease(s.age, 0.1, 3)
    shared.uRays.value = light ? 9 : 18

    // The view in here: at an angle over the surface, then straight down and through it.
    const turn = still ? 0 : ease(u, 0.02, 0.62)
    const fall = still ? 0 : ease(u, 0.1, 1.7)
    s.lean.x = MathUtils.damp(s.lean.x, still || s.idle > 6 ? 0 : tools.pointer.x, 2.4, dt)
    s.lean.y = MathUtils.damp(s.lean.y, still || s.idle > 6 ? 0 : tools.pointer.y, 2.4, dt)
    const wide = 1 - turn
    const far = narrow ? 1.12 : MathUtils.clamp(1.9 / (size.width / size.height), 1, 1.25)
    const height = mix(76 * far, 50, turn) - (fall ** 1.7) * 112
    tools.at.set((s.lean.x * 9 + Math.sin(s.age * 0.17) * 2) * wide, height, mix(27 * far, 0.01, turn) - s.lean.y * 5 * wide)
    tools.look.set(s.lean.x * 1.5 * wide, height - mix(76 * far, 40, turn), mix(narrow ? 10 : -7, 0, turn))
    // The top of the picture swings round without a jump.
    tools.up.set(Math.sin(turn * 0.5) * turn, 1 - turn, -turn).normalize()
    eye.position.copy(tools.at)
    eye.up.copy(tools.up)
    eye.lookAt(tools.look)
    eye.updateMatrixWorld()
    shared.uEye.value.copy(tools.at)
    camera.updateMatrixWorld()
    root.matrix.multiplyMatrices(camera.matrixWorld, tools.back.copy(eye.matrixWorld).invert())
    root.matrixWorldNeedsUpdate = true
    shared.uHole.value = still ? 0 : ease(u, 0.78, 1.5) * 60

    // Where the finger wants to be.
    let pose: Pose = POSES.reach
    const rest = narrow ? [-9, -14] : [0, 0]
    const led = s.idle < 5
    if (still) tools.goal.set(narrow ? -12 : -17, narrow ? -14 : -9)
    else if (led) {
      s.step = 0
      s.since = 0
      const lens = camera as PerspectiveCamera
      eye.projectionMatrix.copy(lens.projectionMatrix)
      eye.projectionMatrixInverse.copy(lens.projectionMatrixInverse)
      tools.ray.setFromCamera(tools.pointer, eye)
      if (tools.ray.ray.intersectPlane(tools.plane, tools.hit)) tools.goal.set(tools.hit.x, tools.hit.z)
      if (s.down) {
        s.held += dt
        if (s.held > 0.35) s.fist = true
      }
      pose = s.fist ? POSES.fist : s.down ? POSES.point : POSES.reach
    } else {
      const now = PRACTICE[s.step]
      pose = now.pose
      const small = narrow ? 0.45 : 1
      tools.goal.set(now.at[0] * small + rest[0], now.at[1] * small + rest[1])
      s.since += dt
      if (now.tap && !s.tapped && s.since > now.tap) {
        s.taps.push([s.tip.x, s.tip.y, -250])
        s.tapped = true
      }
      if (s.since > now.time) {
        s.step = (s.step + 1) % PRACTICE.length
        s.since = 0
        s.tapped = false
      }
    }
    // It never folds back over its own arm, and stays clear of the words.
    tools.goal.y = Math.min(tools.goal.y, narrow ? 0 : 8)
    const dx = tools.goal.x - SHOULDER.x
    const dz = tools.goal.y - SHOULDER.y
    const reach = Math.hypot(dx, dz)
    if (reach < 84) tools.goal.set(SHOULDER.x + (dx / reach) * 84, SHOULDER.y + (dz / reach) * 84)

    const steps = still ? 1 : Math.min(Math.floor((s.left += dt) * 120), 6)
    s.left = Math.min(s.left - steps / 120, 1 / 120)
    // The arm is heavy: it sets off slowly, and swings a little past the goal.
    for (let i = 0; i < steps; i++) {
      s.speed.x += ((tools.goal.x - s.tip.x) * 44 - s.speed.x * 11) / 120
      s.speed.y += ((tools.goal.y - s.tip.y) * 44 - s.speed.y * 11) / 120
      s.tip.addScaledVector(s.speed, 1 / 120)
    }
    if (still) s.tip.copy(tools.goal)
    const pressing = s.down || (!led && s.tapped && s.since < 1)
    s.press = MathUtils.damp(s.press, pressing ? 1 : 0, 14, dt)
    s.glow = MathUtils.damp(s.glow, pressing ? 1.3 : led ? 0.5 : 0.25, 6, dt)
    hand.bend(pose, still ? 1 : 1 - Math.exp(-9 * dt))
    const rise = ease(s.age, 1.1, 2.7) * (1 - ease(u, 0.03, 0.4))
    shared.uTouch.value.set(s.tip.x, s.tip.y, s.glow * (1 - turn) * rise)
    hand.place(s.tip.x, s.tip.y, SHOULDER.x, SHOULDER.y, mix(-13, 2.7, rise), s.press, s.age, narrow ? 0.72 : 1)

    // All blocks move on.
    const l = life.uniforms
    l.uCalm.value = 1 + turn * 3 * (1 - ease(u, 0.8, 1.2))
    const pace = s.speed.length()
    l.uDrag.value.set(s.tip.x, s.tip.y, -Math.min(pace, 90) * 7 * rise, 3.4)
    const before = gl.getRenderTarget()
    const rounds = s.fresh || still ? 1 : steps
    l.uSet.value = s.fresh || still
    s.fresh = false
    for (let i = 0; i < rounds; i++) {
      const tap = s.taps.shift()
      if (tap) l.uTap.value.set(tap[0], tap[1], tap[2] * (narrow ? 0.55 : 1), tap[2] < -500 ? 7 : 4.2)
      else l.uTap.value.z = 0
      l.uLife.value = lives[0].texture
      // Only the last one is seen, so only that one needs its blurred copies.
      lives[1].texture.generateMipmaps = i === rounds - 1
      gl.setRenderTarget(lives[1])
      gl.render(pass, flat)
      lives.reverse()
    }
    gl.setRenderTarget(before)
    shared.uLife.value = lives[0].texture
  }, -0.5)

  return <primitive object={things.root} />
}
