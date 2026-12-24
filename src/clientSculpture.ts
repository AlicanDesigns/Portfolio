import {
  Color, DirectionalLight, DynamicDrawUsage, Group, HemisphereLight, IcosahedronGeometry, InstancedMesh, MathUtils, Mesh, MeshPhysicalMaterial,
  NeutralToneMapping, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Ray, Scene, ShadowMaterial, Vector2, Vector3, Raycaster, WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

// The sculpture on the clients page: 6,000 glossy beads that fly from one form to the
// next. tools/client-shapes.ts makes the forms. Every form also has its own way to live.

const COUNT = 6000
/** Time for one change of form, in seconds. */
const FLIGHT = 1.5

type Form = {
  palette: string[]
  /** Height of the floor under it. */
  floor: number
  /** Size of a bead, turn at rest, and how far it sways (0 = it keeps turning). */
  bead: number
  turn: number
  sway: number
  /** Moves bead `p` at time `t`. It may also return a size or a brightness. */
  live?: (p: Vector3, t: number, c: number) => { size?: number; light?: number } | void
}

const answer: { size?: number; light?: number } = {}

const FORMS: Form[] = [
  // HCLTech: signals run along an endless loop.
  {
    palette: ['#5b1fe0', '#7a3cff', '#2f6bff', '#18b7f5', '#2f6bff', '#7a3cff', '#5b1fe0'],
    floor: -1.5, bead: 0.0315, turn: 0.4, sway: 0,
    live: (_p, t, c) => {
      const wave = Math.max(0, Math.cos((c * 3 - t * 0.55) * Math.PI * 2)) ** 6
      answer.size = 0.82 + wave * 0.55
      answer.light = 1 + wave * 0.7
      return answer
    },
  },
  // Gap: a pair of jeans, taking a walk.
  {
    palette: ['#24407f', '#ff8a2b', '#1a2f63', '#8fb0e6'],
    floor: -1.47, bead: 0.0205, turn: 0.2, sway: 0.42,
    live: (p, t) => {
      const down = MathUtils.clamp((0.55 - p.y) / 0.9, 0, 1)
      const a = Math.sin(t * 2.4) * 0.3 * down * Math.sign(p.x || 1)
      const y = p.y - 0.6
      p.z += Math.sin(a) * -y
      p.y = 0.6 + y * Math.cos(a) + Math.abs(Math.cos(t * 2.4)) * 0.05
    },
  },
  // Portland General Electric: the current rises through a bulb.
  {
    palette: ['#ffc526', '#8d99a8', '#3a4350'],
    floor: -1.46, bead: 0.0245, turn: 0, sway: 0,
    live: (p, t, c) => {
      if (c > 0.5) return
      const wave = Math.max(0, Math.cos(p.y * 2.6 - t * 3.2)) ** 4
      const swell = 1 + wave * 0.045
      p.x *= swell
      p.z *= swell
      answer.size = 0.92 + wave * 0.25
      answer.light = 0.92 + wave * 0.75
      return answer
    },
  },
  // Norfolk Southern: a locomotive at speed.
  {
    palette: ['#15171c', '#2a2e36', '#8c929c', '#f4f4f1', '#4d6fa8', '#fff3c4', '#8a6a4c'],
    floor: -0.54, bead: 0.0232, turn: -0.62, sway: 0.28,
    live: (p, t) => {
      if (p.y < -0.445) p.x = MathUtils.euclideanModulo(p.x - t * 1.5 + 2.6, 5.2) - 2.6
      else p.y += Math.sin(t * 9 + p.x * 2) * 0.006
      answer.size = p.y < -0.445 ? MathUtils.clamp((2.6 - Math.abs(p.x)) * 2.5, 0, 1) : 1
      answer.light = 1
      return answer
    },
  },
  // apoBank: a heart that beats.
  {
    palette: ['#b3123e', '#ff5a52'],
    floor: -1.5, bead: 0.0222, turn: 0.25, sway: 0.5,
    live: (p, t) => {
      const beat = (t * 1.05) % 1
      const pulse = Math.exp(-(((beat - 0.12) / 0.06) ** 2)) + 0.6 * Math.exp(-(((beat - 0.34) / 0.07) ** 2))
      p.multiplyScalar(1 + pulse * 0.085)
      answer.size = 1 + pulse * 0.08
      answer.light = 1 + pulse * 0.2
      return answer
    },
  },
  // George Brown College: a graduation cap. The tassel swings.
  {
    palette: ['#1d3f9c', '#ffab1f', '#16307a'],
    floor: -1.2, bead: 0.0275, turn: -0.5, sway: 0.4,
    live: (p, t) => {
      if (p.x > 0.8 && p.z > 0.8 && p.y < 0.5) {
        const d = 0.55 - p.y
        p.x += Math.sin(t * 2.1) * 0.26 * d
        p.z += Math.cos(t * 1.7) * 0.2 * d
      } else p.y += Math.sin(t * 1.2) * 0.04
    },
  },
]

export type Mood = { time: number; dt: number; form: number; come: number; go: number; width: number; height: number; mouse: [number, number] | null; still: boolean }

export async function createSculpture(canvas: HTMLCanvasElement, light: boolean) {
  const data = new Int16Array(await (await fetch(`${import.meta.env.BASE_URL}work/clients/shapes.bin`)).arrayBuffer())

  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true })
  renderer.toneMapping = NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap
  const scene = new Scene()
  const room = new PMREMGenerator(renderer)
  scene.environment = room.fromScene(new RoomEnvironment(), 0.03).texture
  scene.environmentIntensity = 0.55
  room.dispose()

  const camera = new PerspectiveCamera(26, 1, 1, 40)
  const sun = new DirectionalLight('#fff6ea', 3)
  sun.position.set(3.2, 7, 4.2)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(light ? 1024 : 2048)
  sun.shadow.radius = 5
  sun.shadow.bias = -0.0006
  Object.assign(sun.shadow.camera, { left: -3.4, right: 3.4, top: 3.4, bottom: -3.4, near: 1, far: 16 })
  scene.add(sun, new HemisphereLight('#ffffff', '#cfc8ff', 0.5))

  const floor = new Mesh(new PlaneGeometry(40, 40), new ShadowMaterial({ color: '#1b1a3a', opacity: 0.2 }))
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -1.62
  floor.receiveShadow = true
  scene.add(floor)

  const beads = new InstancedMesh(new IcosahedronGeometry(1, 2), new MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.25 }), COUNT)
  beads.instanceMatrix.setUsage(DynamicDrawUsage)
  beads.castShadow = beads.receiveShadow = true
  beads.frustumCulled = false
  const group = new Group().add(beads)
  scene.add(group)

  // Colours of every bead in every form.
  const tints = FORMS.map((form, f) => {
    const palette = form.palette.map((c) => new Color(c))
    const smooth = f === 0 || f === 4
    const list = new Float32Array(COUNT * 3)
    const mix = new Color()
    for (let i = 0; i < COUNT; i++) {
      const c = data[(f * COUNT + i) * 4 + 3] / 1000
      if (smooth) {
        const k = MathUtils.clamp(c, 0, 0.9999) * (palette.length - 1)
        mix.lerpColors(palette[Math.floor(k)], palette[Math.floor(k) + 1], k % 1)
      } else mix.copy(palette[Math.round(c)])
      mix.toArray(list, i * 3)
    }
    return list
  })
  beads.setColorAt(0, new Color())

  const luck = Float32Array.from({ length: COUNT * 2 }, Math.random)
  const now = new Float32Array(COUNT * 3)
  const from = new Float32Array(COUNT * 3)
  const shade = new Float32Array(COUNT * 3)
  const shadeFrom = new Float32Array(COUNT * 3)
  let form = -1
  let since = 99
  let [turn, spin, bead] = [0, 0, 0.03]
  let push = 0
  let ground = FORMS[0].floor
  const p = new Vector3()
  const pointer = new Vector2()
  const ray = new Ray()
  const caster = new Raycaster()
  const lean = new Vector2()

  function render(mood: Mood) {
    const { time, dt, width, height, still } = mood
    const ratio = Math.min(devicePixelRatio, light ? 2 : 1.5)
    if (canvas.width !== Math.floor(width * ratio) || canvas.height !== Math.floor(height * ratio)) {
      renderer.setPixelRatio(ratio)
      renderer.setSize(width, height, false)
    }
    const tall = width < height
    camera.aspect = width / height
    // On an upright phone the sculpture sits higher, above the logos.
    const far = tall ? Math.max(8.6, 4 / (2 * Math.tan(MathUtils.degToRad(13)) * camera.aspect)) : 8.8
    camera.position.set(0, 1.5, far)
    camera.lookAt(0, tall ? -0.95 : -0.12, 0)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()

    if (mood.form !== form) {
      const first = form < 0
      form = mood.form
      since = first || still ? 99 : 0
      from.set(now)
      shadeFrom.set(shade)
      if (first) turn = FORMS[form].turn
    }
    since += dt
    const live = FORMS[form]
    const soft = still ? 1 : 1 - Math.exp(-3 * dt)
    // Forms without a front keep turning. When one with a front comes, it takes the short way round.
    if (!live.sway) spin += dt * 0.35 * (still ? 0 : 1)
    else spin += (Math.round(spin / (Math.PI * 2)) * Math.PI * 2 - spin) * soft
    turn += (live.turn + Math.sin(time * 0.45) * live.sway * (still ? 0 : 1) - turn) * soft
    bead += (live.bead - bead) * soft
    ground += (live.floor - ground) * soft
    floor.position.y = ground
    lean.x += ((mood.mouse ? mood.mouse[0] : 0) - lean.x) * soft
    lean.y += ((mood.mouse ? mood.mouse[1] : 0) - lean.y) * soft
    group.rotation.set(-lean.y * 0.16, turn + spin + lean.x * 0.35, 0)
    group.updateMatrixWorld()

    // Beads move out of the way of the mouse.
    push += ((mood.mouse && !still ? 1 : 0) - push) * soft
    if (mood.mouse) pointer.set(mood.mouse[0], mood.mouse[1])
    caster.setFromCamera(pointer, camera)
    ray.copy(caster.ray).applyMatrix4(group.matrixWorld.clone().invert())
    const { origin: o, direction: d } = ray

    const arrive = 1 - (1 - mood.come) ** 3
    const leave = mood.go * mood.go * (3 - 2 * mood.go)
    const matrices = beads.instanceMatrix.array
    const colours = beads.instanceColor!.array
    const base = form * COUNT * 4
    const tint = tints[form]
    for (let i = 0; i < COUNT; i++) {
      const [i3, i4] = [i * 3, base + i * 4]
      const [a, b] = [luck[i * 2], luck[i * 2 + 1]]
      p.set(data[i4] / 8000, data[i4 + 1] / 8000, data[i4 + 2] / 8000)
      let [size, glow] = [1, 1]
      const more = live.live?.(p, time, data[i4 + 3] / 1000)
      if (more) [size, glow] = [more.size ?? 1, more.light ?? 1]
      let k = 1
      if (since < FLIGHT) {
        // The change runs through the form from the top down, and swirls on its way.
        k = MathUtils.clamp((since / FLIGHT - (i / COUNT) * 0.32 - a * 0.1) / 0.58, 0, 1)
        k = k * k * k * (k * (k * 6 - 15) + 10)
        const x = from[i3] + (p.x - from[i3]) * k, y = from[i3 + 1] + (p.y - from[i3 + 1]) * k, z = from[i3 + 2] + (p.z - from[i3 + 2]) * k
        const arc = 4 * k * (1 - k)
        const wide = 1 + arc * (0.18 + b * 0.5)
        const w = arc * (0.7 + a * 0.5)
        const [c, s] = [Math.cos(w), Math.sin(w)]
        p.set((x * c - z * s) * wide, y + arc * (a - 0.5) * 0.7, (x * s + z * c) * wide)
        size = 1 + (size - 1) * k
        glow = 1 + (glow - 1) * k
      }
      now[i3] = p.x
      now[i3 + 1] = p.y
      now[i3 + 2] = p.z

      if (push > 0.01) {
        const along = (p.x - o.x) * d.x + (p.y - o.y) * d.y + (p.z - o.z) * d.z
        const x = p.x - o.x - d.x * along, y = p.y - o.y - d.y * along, z = p.z - o.z - d.z * along
        const off = Math.hypot(x, y, z)
        if (off < 0.42) {
          const f = (push * (1 - off / 0.42) ** 2 * 0.3) / (off + 0.02)
          p.x += x * f
          p.y += y * f
          p.z += z * f
        }
      }
      if (arrive < 1) p.multiplyScalar(1 + (1 - arrive) * (1.5 + a * 5))
      if (leave > 0) p.multiplyScalar(1 - leave * 0.94)

      const r = bead * size * 1.13
      const m = i * 16
      matrices[m] = matrices[m + 5] = matrices[m + 10] = r
      matrices[m + 12] = p.x
      matrices[m + 13] = p.y
      matrices[m + 14] = p.z
      for (let j = 0; j < 3; j++) {
        shade[i3 + j] = shadeFrom[i3 + j] + (tint[i3 + j] - shadeFrom[i3 + j]) * k
        colours[i3 + j] = shade[i3 + j] * glow
      }
    }
    beads.instanceMatrix.needsUpdate = true
    beads.instanceColor!.needsUpdate = true
    renderer.render(scene, camera)
  }

  return { render, dispose: () => renderer.dispose() }
}
