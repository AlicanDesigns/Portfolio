import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { BufferGeometry, Euler, Group, MathUtils, Mesh, Quaternion, ShaderMaterial, Vector3 } from 'three'
import { play } from '../sound'
import { AMBER, arc, ball, clamp01, CORAL, LIME, makeMaterials, makeShadow, MINT, PAPER, PINK, plate, SKY, solid, VIOLET, type Flat } from './parts'
import { ride } from './ride'
import { Glow } from './screens'

// The hero: one interface, pulled apart in mid-air. Three sheets of glass carry solid
// switches, charts and buttons. A cursor wanders over them, or follows the visitor's,
// and what it touches rises and responds. A click presses everything together and lets
// it spring open. Scrolling sends the three sheets ahead, where they become the phones
// of the first project (see Blueprint).

const CENTER = new Vector3(3.4, -0.1, 0)
const PHONE_CENTER = new Vector3(0, 2.2, 0)
/** How the sheets lie: tilted back, and turned on the table. */
const POSE = new Euler(-0.93, 0, 0.62)
const SIZE = 0.8
const OPEN = 2.15
const PRESSED = 0.55

/** What Blueprint and the parts need to know, updated once per frame. */
const state = {
  place: CENTER.clone(),
  scale: 1,
  turn: new Quaternion(),
  up: new Vector3(),
  gap: PRESSED,
  speed: 0,
  age: 0,
  idle: 99,
  pressed: -99,
  clicks: 0,
  /** Where the cursor points: on which sheet, and where on it. */
  hot: { sheet: 2, x: 0, y: 0 },
  sheets: [] as (Group | null)[],
}

/** Where a sheet is in the hero. Returns its size. */
export function heroPose(index: number, at: Vector3, turn: Quaternion) {
  at.copy(state.place).addScaledVector(state.up, (index - 1) * state.gap * state.scale * SIZE)
  at.addScaledVector(state.up, Math.sin(state.age * 0.7 + index * 1.4) * 0.05 * state.scale)
  turn.copy(state.turn)
  return state.scale * SIZE
}

// --- The parts on the sheets ----------------------------------------------

type Move = 'spin' | 'bar' | 'toggle' | 'slide' | 'bob'
type Part = { geometry: BufferGeometry; at: [number, number, number]; move?: Move; seed?: number }
type Piece = { at: Flat; size: Flat; round: number; parts: Part[] }

const TAU = Math.PI * 2
const text = (w: number, x: number, z: number, h = 0.15, y = 0): Part => ({ geometry: plate(w, h, h / 2, 0.07, PAPER, PAPER, 0.03), at: [x, y, z] })
const single = (x: number, y: number, w: number, h: number, round: number, depth: number, top: string, bottom: string, ...more: Part[]): Piece => ({
  at: [x, y],
  size: [w, h],
  round,
  parts: [{ geometry: plate(w, h, round, depth, top, bottom), at: [0, 0, 0] }, ...more],
})
/** The columns of the chart: height, and two colours. */
const COLUMNS: [number, string, string][] = [
  [0.7, VIOLET, '#4a1fd0'],
  [1.15, SKY, '#0064e0'],
  [0.9, MINT, '#009c8a'],
  [1.65, AMBER, '#ff6a00'],
  [2.2, CORAL, PINK],
]

