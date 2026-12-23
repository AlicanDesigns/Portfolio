import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, CylinderGeometry, DodecahedronGeometry, ExtrudeGeometry, Group, InstancedMesh,
  LatheGeometry, MathUtils, MeshBasicMaterial, MeshStandardMaterial, Object3D, ShaderMaterial, Shape, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector2,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { SPE, TRACK } from '../journey'
import { ride } from './ride'
import { Chapter, Float, Glow, Screen } from './screens'

// SP&E: the line lays the rail, and a six-axle diesel rolls along it, past three
// of Alican's screens. As the tip of the line passes the locomotive it scans it:
// the engine room doors turn to glass and the engine lights up green, as in the
// "Verify Repair Location" screen.

const SCALE = 0.62
const WHEEL = 0.53

type Part = 'paint' | 'black' | 'steel' | 'trim' | 'gold' | 'glass' | 'door' | 'engine' | 'lamp'

/** Builds the locomotive in metres. The front is at +x, the rail at y = 0. */
function build() {
  const parts: Record<Part, BufferGeometry[]> = { paint: [], black: [], steel: [], trim: [], gold: [], glass: [], door: [], engine: [], lamp: [] }
  const put = (part: Part, shape: BufferGeometry) => parts[part].push(shape.index ? shape.toNonIndexed() : shape)
  const box = (part: Part, w: number, h: number, d: number, x: number, y: number, z = 0) => put(part, new BoxGeometry(w, h, d).translate(x, y, z))
  const soft = (part: Part, w: number, h: number, d: number, x: number, y: number, z = 0, r = 0.05) =>
    put(part, new RoundedBoxGeometry(w, h, d, 2, r).translate(x, y, z))
  /** A bar along one axis. */
  const bar = (part: Part, axis: 'x' | 'y' | 'z', r: number, length: number, x: number, y: number, z = 0, sides = 10) => {
    const shape = new CylinderGeometry(r, r, length, sides)
    if (axis === 'x') shape.rotateZ(Math.PI / 2)
    if (axis === 'z') shape.rotateX(Math.PI / 2)
    put(part, shape.translate(x, y, z))
  }
  const outline = (points: number[][]) => new Shape(points.map(([x, y]) => new Vector2(x, y)))
  /** A cross-section (sideways, up), pulled out along the locomotive. */
  const along = (part: Part, section: number[][], x0: number, x1: number, bevel = 0.03) =>
    put(
      part,
      new ExtrudeGeometry(outline(section), { depth: x1 - x0 - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 })
        .rotateY(Math.PI / 2)
        .translate(x0 + bevel, 0, 0),
    )
  /** A side view, as wide as `depth`. */
  const across = (part: Part, side: number[][], depth: number, z = 0, bevel = 0.03) =>
    put(part, new ExtrudeGeometry(outline(side), { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 }).translate(0, 0, z - depth / 2))
  const hood = (half: number, bottom: number, top: number, cut: number) => [
    [-half, bottom], [half, bottom], [half, top - cut], [half - cut, top], [-half + cut, top], [-half, top - cut],
  ]
  const SIDES = [1, -1]

  // --- Frame and walkway
  soft('black', 21.8, 0.36, 2.86, 0, 1.6)
  for (const s of SIDES) {
    box('trim', 21.5, 0.07, 0.02, 0, 1.68, s * 1.44)
    for (let x = -10.4; x < 10.6; x += 0.8) box('black', 0.05, 0.3, 0.05, x, 1.5, s * 1.45)
  }

  // --- Radiator section, at the back
  along('paint', hood(0.95, 1.78, 4.5, 0.12), -10.3, -4.45)
  along('paint', [[-0.95, 3.72], [0.95, 3.72], [1.42, 4.16], [1.42, 4.82], [1.22, 4.98], [-1.22, 4.98], [-1.42, 4.82], [-1.42, 4.16]], -10.0, -4.9)
  for (const s of SIDES) {
    box('black', 4.7, 0.52, 0.03, -7.45, 4.49, s * 1.45)
    for (let i = 0; i < 52; i++) box('steel', 0.022, 0.5, 0.04, -9.75 + i * 0.09, 4.49, s * 1.47)
    for (let i = 0; i < 4; i++) box('paint', 0.07, 0.56, 0.07, -9.8 + i * 1.57, 4.49, s * 1.47)
    // Air intake, with slats
    box('black', 2.3, 1.2, 0.03, -8.7, 2.75, s * 0.975)
    for (let i = 0; i < 13; i++) put('paint', new BoxGeometry(2.3, 0.022, 0.09).rotateX(s * 0.6).translate(-8.7, 2.2 + i * 0.092, s * 1.0))
    // Doors
    for (let i = 0; i < 3; i++) {
      const x = -6.95 + i * 0.86
      soft('paint', 0.8, 1.7, 0.05, x, 2.82, s * 0.985, 0.02)
      box('steel', 0.04, 0.16, 0.04, x + 0.31, 2.8, s * 1.025)
      for (const y of [2.2, 3.45]) box('black', 0.05, 0.1, 0.05, x - 0.38, y, s * 1.01)
    }
  }
  for (const x of [-9.0, -7.45, -5.9]) {
    put('black', new CylinderGeometry(0.7, 0.74, 0.16, 40, 1, true).translate(x, 5.06, 0))
    put('black', new CylinderGeometry(0.68, 0.68, 0.02, 40).translate(x, 5.0, 0))
    for (const r of [0.7, 0.52, 0.34, 0.17]) put('steel', new TorusGeometry(r, 0.012, 6, 36).rotateX(Math.PI / 2).translate(x, 5.15, 0))
    for (let i = 0; i < 4; i++) put('steel', new BoxGeometry(1.4, 0.014, 0.02).rotateY((i * Math.PI) / 4).translate(x, 5.15, 0))
  }

  // --- Engine room: a roof and two ends. The doors are a part of their own.
  along('paint', [[-0.95, 4.02], [0.95, 4.02], [0.95, 4.38], [0.83, 4.5], [-0.83, 4.5], [-0.95, 4.38]], -4.45, 3.05)
  box('black', 7.4, 0.12, 1.86, -0.7, 1.86)
  for (const x of [-4.38, 2.98]) box('black', 0.1, 2.3, 1.84, x, 2.95)
  for (const s of SIDES) {
    for (let i = 0; i < 9; i++) {
      const x = -4.0 + i * 0.825
      soft('door', 0.79, 2.04, 0.05, x, 2.98, s * 0.955, 0.02)
      box('steel', 0.04, 0.16, 0.05, x + 0.31, 2.95, s * 0.995)
      for (const y of [2.25, 3.7]) box('black', 0.05, 0.1, 0.05, x - 0.37, y, s * 0.98)
    }
    // Dynamic brake grilles, high on the side
    box('black', 2.3, 0.3, 0.04, -2.6, 4.2, s * 0.98)
    for (let i = 0; i < 24; i++) box('steel', 0.02, 0.28, 0.04, -3.7 + i * 0.096, 4.2, s * 1.0)
  }
  soft('paint', 2.7, 0.22, 1.5, -2.6, 4.6)
  soft('black', 1.15, 0.3, 0.62, 0.9, 4.68)
  soft('black', 0.95, 0.12, 0.42, 0.9, 4.88, 0, 0.03)
  for (const x of [-0.6, 2.2]) soft('paint', 0.9, 0.07, 1.1, x, 4.54, 0, 0.02)
  // The engine: a V with eight cylinders a side, a pipe on top and the alternator in front.
  soft('engine', 5.3, 0.95, 0.95, -1.35, 2.4)
  for (let i = 0; i < 8; i++) {
    for (const s of SIDES) {
      const x = -3.65 + i * 0.66
      put('engine', new CylinderGeometry(0.2, 0.22, 0.75, 16).rotateX(s * 0.42).translate(x, 3.15, s * 0.42))
      put('engine', new RoundedBoxGeometry(0.42, 0.16, 0.4, 2, 0.03).rotateX(s * 0.42).translate(x, 3.52, s * 0.58))
      put('engine', new CylinderGeometry(0.12, 0.12, 0.05, 14).rotateX(Math.PI / 2).translate(x, 2.45, s * 0.5))
    }
    bar('engine', 'y', 0.05, 0.35, -3.65 + i * 0.66, 3.55)
  }
  bar('engine', 'x', 0.15, 5.3, -1.35, 3.74, 0, 16)
  bar('engine', 'x', 0.62, 1.05, 2.1, 2.62, 0, 32)
  bar('engine', 'x', 0.48, 0.4, 1.42, 2.62, 0, 32)

  // --- Electrical cabinet
  along('paint', hood(1.05, 1.78, 4.62, 0.14), 3.05, 6.25)
  for (const s of SIDES) {
    for (let i = 0; i < 3; i++) {
      const x = 3.62 + i * 1.02
      soft('paint', 0.94, 1.75, 0.05, x, 2.86, s * 1.085, 0.02)
      box('steel', 0.04, 0.16, 0.04, x + 0.37, 2.84, s * 1.12)
    }
    box('black', 1.7, 0.42, 0.03, 4.3, 4.14, s * 1.075)
    for (let i = 0; i < 18; i++) box('steel', 0.02, 0.4, 0.04, 3.5 + i * 0.095, 4.14, s * 1.095)
  }

  // --- Cab and nose
  across('paint', [[6.28, 1.8], [6.28, 5.08], [6.48, 5.24], [8.15, 5.24], [8.42, 5.1], [8.92, 3.92], [10.1, 3.7], [10.42, 3.46], [10.56, 1.8]], 2.68, 0, 0.07)
  for (const s of SIDES) {
    for (const [x, w] of [[6.98, 0.74], [7.88, 0.82]]) {
      soft('black', w + 0.12, 1.0, 0.05, x, 4.34, s * 1.42, 0.02)
      soft('glass', w, 0.86, 0.05, x, 4.34, s * 1.435, 0.02)
    }
    box('paint', 1.9, 0.05, 0.2, 7.4, 4.92, s * 1.5)
    bar('steel', 'y', 0.02, 1.5, 6.4, 3.0, s * 1.46, 6)
    // Mirror
    box('black', 0.04, 0.34, 0.18, 8.5, 4.3, s * 1.62)
    // Windscreen, leaning back
    const pane = (part: Part, h: number, w: number, out: number) =>
      put(part, new RoundedBoxGeometry(0.04, h, w, 2, 0.018).rotateZ(0.4).translate(8.67 + out * 0.92, 4.51 + out * 0.39, s * 0.66))
    pane('black', 1.0, 1.2, 0.075)
    pane('glass', 0.86, 1.06, 0.095)
    put('black', new BoxGeometry(0.02, 0.7, 0.025).rotateX(s * 0.35).rotateZ(0.4).translate(8.8, 4.42, s * 0.6))
    // Lights: two on the roof, two low on the front
    put('lamp', new SphereGeometry(0.1, 16, 12).translate(8.52, 5.32, s * 0.13))
    put('lamp', new SphereGeometry(0.1, 16, 12).translate(10.93, 2.02, s * 0.92))
    put('black', new CylinderGeometry(0.15, 0.15, 0.2, 20).rotateZ(Math.PI / 2).translate(10.84, 2.02, s * 0.92))
  }
  soft('black', 0.34, 0.26, 0.6, 8.36, 5.32)
  soft('paint', 0.05, 1.45, 0.66, 10.58, 2.6, 0, 0.02)
  soft('paint', 1.1, 0.24, 1.3, 7.3, 5.4)
  for (const z of [-0.14, 0, 0.14]) put('steel', new CylinderGeometry(0.03, 0.08, 0.42, 12).rotateZ(-Math.PI / 2).translate(6.75, 5.62, z))
  bar('black', 'y', 0.12, 0.12, 7.95, 5.4, 0.5, 20)
  put('gold', new SphereGeometry(0.13, 18, 12).translate(5.4, 4.78, 0))

  // --- Colour bands
  for (const s of SIDES) {
    box('trim', 5.8, 0.13, 0.02, -7.38, 1.95, s * 0.97)
    box('trim', 3.14, 0.13, 0.02, 4.65, 1.95, s * 1.07)
    box('trim', 4.0, 0.13, 0.02, 8.4, 1.98, s * 1.415)
    box('gold', 4.0, 0.05, 0.02, 8.4, 2.14, s * 1.415)
    box('gold', 3.14, 0.05, 0.02, 4.65, 2.11, s * 1.07)
    box('gold', 5.8, 0.05, 0.02, -7.38, 2.11, s * 0.97)
  }

  // --- Handrails, steps and ladders
  for (const s of SIDES) {
    for (let x = -10.7; x < 6.2; x += 1.4) bar('trim', 'y', 0.024, 1.1, x, 2.32, s * 1.38, 6)
    bar('trim', 'x', 0.026, 16.9, -2.3, 2.86, s * 1.38, 6)
    bar('trim', 'x', 0.018, 16.9, -2.3, 2.35, s * 1.38, 6)
    for (const end of [10.95, -10.95]) {
      bar('trim', 'y', 0.026, 1.3, end, 2.4, s * 1.3, 6)
      bar('trim', 'y', 0.026, 1.05, end, 2.3, s * 0.55, 6)
      bar('trim', 'z', 0.024, 0.75, end, 2.82, s * 0.92, 6)
      for (let i = 0; i < 4; i++) box('steel', 0.5, 0.04, 0.3, end - Math.sign(end) * 0.32, 0.5 + i * 0.32, s * 1.3)
      for (const dx of [0.06, 0.58]) box('black', 0.04, 1.3, 0.3, end - Math.sign(end) * dx, 0.98, s * 1.3)
    }
  }

  // --- Front and back: buffers, ploughs, couplers and hoses
  for (const end of [1, -1]) {
    box('black', 0.3, 0.9, 2.8, end * 10.95, 1.32)
    across('black', end > 0 ? [[10.9, 1.0], [11.1, 1.0], [11.55, 0.2], [10.9, 0.2]] : [[-10.9, 1.0], [-11.1, 1.0], [-11.4, 0.2], [-10.9, 0.2]], 2.6)
    for (let i = 0; i < 6; i++) box('black', 0.12, 0.05, 2.5, end * 11.12, 1.62 - i * 0.08)
    bar('steel', 'x', 0.11, 0.7, end * 11.35, 1.05, 0, 12)
    soft('steel', 0.34, 0.42, 0.4, end * 11.72, 1.05, 0, 0.07)
    for (const z of [-0.75, -0.6, 0.6, 0.75]) put('black', new TorusGeometry(0.22, 0.026, 8, 14, Math.PI).rotateY(Math.PI / 2).rotateX(Math.PI).translate(end * 11.18, 0.98, z))
  }

  // --- Fuel tank and air tanks
  along('black', [[-1.0, 0.42], [1.0, 0.42], [1.26, 0.68], [1.26, 1.4], [-1.26, 1.4], [-1.26, 0.68]], -3.0, 3.0, 0.05)
  for (const s of SIDES) {
    for (const x of [-1.6, 1.6]) {
      bar('steel', 'x', 0.17, 2.3, x, 1.2, s * 1.42, 18)
      for (const dx of [-0.8, 0.8]) put('black', new TorusGeometry(0.18, 0.02, 6, 18).rotateY(Math.PI / 2).translate(x + dx, 1.2, s * 1.42))
    }
    bar('gold', 'z', 0.1, 0.06, -2.7, 0.95, s * 1.32, 16)
    bar('steel', 'x', 0.03, 20, 0, 1.4, s * 1.36, 6)
  }

  // --- Trucks: side frames, axle boxes, springs and brakes
  for (const tx of [-7.2, 7.2]) {
    box('black', 3.6, 0.4, 1.5, tx, 1.12)
    for (const s of SIDES) {
      const side = [
        [-2.55, 0.72], [-2.55, 1.02], [-2.2, 1.24], [2.2, 1.24], [2.55, 1.02], [2.55, 0.72], [1.4, 0.72], [1.2, 0.42], [0.55, 0.42],
        [0.36, 0.72], [-0.36, 0.72], [-0.55, 0.42], [-1.2, 0.42], [-1.4, 0.72],
      ].map(([x, y]) => [x + tx, y])
      across('black', side, 0.16, s * 1.16, 0.025)
      for (const dx of [-1.8, 0, 1.8]) {
        soft('black', 0.46, 0.44, 0.2, tx + dx, 0.62, s * 1.24, 0.05)
        bar('steel', 'z', 0.15, 0.1, tx + dx, WHEEL + 0.03, s * 1.38, 20)
        for (let i = 0; i < 6; i++) bar('black', 'z', 0.02, 0.03, tx + dx + Math.cos(i * 1.047) * 0.1, WHEEL + 0.03 + Math.sin(i * 1.047) * 0.1, s * 1.44, 6)
        for (const sx of [-0.36, 0.36])
          for (let i = 0; i < 5; i++) put('steel', new TorusGeometry(0.09, 0.022, 6, 14).rotateX(Math.PI / 2).translate(tx + dx + sx, 0.82 + i * 0.075, s * 1.32))
      }
      for (const dx of [-0.9, 0.9]) {
        bar('steel', 'x', 0.13, 0.42, tx + dx, 1.02, s * 1.36, 16)
        bar('black', 'x', 0.03, 0.8, tx + dx, 0.6, s * 1.3, 6)
      }
    }
  }

  const merged = Object.fromEntries(Object.entries(parts).map(([name, list]) => [name, mergeGeometries(list)!])) as Record<Part, BufferGeometry>

  // One axle with two wheels. It turns, so it is not merged with the rest.
  const wheels: BufferGeometry[] = [new CylinderGeometry(0.09, 0.09, 1.7, 14).rotateX(Math.PI / 2)]
  for (const s of SIDES) {
    const profile = [[0.001, 0.09], [0.16, 0.09], [0.18, 0.02], [0.4, 0.0], [0.44, 0.07], [WHEEL, 0.07], [WHEEL, -0.05], [WHEEL + 0.05, -0.07], [WHEEL + 0.04, -0.11], [0.001, -0.11]]
    wheels.push(new LatheGeometry(profile.map(([x, y]) => new Vector2(x, y)).reverse(), 48).rotateX((s * Math.PI) / 2).translate(0, 0, s * 0.8))
  }
  const holes: BufferGeometry[] = []
  for (const s of SIDES)
    for (let i = 0; i < 6; i++) holes.push(new CylinderGeometry(0.055, 0.055, 0.03, 12).rotateX(Math.PI / 2).translate(Math.cos(i * 1.047) * 0.29, Math.sin(i * 1.047) * 0.29, s * 0.812))
  const blades = Array.from({ length: 7 }, (_, i) => new BoxGeometry(0.58, 0.015, 0.2).rotateX(0.5).translate(0.33, 0, 0).rotateY((i * Math.PI * 2) / 7))
  const plain = (list: BufferGeometry[]) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)))!
  return { merged, axle: plain(wheels), holes: plain(holes), blades: plain(blades) }
}

