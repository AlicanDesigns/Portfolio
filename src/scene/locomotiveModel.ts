import {
  BoxGeometry, BufferGeometry, CylinderGeometry, ExtrudeGeometry, LatheGeometry, Shape, SphereGeometry, TorusGeometry, Vector2,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// The shapes of a six-axle diesel locomotive. The SP&E chapter shows one up
// close; the Shop Map has a whole yard of them.

export const WHEEL = 0.53

export type Part = 'paint' | 'black' | 'steel' | 'grille' | 'trim' | 'gold' | 'glass' | 'door' | 'engine' | 'lamp'

/** Builds the locomotive in metres. The front is at +x, the rail at y = 0. */
function buildLocomotive() {
  const parts: Record<Part, BufferGeometry[]> = { paint: [], black: [], steel: [], grille: [], trim: [], gold: [], glass: [], door: [], engine: [], lamp: [] }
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
    // Fewer, wider slats: thin ones shimmer when they are smaller than a pixel.
    for (let i = 0; i < 24; i++) box('grille', 0.075, 0.46, 0.04, -9.7 + i * 0.196, 4.49, s * 1.475)
    for (let i = 0; i < 4; i++) box('paint', 0.07, 0.56, 0.07, -9.8 + i * 1.57, 4.49, s * 1.47)
    // Air intake, with slats
    box('black', 2.3, 1.2, 0.03, -8.7, 2.75, s * 0.975)
    for (let i = 0; i < 9; i++) put('paint', new BoxGeometry(2.3, 0.05, 0.09).rotateX(s * 0.6).translate(-8.7, 2.22 + i * 0.132, s * 1.0))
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
    for (let i = 0; i < 12; i++) box('grille', 0.07, 0.24, 0.04, -3.66 + i * 0.193, 4.2, s * 1.005)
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
    for (let i = 0; i < 9; i++) box('grille', 0.07, 0.36, 0.04, 3.55 + i * 0.188, 4.14, s * 1.1)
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
    box('trim', 5.8, 0.13, 0.03, -7.38, 1.95, s * 1.0)
    box('trim', 3.14, 0.13, 0.03, 4.65, 1.95, s * 1.1)
    box('trim', 4.0, 0.13, 0.03, 8.4, 1.98, s * 1.43)
    box('gold', 4.0, 0.05, 0.03, 8.4, 2.14, s * 1.43)
    box('gold', 3.14, 0.05, 0.03, 4.65, 2.11, s * 1.1)
    box('gold', 5.8, 0.05, 0.03, -7.38, 2.11, s * 1.0)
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

/** Where the six axles are, along the locomotive. */
export const AXLES = [-9, -7.2, -5.4, 5.4, 7.2, 9]

let built: ReturnType<typeof buildLocomotive> | null = null
/** Built once and shared by every locomotive on the site. */
export const locomotive = () => (built ??= buildLocomotive())