function makeSheet(index: number): Piece[] {
  if (index === 0)
    // Music: a cover with a record, a sound wave and the controls.
    return [
      single(0, 1.72, 2.95, 3.05, 0.34, 0.26, AMBER, CORAL,
        { geometry: plate(2.2, 2.2, 1.1, 0.16, '#26104f', '#160834', 0.05), at: [0, 0, 0.3], move: 'spin' },
        { geometry: arc(0.78, 0.035, 0.4, 1.5, PINK), at: [0, 0, 0.46], move: 'spin' },
        { geometry: arc(0.6, 0.035, 2.8, 1.9, SKY), at: [0, 0, 0.46], move: 'spin' },
        { geometry: plate(0.74, 0.74, 0.37, 0.12, PINK, VIOLET, 0.05), at: [0, 0, 0.42] }),
      ...Array.from({ length: 11 }, (_, i): Piece => ({
        at: [-1.3 + i * 0.26, -0.75],
        size: [0.15, 0.7],
        round: 0.07,
        parts: [{ geometry: plate(0.15, 0.4 + 0.5 * Math.abs(Math.sin(i * 1.7 + 0.6)), 0.075, 0.16, i < 6 ? AMBER : PAPER, i < 6 ? CORAL : '#b9b2e6', 0.06), at: [0, 0, 0], move: 'bob', seed: i }],
      })),
      single(0, -2.35, 1.35, 1.35, 0.675, 0.36, CORAL, PINK, { geometry: solid([[-0.14, -0.22], [0.25, 0], [-0.14, 0.22]], 0.08, 0.14, 0.05, PAPER), at: [0, 0, 0.36] }),
      single(-1.2, -2.35, 0.66, 0.66, 0.33, 0.24, VIOLET, '#4a1fd0'),
      single(1.2, -2.35, 0.66, 0.66, 0.33, 0.24, VIOLET, '#4a1fd0'),
    ]
  if (index === 1)
    // Numbers: a ring, and a chart that stands on the glass.
    return [
      {
        at: [-0.62, 2.35],
        size: [1.9, 1.9],
        round: 0.95,
        parts: [
          { geometry: arc(0.68, 0.2, 0.25, TAU * 0.4, MINT, SKY), at: [0, 0, 0.24], move: 'spin' },
          { geometry: arc(0.68, 0.2, 0.25 + TAU * 0.47, TAU * 0.22, AMBER, CORAL), at: [0, 0, 0.24], move: 'spin' },
          { geometry: arc(0.68, 0.2, 0.25 + TAU * 0.76, TAU * 0.17, PINK), at: [0, 0, 0.24], move: 'spin' },
        ],
      },
      single(1.05, 2.72, 0.95, 0.42, 0.21, 0.18, LIME, MINT),
      single(1.05, 2.02, 0.95, 0.42, 0.21, 0.18, SKY, VIOLET),
      ...COLUMNS.map(([tall, top, bottom], i): Piece => ({
        at: [-1.22 + i * 0.61, 0.12],
        size: [0.46, 0.7],
        round: 0.14,
        parts: [{ geometry: plate(0.46, 0.7, 0.14, tall, top, bottom, 0.07), at: [0, 0, 0], move: 'bar', seed: i }],
      })),
      single(-0.76, -1.5, 1.4, 1.25, 0.26, 0.24, SKY, '#1746ff', text(0.8, -0.1, 0.24, 0.14, 0.2), text(0.5, -0.25, 0.24, 0.12, -0.08)),
      single(0.76, -1.5, 1.4, 1.25, 0.26, 0.24, LIME, MINT, { geometry: ball(0.3, PAPER), at: [0, 0, 0.42] }),
      single(0, -2.95, 2.9, 0.72, 0.36, 0.28, MINT, '#00a3a3', text(1.1, 0, 0.28)),
    ]
  // Controls: a switch, a slider, four tiles and the big button.
  return [
    single(-0.42, 2.6, 2.05, 1.05, 0.525, 0.3, LIME, MINT, { geometry: ball(0.42, PAPER), at: [0.48, 0, 0.4], move: 'toggle' }),
    single(1.18, 2.6, 0.72, 1.05, 0.3, 0.24, VIOLET, PINK),
    {
      at: [0, 1.28],
      size: [2.9, 0.3],
      round: 0.15,
      parts: [
        { geometry: plate(2.9, 0.26, 0.13, 0.16, '#4030a8', '#2c1e86', 0.06), at: [0, 0, 0] },
        { geometry: ball(0.36, AMBER, CORAL), at: [0.4, 0, 0.32], move: 'slide' },
      ],
    },
    single(-0.76, -0.02, 1.4, 1.3, 0.3, 0.28, PINK, CORAL, { geometry: ball(0.34, AMBER, '#ff6a00'), at: [0, 0, 0.5] }),
    single(0.76, -0.02, 1.4, 1.3, 0.3, 0.28, SKY, '#1746ff', { geometry: arc(0.28, 0.1, 0, TAU, PAPER), at: [0, 0, 0.36] }),
    single(-0.76, -1.5, 1.4, 1.3, 0.3, 0.28, VIOLET, '#4a1fd0', { geometry: plate(0.7, 0.2, 0.1, 0.18, PAPER, PAPER, 0.06), at: [0, 0, 0.28] }, { geometry: plate(0.2, 0.7, 0.1, 0.18, PAPER, PAPER, 0.06), at: [0, 0, 0.28] }),
    single(0.76, -1.5, 1.4, 1.3, 0.3, 0.28, AMBER, '#ff6a00', { geometry: plate(0.52, 0.52, 0.12, 0.4, PINK, VIOLET, 0.1), at: [0, 0, 0.28] }),
    single(0, -2.95, 2.9, 0.78, 0.39, 0.32, CORAL, PINK, text(1.2, 0, 0.32, 0.17)),
  ]
}