/** The number on the cab: the unit from Alican's Verify Repair Location screen. */
function numberPlate() {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 192
  const g = canvas.getContext('2d')!
  g.fillStyle = '#fff'
  g.font = '600 170px "Hanken Grotesk Variable", system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText('9949', 256, 104)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

function Track() {
  const ties = useRef<InstancedMesh>(null)
  const stones = useRef<InstancedMesh>(null)
  const stone = useMemo(() => new DodecahedronGeometry(0.085), [])
  useLayoutEffect(() => {
    const o = new Object3D()
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < TIES; i++) {
      o.position.set(-44 + i * 0.42, -0.16, (random() - 0.5) * 0.05)
      o.rotation.set(0, (random() - 0.5) * 0.03, 0)
      o.updateMatrix()
      ties.current!.setMatrixAt(i, o.matrix)
    }
    for (let i = 0; i < STONES; i++) {
      const side = random() * 2 - 1
      o.position.set(-34 + random() * 78, -0.17 - Math.max(Math.abs(side) - 0.55, 0) * 0.5, side * 1.75)
      o.rotation.set(random() * 6, random() * 6, 0)
      o.scale.setScalar(0.5 + random() * 0.8)
      o.updateMatrix()
      stones.current!.setMatrixAt(i, o.matrix)
    }
    ties.current!.instanceMatrix.needsUpdate = true
    stones.current!.instanceMatrix.needsUpdate = true
    ties.current!.computeBoundingSphere()
    stones.current!.computeBoundingSphere()
  }, [])
  return (
    <group>
      <instancedMesh ref={ties} args={[undefined, undefined, TIES]}>
        <boxGeometry args={[0.16, 0.1, 1.65]} />
        <meshStandardMaterial color="#2a211b" roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={stones} args={[stone, undefined, STONES]}>
        <meshStandardMaterial color="#3a4048" roughness={0.95} flatShading />
      </instancedMesh>
      {[-0.5, 0.5].map((z) => (
        <group key={z} position={[4, 0, z]}>
          <mesh position-y={-0.02}>
            <boxGeometry args={[110, 0.04, 0.05]} />
            <meshStandardMaterial color="#c4ccd6" roughness={0.18} metalness={1} />
          </mesh>
          <mesh position-y={-0.075}>
            <boxGeometry args={[110, 0.07, 0.022]} />
            <meshStandardMaterial color="#4a3a30" roughness={0.6} metalness={0.7} />
          </mesh>
        </group>
      ))}
      <mesh position-y={-0.28} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[220, 80]} />
        <meshStandardMaterial color="#070a0f" roughness={0.85} metalness={0.2} />
      </mesh>
    </group>
  )
}
const TIES = 210
const STONES = 2600

