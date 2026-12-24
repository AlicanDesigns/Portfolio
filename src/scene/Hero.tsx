import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  AddEquation, BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter,
  MathUtils, Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Points, RepeatWrapping, Scene, ShaderMaterial, SphereGeometry,
  Vector2, Vector3, WebGLRenderTarget, type Side,
} from 'three'
import { play } from '../sound'
import { touch } from '../touch'
import { ride } from './ride'
import { CORE, EDGE, grassPlaces, makeCity, makeGate, makeGround, makeRubble, makeShards, makeWanderer, STAND } from './ruins'
import * as shaders from './ruinShaders'

// The hero: a ruined city above the clouds, and a wanderer on a cliff in front of it.
// - At the end of a broken bridge stands a monument as large as a mountain: the logo,
//   split by the fire inside it.
// - A light follows the mouse through the city, and shows what it passes.
// - A click sends out a wave that lights the windows again. Press and hold to draw the
//   fire together, and let go for a stronger one.
// - Scrolling flies over the bridge and through the monument, into the first project.
//
// All of it has its own space, and its own camera path in there, held in front of the
// real camera. So the ride through the rest of the site doesn't need to know about it.

const mix = MathUtils.lerp
const ease = MathUtils.smoothstep

export function Hero({ still, light }: { still: boolean; light: boolean }) {
  const { gl } = useThree()
  // Decided once. If the computer turns out to be slow later on, only the resolution drops.
  const [few] = useState(light)
  const things = useMemo(() => {
    const noise = new WebGLRenderTarget(1024, 1024, { depthBuffer: false, wrapS: RepeatWrapping, wrapT: RepeatWrapping, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true })
    noise.texture.anisotropy = 4
    const shared = {
      uTime: { value: 0 },
      uEye: { value: new Vector3() },
      uCore: { value: new Vector3(...CORE) },
      uFire: { value: 1 },
      uWisp: { value: new Vector3(0, 8, -60) },
      uWispOn: { value: 0 },
      uWave: { value: 0 },
      uWaveAt: { value: new Vector3() },
      uBorn: { value: 0 },
      uNoise: { value: noise.texture },
      uGust: { value: 0 },
      uStand: { value: new Vector3(...STAND) },
      uPixel: { value: 1000 },
      uDraw: { value: 0 },
      uScare: { value: 0 },
      uSize: { value: 26 },
    }
    const root = new Group()
    root.matrixAutoUpdate = false
    root.userData.warmUp = true
    const world = new Group()
    root.add(world)
    // Drawn after everything else, on a cleared depth: it covers the world behind it.
    const add = (geometry: BufferGeometry, vertexShader: string, fragmentShader: string, order: number, more: { glow?: boolean; sheet?: boolean; side?: Side; uniforms?: object; points?: boolean } = {}) => {
      const material = new ShaderMaterial({ uniforms: { ...shared, ...more.uniforms }, vertexShader, fragmentShader, transparent: true, depthWrite: !more.glow && !more.sheet, side: more.side })
      if (more.glow) Object.assign(material, { blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor })
      const mesh = more.points ? new Points(geometry, material) : new Mesh(geometry, material)
      mesh.renderOrder = order
      mesh.frustumCulled = false
      world.add(mesh)
      return mesh
    }
    const instanced = (base: BufferGeometry, name: string, data: Float32Array) => {
      const g = new InstancedBufferGeometry()
      for (const key of Object.keys(base.attributes)) g.setAttribute(key, base.attributes[key])
      g.setIndex(base.index)
      g.setAttribute(name, new InstancedBufferAttribute(data, 4))
      g.instanceCount = data.length / 4
      return g
    }
    const lucky = (n: number) => Float32Array.from({ length: n * 4 }, Math.random)
    const sheet = new PlaneGeometry(1, 1)
    const sheetAt = (x: number, y: number, z: number, w: number, h: number) => ({ uAt: { value: new Vector3(x, y, z) }, uSpread: { value: new Vector2(w, h) } })

    const sky = add(new SphereGeometry(1, 32, 20), shaders.skyVertex, shaders.skyFragment, 70, { side: DoubleSide })
    sky.onBeforeRender = (renderer) => renderer.clearDepth()
    add(sheet, shaders.sheetVertex, shaders.glowFragment, 71, { glow: true, uniforms: sheetAt(CORE[0], CORE[1], CORE[2] - 24, 300, 300) })
    add(makeGround(), shaders.plainVertex, shaders.groundFragment, 71)
    add(makeWanderer(), shaders.wandererVertex, shaders.wandererFragment, 71, { side: DoubleSide })
    add(makeRubble(), shaders.cityVertex, shaders.cityFragment, 71)
    const blade = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array([-0.02, 0, 0, 0.02, 0, 0, -0.017, 0.5, 0, 0.02, 0, 0, 0.017, 0.5, 0, -0.017, 0.5, 0, -0.017, 0.5, 0, 0.017, 0.5, 0, 0, 1, 0]), 3))
    add(instanced(blade, 'aAt', grassPlaces(few ? 5000 : 16000)), shaders.grassVertex, shaders.grassFragment, 71, { side: DoubleSide })
    add(makeCity(few), shaders.cityVertex, shaders.cityFragment, 72)
    add(makeGate(), shaders.plainVertex, shaders.gateFragment, 72, { uniforms: { uEdge: { value: EDGE } } })
    const shards = makeShards(few ? 26 : 54)
    add(instanced(shards.g, 'aAt', shards.at), shaders.shardVertex, shaders.shardFragment, 72)
    const wings = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0.18, -1, 0, -0.1, 0, 0, -0.16, 0, 0, 0.18, 0, 0, -0.16, 1, 0, -0.1]), 3))
    add(instanced(wings, 'aLuck', lucky(few ? 24 : 60)), shaders.birdVertex, shaders.birdFragment, 72, { side: DoubleSide })
    // Clouds between the rows of the city, from the back to the front.
    const banks: [number, number, number][] = [[-388, 6, 96], [-330, -6, 84], [-272, -8, 74], [-236, -14, 62], [-184, -17, 56], [-128, -19, 48], [-82, -19, 40], [-46, -17, 30]]
    banks.forEach(([z, y, h], i) => {
      if (few && i % 2) return
      add(sheet, shaders.sheetVertex, shaders.bankFragment, 73 + i * 0.1, { sheet: true, uniforms: { ...sheetAt(-z * 0.13, y - h * 0.2, z, 260 - z * 2.6, h), uLuck: { value: i * 0.37 }, uThick: { value: 0.92 - i * 0.05 } } })
    })
    add(sheet, shaders.sheetVertex, shaders.shaftFragment, 75, { glow: true, uniforms: sheetAt(CORE[0], CORE[1], CORE[2] + 30, 620, 620) })
    add(sheet, shaders.wispVertex, shaders.wispFragment, 76, { glow: true })
    const count = few ? 380 : 1100
    const embers = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3)).setAttribute('aLuck', new BufferAttribute(lucky(count), 4))
    add(embers, shaders.emberVertex, shaders.emberFragment, 77, { glow: true, points: true })

    const iris = new Mesh(sheet, new ShaderMaterial({ uniforms: { ...shared, uIn: { value: 0 }, uOut: { value: 0 }, uWide: { value: 1 } }, vertexShader: shaders.irisVertex, fragmentShader: shaders.irisFragment, transparent: true, depthTest: false, depthWrite: false }))
    iris.renderOrder = 80
    iris.frustumCulled = false
    root.add(iris)
    return { root, world, iris, noise, shared, eye: new PerspectiveCamera() }
  }, [few])

  // The noise that every surface here uses is drawn once.
  useEffect(() => {
    const paint = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ vertexShader: shaders.passVertex, fragmentShader: shaders.noiseFragment, depthTest: false }))
    paint.frustumCulled = false
    const before = gl.getRenderTarget()
    gl.setRenderTarget(things.noise)
    gl.render(new Scene().add(paint), new OrthographicCamera(-1, 1, 1, -1, 0, 1))
    gl.setRenderTarget(before)
    paint.geometry.dispose()
    paint.material.dispose()
    return () => things.noise.dispose()
  }, [things, gl])

  const state = useRef({ age: 0, idle: 99, down: false, held: 0, wave: 0, power: 0, flare: 0, lean: new Vector2(), start: new Vector2(), gust: 0, scare: 0 })
  const tools = useMemo(() => ({ goal: new Vector3(), look: new Vector3(), at: new Vector3(), back: new Matrix4(), pointer: new Vector2(), way: new Vector3() }), [])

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
      s.power = 1 + Math.min(s.held, 1.5)
      s.wave = 0.02
      s.flare = s.power
      s.scare = 1
      things.shared.uWaveAt.value.copy(things.shared.uWisp.value)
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
  }, [still, tools, things])

  useFrame(({ camera, size, viewport }, delta) => {
    const { root, world, iris, shared, eye } = things
    const s = state.current
    const u = ride.u
    root.visible = still ? u < 0.5 : u < 1.7
    if (!root.visible) return
    const dt = Math.min(delta, 0.05)
    s.age = still ? 20 : s.age + dt
    s.idle += dt
    const narrow = ride.narrow
    const awake = !still && s.idle < 6
    shared.uTime.value = s.age
    shared.uBorn.value = ease(s.age, 0.05, 2.6)

    // The eye: behind the wanderer, then over the bridge and through the monument.
    const go = still ? 0 : MathUtils.clamp((u - 0.02) / 1.08, 0, 1)
    const run = go * go * (1.6 - 0.6 * go)
    s.lean.x = MathUtils.damp(s.lean.x, awake ? tools.pointer.x : 0, 1.8, dt)
    s.lean.y = MathUtils.damp(s.lean.y, awake ? tools.pointer.y : 0, 1.8, dt)
    const free = 1 - ease(go, 0, 0.35)
    const intro = still ? 0 : (1 - ease(s.age, 0, 5.5)) ** 2
    const rise = Math.sin(Math.PI * MathUtils.clamp(run * 1.25, 0, 1))
    tools.at.set(mix(0, CORE[0], run ** 1.15), 3.2 + rise * 13 + (CORE[1] - 3.2) * run ** 1.6, mix(16, CORE[2] + 6, run))
    tools.at.x += (s.lean.x * 2.3 + Math.sin(s.age * 0.13) * 0.35) * free
    tools.at.y += (s.lean.y * 0.75 + Math.sin(s.age * 0.19) * 0.1 + intro * 1.4) * free
    tools.at.z += intro * 5
    tools.look.set(mix(narrow ? 30 : 8, CORE[0], ease(go, 0, 0.5)), mix(narrow ? -36 : 3, CORE[1], ease(go, 0, 0.55)), CORE[2] - 60)
    eye.position.copy(tools.at)
    eye.lookAt(tools.look)
    eye.rotateZ(-s.lean.x * 0.012 * free + Math.sin(go * Math.PI * 2) * 0.09)
    eye.updateMatrixWorld()
    shared.uEye.value.copy(tools.at)
    camera.updateMatrixWorld()
    root.matrix.multiplyMatrices(camera.matrixWorld, tools.back.copy(eye.matrixWorld).invert())
    root.matrixWorldNeedsUpdate = true
    shared.uPixel.value = size.height * viewport.dpr

    // The light goes where the mouse points, some way into the city. Alone it wanders.
    const lens = camera as PerspectiveCamera
    if (awake) {
      const tall = Math.tan(MathUtils.degToRad(lens.fov / 2))
      tools.way.set(tools.pointer.x * tall * lens.aspect, tools.pointer.y * tall, -1).applyQuaternion(eye.quaternion)
      const far = mix(46, 92, MathUtils.clamp(tools.pointer.y + 0.5, 0, 1))
      tools.goal.copy(tools.way).multiplyScalar(far).add(tools.at)
      tools.goal.y = Math.max(tools.goal.y, -6)
    } else tools.goal.set(Math.sin(s.age * 0.31) * 44 + 8, 7 + Math.sin(s.age * 0.47) * 7, -74 + Math.cos(s.age * 0.23) * 22)
    const wisp = shared.uWisp.value
    const pace = still ? 1 : 1 - Math.exp(-(awake ? 5 : 1.2) * dt)
    wisp.lerp(tools.goal, pace)
    if (s.down) s.held += dt
    const drawn = s.down ? Math.min(s.held / 1.5, 1) : 0
    shared.uDraw.value = MathUtils.damp(shared.uDraw.value, drawn, s.down ? 5 : 9, dt)
    shared.uWispOn.value = ease(s.age, 1.8, 3.6) * (1 - ease(go, 0.05, 0.35)) * (1 + shared.uDraw.value * 1.6 + s.flare * 0.6)
    s.flare = MathUtils.damp(s.flare, 0, 1.9, dt)
    s.scare = MathUtils.damp(s.scare, 0, 0.5, dt)
    s.gust = MathUtils.damp(s.gust, s.flare * 0.6 + Math.min(Math.abs(s.lean.x - tools.pointer.x) * 0.4, 0.4) * (awake ? 1 : 0), 2.4, dt)
    shared.uGust.value = s.gust + Math.sin(s.age * 0.7) * 0.1
    shared.uScare.value = s.scare
    // The fire breathes in before it breaks out.
    shared.uFire.value = (0.94 + 0.06 * Math.sin(s.age * 0.8)) * ease(s.age, 0.4, 4) * (1 - shared.uDraw.value * 0.5) + s.flare * 0.45
    if (s.wave) s.wave += dt * (70 + s.power * 45)
    if (s.wave > 1400) s.wave = 0
    shared.uWave.value = s.wave

    const inside = still ? 0 : ease(u, 0.86, 1.06)
    const out = still ? 0 : ease(u, 1.1, 1.66)
    world.visible = inside < 1
    iris.visible = inside > 0
    iris.material.uniforms.uIn.value = inside
    iris.material.uniforms.uOut.value = out
    iris.material.uniforms.uWide.value = size.width / size.height
  }, -0.5)

  return <primitive object={things.root} />
}