const GLASS_TINT: [string, string][] = [
  ['#2a1468', '#170a40'],
  ['#1b2f9e', '#1a1262'],
  ['#5a2ac8', '#26127a'],
]
/** The front of the glass. The parts stand on it. */
const FRONT = 0.075

let shared: ReturnType<typeof makeMaterials> | null = null

/** One sheet of glass with its parts. Sized like the finished phone: 3.5 by 7.35. */
export function Sheet({ index, leave, still }: { index: number; leave: () => number; still: boolean }) {
  const gl = useThree((three) => three.gl)
  const { root, pieces } = useMemo(() => {
    const { parts: material, glass } = (shared ??= makeMaterials(gl))
    const root = new Group()
    const [top, bottom] = GLASS_TINT[index]
    const body = new Mesh(plate(3.5, 7.35, 0.5, 0.15, top, bottom, 0.05), glass)
    body.position.z = -0.075
    body.renderOrder = 10 + index * 10
    root.add(body)
    const pieces = makeSheet(index).map((piece, i) => {
      const group = new Group()
      group.position.set(piece.at[0], piece.at[1], FRONT)
      const shadow = makeShadow(piece.size[0], piece.size[1], piece.round)
      shadow.position.set(piece.at[0], piece.at[1], FRONT + 0.006)
      shadow.renderOrder = 11 + index * 10
      const meshes = piece.parts.map((part) => {
        const mesh = new Mesh(part.geometry, material)
        mesh.position.set(...part.at)
        group.add(mesh)
        return mesh
      })
      root.add(shadow, group)
      return { ...piece, group, shadow, meshes, lift: 0, speed: 0, delay: 0.35 + index * 0.16 + i * 0.045 }
    })
    return { root, pieces }
  }, [gl, index])

  useEffect(() => {
    state.sheets[index] = root
    return () => void (state.sheets[index] = null)
  }, [index, root])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.033)
    const t = state.age
    const gone = leave()
    if (gone >= 1) return
    const here = state.hot.sheet === index && ride.u < 0.1
    const since = t - state.pressed
    for (const p of pieces) {
      const away = Math.hypot(p.at[0] - state.hot.x, p.at[1] - state.hot.y)
      const near = here ? Math.exp(-(away ** 2) / 0.9) : 0
      // A click runs through the parts as a wave.
      const wave = Math.exp(-(((since - 0.3 - (3.7 - p.at[1]) * 0.07) / 0.09) ** 2))
      p.speed += ((near * 0.55 + wave * 0.9 - p.lift) * 150 - p.speed * 13) * dt
      p.lift += p.speed * dt
      const grown = still ? 1 : clamp01((t - p.delay) / 0.7)
      // Slightly too far, then back: each part pops into place.
      const pop = 1 + 2.2 * (grown - 1) ** 3 + 1.2 * (grown - 1) ** 2
      const size = Math.max(pop * (1 - gone), 0.0001)
      const lift = Math.max(p.lift, -0.05)
      p.group.position.z = FRONT + 0.05 + lift
      p.group.scale.setScalar(size)
      p.shadow.position.x = p.at[0] + 0.06 + lift * 0.16
      p.shadow.position.y = p.at[1] - 0.1 - lift * 0.3
      const shade = (p.shadow.material as ShaderMaterial).uniforms
      shade.uLift.value = Math.max(lift, 0)
      shade.uShow.value = clamp01(size)
      p.parts.forEach(({ at, move, seed = 0 }, i) => {
        const mesh = p.meshes[i]
        if (i > 0) mesh.position.z = at[2] + Math.max(lift, 0) * 0.35
        if (move === 'spin') mesh.rotation.z = -t * 0.5
        if (move === 'bob') mesh.scale.y = 0.8 + 0.35 * Math.sin(t * 3 + seed * 1.1)
        if (move === 'bar') mesh.scale.z = MathUtils.damp(mesh.scale.z, 0.72 + 0.28 * Math.sin(t * 0.7 + seed * 1.3 + state.clicks * 2.1) + near * 0.25, 5, dt)
        if (move === 'toggle') {
          const on = (Math.floor(t / 3.4) + state.clicks) % 2 === 0
          mesh.position.x = MathUtils.damp(mesh.position.x, on ? 0.48 : -0.48, 9, dt)
        }
        if (move === 'slide') {
          const held = here && away < 1.7 && Math.abs(state.hot.y - p.at[1]) < 0.6
          mesh.position.x = MathUtils.damp(mesh.position.x, held ? MathUtils.clamp(state.hot.x, -1.1, 1.1) : 0.75 * Math.sin(t * 0.6 + state.clicks), 7, dt)
        }
      })
    }
  })
  return <primitive object={root} />
}