const FANS = [-9.0, -7.45, -5.9]
const AXLES = [-9, -7.2, -5.4, 5.4, 7.2, 9]

export function Locomotive({ still }: { still: boolean }) {
  const train = useRef<Group>(null)
  const axles = useRef<Group>(null)
  const fans = useRef<Group>(null)
  const narrow = useThree((state) => state.size.width < state.size.height)
  const { merged, axle, holes, blades, materials, plate, beam, scan } = useMemo(() => {
    const scan = { uScan: { value: -100 } }
    // The tip of the line sweeps a band of light over everything it passes.
    const metal = (options: ConstructorParameters<typeof MeshStandardMaterial>[0]) => {
      const material = new MeshStandardMaterial(options)
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, scan)
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying float vScanX;')
          .replace('#include <project_vertex>', '#include <project_vertex>\nvScanX = (modelMatrix * vec4(transformed, 1.0)).x;')
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uScan;\nvarying float vScanX;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.12, 0.55, 1.5) * exp(-abs(vScanX - uScan) * 4.0);')
      }
      material.customProgramCacheKey = () => 'scan'
      return material
    }
    return {
      ...build(),
      scan,
      plate: numberPlate(),
      materials: {
        paint: metal({ color: '#1f3150', roughness: 0.3, metalness: 0.4, envMapIntensity: 2 }),
        black: metal({ color: '#23282f', roughness: 0.55, metalness: 0.5, envMapIntensity: 1.1 }),
        steel: metal({ color: '#8b95a1', roughness: 0.32, metalness: 0.9, envMapIntensity: 1.5 }),
        trim: metal({ color: '#e9eef4', roughness: 0.45, metalness: 0.1 }),
        gold: metal({ color: '#f2b705', roughness: 0.4, metalness: 0.3 }),
        glass: metal({ color: '#0a1018', roughness: 0.16, metalness: 0.35, envMapIntensity: 3, emissive: '#ffb765', emissiveIntensity: 0.07 }),
        door: metal({ color: '#1f3150', roughness: 0.3, metalness: 0.4, envMapIntensity: 2, transparent: true }),
        engine: metal({ color: '#1f8a4c', roughness: 0.38, metalness: 0.35, emissive: '#12c45c', emissiveIntensity: 0 }),
        lamp: new MeshBasicMaterial({ color: [5, 4.5, 3.6] as unknown as string }),
      } as Record<Part, MeshStandardMaterial | MeshBasicMaterial>,
      beam: new ShaderMaterial({
        uniforms: { uOn: { value: 0 } },
        vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main() { vUv = uv; vec4 v = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-v.xyz); gl_Position = projectionMatrix * v; }`,
        fragmentShader: `uniform float uOn; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main() { float f = pow(abs(dot(normalize(vN), normalize(vV))), 3.0); gl_FragColor = vec4(vec3(1.0, 0.9, 0.7) * f * pow(max(vUv.y, 0.0), 2.5) * uOn * 0.3, 1.0); }`,
        transparent: true,
        depthWrite: false,
        side: 2,
        blending: AdditiveBlending,
      }),
    }
  }, [])

  useFrame(({ clock }) => {
    if (Math.abs(ride.u - 4.5) > 0.9 || !train.current) return
    // It rolls in, keeps pace with the camera from screen to screen, and drives off.
    const pace = MathUtils.clamp(ride.look.x, -7.6, 14.8)
    const x =
      ride.u > 4.8
        ? 14.8 + (ride.u - 4.8) * 110
        : pace - (still ? 0 : (1 - MathUtils.smoothstep(ride.u, 4.02, 4.24)) * 16)
    train.current.position.x = x + (ride.narrow ? -1.5 : 4.4)
    for (const child of axles.current!.children) child.rotation.z = -x / (WHEEL * SCALE)
    if (!still) for (const child of fans.current!.children) child.rotation.y = clock.elapsedTime * 5

    scan.uScan.value = ride.u < 4.05 || ride.u > 4.8 ? -200 : ride.tip.x
    const open = MathUtils.smoothstep(ride.u, 4.33, 4.46)
    const door = materials.door as MeshStandardMaterial
    door.opacity = 1 - open * 0.86
    door.depthWrite = open < 0.5
    const pulse = still ? 0 : Math.sin(clock.elapsedTime * 2.2) * 0.12
    ;(materials.engine as MeshStandardMaterial).emissiveIntensity = open * (0.24 + pulse * 0.6)
    beam.uniforms.uOn.value = MathUtils.smoothstep(ride.u, 4.1, 4.2)
  })

  const size = narrow ? 0.8 : 1
  return (
    <Chapter index={SPE} before={0.12} after={0.06}>
      <Glow at={[4, -22, -378]} size={[96, 30]} color="#2a6ea8" strength={0.55} />
      <group position={[0, TRACK.y, TRACK.z]}>
        <Track />
        <group ref={train} scale={SCALE}>
          {(Object.keys(merged) as Part[]).map((part) => (
            <mesh key={part} geometry={merged[part]} material={materials[part]} renderOrder={part === 'door' ? 1 : 0} />
          ))}
          <group ref={axles}>
            {AXLES.map((x) => (
              <group key={x} position={[x, WHEEL, 0]}>
                <mesh geometry={axle} material={materials.steel} />
                <mesh geometry={holes} material={materials.black} />
              </group>
            ))}
          </group>
          <group ref={fans}>
            {FANS.map((x) => (
              <mesh key={x} geometry={blades} material={materials.steel} position={[x, 5.07, 0]} />
            ))}
          </group>
          <mesh position={[7.45, 3.12, 1.425]}>
            <planeGeometry args={[1.75, 0.66]} />
            <meshStandardMaterial map={plate} transparent roughness={0.5} emissive="#ffffff" emissiveMap={plate} emissiveIntensity={0.08} />
          </mesh>
          <mesh position={[17.2, 4.6, 0]} rotation-z={Math.PI / 2 - 0.08} material={beam}>
            <coneGeometry args={[2.6, 17, 40, 1, true]} />
          </mesh>
        </group>
      </group>
      {['spe-dashboard', 'spe-verify', 'spe-orders'].map((name, i) => (
        <Float key={name} at={[-4.6 + i * 11.5, -20.8, -357]} seed={i + 1} still={still}>
          <group scale={size}>
            <Screen names={[name]} width={10.2} height={5.63} radius={0.14} project="spe" chapter={SPE} show={4.12 + i * 0.13} />
          </group>
        </Float>
      ))}
    </Chapter>
  )
}