// --- Around the sheets ------------------------------------------------------

/** A cursor by itself presses its way over the top sheet: [x, y] on the glass. */
const TOUR: Flat[] = [[0.1, 2.55], [0.6, 1.25], [-0.7, 0], [0.8, -1.45], [0.3, -2.9], [-0.8, -1.5], [0.7, 0.1], [-0.6, 1.3]]
const LOOSE: { at: [number, number, number]; make: () => BufferGeometry[]; turn: number }[] = [
  { at: [-3.55, 2.35, -0.6], make: () => [plate(1.5, 0.46, 0.18, 0.46, SKY, VIOLET, 0.12), plate(0.46, 1.5, 0.18, 0.46, SKY, VIOLET, 0.12)], turn: 0.3 },
  { at: [3.35, 2.75, -1.6], make: () => [arc(0.52, 0.2, 0, TAU, AMBER, PINK)], turn: 0.4 },
  { at: [3.5, -2.55, 0.9], make: () => [ball(0.36, MINT, SKY)], turn: 0 },
  { at: [-2.9, -1.9, -2.2], make: () => [ball(0.3, CORAL, PINK)], turn: 0 },
]

export function Hero({ still }: { still: boolean }) {
  const { gl, camera } = useThree()
  const { root, cursor, loose } = useMemo(() => {
    const { parts: material } = (shared ??= makeMaterials(gl))
    const root = new Group()
    // The classic pointer, its tip at zero.
    const cursor = new Group()
    cursor.add(new Mesh(solid([[0.07, -0.17], [0.28, -0.78], [0.4, -0.46], [0.72, -0.34]], 0.07, 0.2, 0.06, '#ffffff', '#cfc8ff'), material))
    root.add(cursor)
    const loose = LOOSE.map(({ make }) => {
      const group = new Group()
      for (const geometry of make()) group.add(new Mesh(geometry, material))
      root.add(group)
      return group
    })
    return { root, cursor, loose }
  }, [gl])
  const tools = useMemo(() => ({ from: new Vector3(), to: new Vector3(), at: new Vector3(), turn: new Quaternion(), lean: new Euler(), x: 0, y: 0, spot: new Vector3() }), [])

  useEffect(() => {
    if (still) return
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') state.idle = 0
    }
    const onClick = (event: MouseEvent) => {
      if (ride.u > 0.05 || location.hash.startsWith('#work/') || (event.target as Element).closest?.('a, button, dialog')) return
      state.pressed = state.age
      state.clicks++
      play('pop')
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('click', onClick)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('click', onClick)
    }
  }, [still])

  const started = useRef(false)
  useFrame(({ pointer, size }, delta) => {
    root.visible = ride.u < 0.6
    if (ride.u > 2.2) return
    const dt = Math.min(delta, 0.033)
    if (still) state.age = 4
    else state.age += dt
    state.idle += dt

    // Beside the text, or above it on upright screens.
    const narrow = size.width < size.height
    const half = (4.556 * size.width) / size.height
    state.place.copy(narrow ? PHONE_CENTER : CENTER)
    if (!narrow) state.place.x = MathUtils.clamp(half * 0.42, 2, CENTER.x)
    state.scale = narrow ? 0.7 : MathUtils.clamp((half - state.place.x) / 5, 0.5, 1)

    const calm = still || state.idle > 4
    tools.x = MathUtils.damp(tools.x, calm ? 0 : pointer.x, 3, dt)
    tools.y = MathUtils.damp(tools.y, calm ? 0 : pointer.y, 3, dt)
    tools.lean.set(POSE.x - tools.y * 0.16, tools.x * 0.16, POSE.z + tools.x * 0.14 + (still ? 0 : Math.sin(state.age * 0.35) * 0.05))
    state.turn.setFromEuler(tools.lean)
    state.up.set(0, 0, 1).applyQuaternion(state.turn)

    // The sheets hang on a spring.
    const wanted = state.age < 0.9 || state.age - state.pressed < 0.24 ? PRESSED : OPEN
    if (still) state.gap = OPEN
    else {
      state.speed += ((wanted - state.gap) * 75 - state.speed * 9.5) * dt
      state.gap += state.speed * dt
    }

    // Where the mouse points: the uppermost sheet below it.
    let found = false
    if (!calm)
      for (let i = 2; i >= 0 && !found; i--) {
        const sheet = state.sheets[i]
        if (!sheet) continue
        sheet.worldToLocal(tools.from.copy(camera.position))
        sheet.worldToLocal(tools.to.set(pointer.x, pointer.y, 0.5).unproject(camera))
        tools.to.sub(tools.from)
        const p = tools.from.addScaledVector(tools.to, (0.3 - tools.from.z) / tools.to.z)
        if (Math.abs(p.x) > 1.85 || Math.abs(p.y) > 3.8) continue
        found = true
        state.hot.sheet = i
        state.hot.x = p.x
        state.hot.y = p.y
      }
    if (!found) {
      const step = still ? 2 : state.age / 1.5
      const [ax, ay] = TOUR[Math.floor(step) % TOUR.length]
      const [bx, by] = TOUR[(Math.floor(step) + 1) % TOUR.length]
      const k = MathUtils.smootherstep(step % 1, 0.45, 1)
      state.hot.sheet = 2
      state.hot.x = MathUtils.lerp(ax, bx, k)
      state.hot.y = MathUtils.lerp(ay, by, k)
    }

    if (!root.visible) return
    const s = heroPose(state.hot.sheet, tools.at, tools.turn)
    const press = state.age - state.pressed
    tools.spot.set(state.hot.x, state.hot.y, 1.45 - 0.5 * Math.exp(-((press / 0.12) ** 2))).multiplyScalar(s).applyQuaternion(tools.turn).add(tools.at)
    if (started.current) cursor.position.lerp(tools.spot, 1 - Math.exp(-14 * dt))
    else cursor.position.copy(tools.spot)
    started.current = true
    // It faces the visitor, whatever the sheets do, so it always reads as a pointer.
    cursor.rotation.set(-0.35 - tools.y * 0.2, 0.4 + tools.x * 0.3, 0.12)
    const come = still ? 1 : MathUtils.smootherstep(state.age, 1, 1.8)
    const gone = MathUtils.smoothstep(ride.u, 0.03, 0.14)
    cursor.scale.setScalar(Math.max(1.3 * s * come * (1 - gone), 0.0001))
    LOOSE.forEach(({ at, turn }, i) => {
      const group = loose[i]
      const t = state.age * 0.5 + i * 2
      group.position.set(at[0], at[1] + Math.sin(t) * 0.14, at[2]).multiplyScalar(state.scale).add(state.place)
      group.rotation.set(0.4 + tools.y * 0.4, -0.5 + Math.sin(t * 0.6) * 0.5 + tools.x * 0.5, turn + Math.sin(t * 0.7) * 0.15)
      group.scale.setScalar(Math.max(state.scale * (still ? 1 : MathUtils.smootherstep(state.age, 0.5 + i * 0.15, 1.5 + i * 0.15)), 0.0001))
    })
  }, -0.5)

  return (
    <>
      <Glow at={[5.4, 0.8, -7]} size={[25, 19]} color="#5a1fff" strength={0.75} hide={[0.25, 0.6]} />
      <Glow at={[9.5, -3.6, -6]} size={[17, 14]} color="#ff2a6a" strength={0.5} hide={[0.25, 0.6]} />
      <Glow at={[0.5, 4.6, -7]} size={[15, 11]} color="#0a7bff" strength={0.42} hide={[0.25, 0.6]} />
      <primitive object={root} />
    </>
  )
}
