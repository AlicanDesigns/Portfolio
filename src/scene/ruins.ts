import {
  BoxGeometry, BufferAttribute, BufferGeometry, ConeGeometry, CylinderGeometry, ExtrudeGeometry, IcosahedronGeometry, Path, Shape, SphereGeometry, Vector2, Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// The shapes of the hero: a ruined city above the clouds, a bridge, a cliff, and the
// monument in the form of the logo. All of it is made here, from simple forms.

let seed = 11
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const between = (a: number, b: number) => a + (b - a) * random()

/** Where the monument stands, how large it is, and the opening one flies through. */
export const GATE = { x: 40, y: 36, z: -300, scale: 0.27, deep: 26 }
export const CORE = [GATE.x - 8, GATE.y - 11, GATE.z] as const
/** Where the wanderer stands. */
export const STAND = [2.5, 2.42, -1] as const

/** Adds what the walls need to know: metres along the wall, metres up, whether it has windows, and luck. */
function wall(g: BufferGeometry, windows: number, base = 0, luck = random()) {
  const flat = g.index ? g.toNonIndexed() : g
  flat.computeVertexNormals()
  const p = flat.attributes.position, n = flat.attributes.normal
  const data = new Float32Array(p.count * 4)
  for (let i = 0; i < p.count; i++) {
    const upright = Math.abs(n.getY(i)) < 0.2 ? 1 : 0
    data.set([p.getX(i) * n.getZ(i) - p.getZ(i) * n.getX(i), p.getY(i) - base, windows * upright, luck], i * 4)
  }
  const out = new BufferGeometry()
  out.setAttribute('position', p)
  out.setAttribute('normal', n)
  out.setAttribute('aWall', new BufferAttribute(data, 4))
  return out
}

const prism = (sides: number, r0: number, r1: number, h: number, y: number) => new CylinderGeometry(r1, r0, h, sides).rotateY(Math.PI / sides).translate(0, y + h / 2, 0)

/** A tower: storeys that get narrower, buttresses with pinnacles, and a steep roof, or what is left of it. */
function tower(height: number, wide: number) {
  const parts: BufferGeometry[] = []
  const sides = random() < 0.6 ? 4 : 8
  const levels = 2 + Math.floor(random() * 3)
  const broken = random() < 0.22
  let y = -50
  let r = wide
  for (let i = 0; i < levels; i++) {
    const h = i ? (height * between(0.16, 0.3)) : height * 0.42 + 50
    parts.push(wall(prism(sides, r, r * 0.95, h, y), 1))
    y += h
    parts.push(wall(prism(sides, r * 1.02, r * 1.13, h * 0.02 + 0.5, y - 0.5), 0))
    // Buttresses on the corners, each with its own little spire.
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2 + (sides === 4 ? Math.PI / 4 : Math.PI / 8)
      const [x, z] = [Math.sin(a) * r * 0.99, Math.cos(a) * r * 0.99]
      const w = r * 0.13
      const up = h * between(0.02, 0.1)
      parts.push(wall(new BoxGeometry(w * 2, h + up, w * 2).rotateY(a).translate(x, y - h / 2 + up / 2, z), 0))
      if (random() < 0.86) parts.push(wall(new ConeGeometry(w * 1.5, r * between(0.7, 1.2), 4).translate(x, y + up + r * 0.45, z), 0))
    }
    r *= between(0.62, 0.8)
  }
  if (!broken) {
    const h = r * between(4.2, 6.8)
    parts.push(wall(new ConeGeometry(r * 1.12, h, sides).rotateY(Math.PI / sides).translate(0, y + h / 2, 0), 0))
    parts.push(wall(new CylinderGeometry(0.05, 0.12, r * 1.2, 4).translate(0, y + h + r * 0.4, 0), 0))
  } else
    for (let k = 0; k < 5; k++) parts.push(wall(new BoxGeometry(r * between(0.3, 0.7), r * between(0.8, 2.6), r * 0.24).rotateY((k / 5) * 6.28).rotateZ(between(-0.1, 0.1)).translate(Math.sin(k * 1.26) * r * 0.75, y + r * 0.5, Math.cos(k * 1.26) * r * 0.75), 0))
  return mergeGeometries(parts)!
}

/** A church: a long hall with a steep roof, and arches that lean against it. */
function hall(long: number, high: number, wide: number) {
  const parts: BufferGeometry[] = [wall(new BoxGeometry(long, high + 50, wide).translate(0, high / 2 - 25, 0), 1)]
  const gable = new Shape([new Vector2(-wide * 0.56, 0), new Vector2(wide * 0.56, 0), new Vector2(0, wide * 1.15)])
  parts.push(wall(new ExtrudeGeometry(gable, { depth: long * 1.02, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-long * 0.51, high, 0), 0))
  const n = Math.round(long / 6)
  for (let i = 0; i <= n; i++)
    for (const s of [-1, 1]) {
      const x = -long / 2 + (i / n) * long
      parts.push(wall(new BoxGeometry(1.1, high * 0.86 + 50, 1.6).translate(x, high * 0.43 - 25, s * wide * 0.92), 0))
      parts.push(wall(new ConeGeometry(1.1, 5, 4).translate(x, high * 0.86 + 2.4, s * wide * 0.92), 0))
      parts.push(wall(new BoxGeometry(0.7, 0.9, wide * 0.52).rotateX(s * 0.62).translate(x, high * 0.82, s * wide * 0.7), 0))
    }
  return mergeGeometries(parts)!
}

/** The bridge that leads to the monument, on pointed arches. Two pieces have fallen. */
function bridge() {
  const parts: BufferGeometry[] = []
  const span = 15
  const count = 17
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count
    const z = -26 - i * span * 1.03
    const x = 2 + (CORE[0] - 2) * t ** 1.25
    const y = -9 + t * 7
    if (i === 4 || i === 11) continue
    const side = new Shape([new Vector2(-span / 2, -70), new Vector2(span / 2, -70), new Vector2(span / 2, 0), new Vector2(-span / 2, 0)])
    const hole = new Path()
    hole.moveTo(-span * 0.36, -70)
    hole.lineTo(-span * 0.36, -13)
    hole.quadraticCurveTo(-span * 0.34, -5, 0, -2.2)
    hole.quadraticCurveTo(span * 0.34, -5, span * 0.36, -13)
    hole.lineTo(span * 0.36, -70)
    side.holes.push(hole)
    const place = (g: BufferGeometry) => g.rotateY(Math.PI / 2 - Math.atan2((CORE[0] - 2) * 1.25 * t ** 0.25, count * span)).translate(x, y, z)
    parts.push(wall(place(new ExtrudeGeometry(side, { depth: 7, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -3.5)), 0))
    for (const s of [-1, 1]) {
      parts.push(wall(place(new BoxGeometry(span, 0.35, 0.5).translate(0, 1.5, s * 3.4)), 0))
      for (let k = 0; k < 8; k++) if (random() < 0.88) parts.push(wall(place(new BoxGeometry(0.4, 1.4, 0.4).translate((k / 8 - 0.45) * span, 0.7, s * 3.4)), 0))
      // Lanterns, long dead. The wave of a click lights them again.
      parts.push(wall(place(new CylinderGeometry(0.12, 0.2, 5.4, 6).translate(span * 0.5, 2.7, s * 3.4)), 0))
      parts.push(wall(place(new BoxGeometry(0.7, 1, 0.7).translate(span * 0.5, 5.6, s * 3.4)), 2))
      parts.push(wall(place(new ConeGeometry(0.75, 1.2, 4).translate(span * 0.5, 6.6, s * 3.4)), 0))
    }
  }
  return parts
}

export function makeCity(few: boolean) {
  seed = 11
  const parts = bridge()
  const put = (g: BufferGeometry, x: number, y: number, z: number, turn: number) => parts.push(g.rotateY(turn).translate(x, y, z))
  // Rows, one behind the other. The way to the monument stays open.
  const rows = [
    { z: -62, from: 34, to: 62, n: 3, high: [22, 36], wide: [3, 4.4], y: -24 },
    { z: -100, from: 40, to: 96, n: 6, high: [30, 56], wide: [3.6, 6], y: -26 },
    { z: -150, from: 44, to: 140, n: 10, high: [34, 78], wide: [4, 7.5], y: -28 },
    { z: -210, from: 50, to: 190, n: 14, high: [40, 92], wide: [5, 9], y: -30 },
    { z: -285, from: 78, to: 260, n: 16, high: [44, 104], wide: [6, 11], y: -32 },
    { z: -360, from: 30, to: 320, n: 18, high: [50, 120], wide: [7, 13], y: -36 },
  ]
  for (const row of rows)
    for (let i = 0; i < (few ? Math.ceil(row.n * 0.6) : row.n); i++) {
      const s = i % 2 ? 1 : -1
      const middle = GATE.x * (-row.z / 300)
      const x = middle + s * (row.from + (row.to - row.from) * Math.sqrt((i + random() * 0.8) / row.n))
      // Low near the middle and high at the sides, like a valley around the monument.
      const lift = 0.62 + 0.5 * Math.min(Math.abs(x - middle) / row.to, 1)
      put(tower(between(row.high[0], row.high[1]) * lift, between(row.wide[0], row.wide[1])), x, row.y, row.z + between(-16, 16), random() * 1.5)
    }
  put(hall(52, 24, 13), -78, -24, -168, 0.5)
  put(hall(44, 20, 12), 124, -26, -190, -0.7)
  put(hall(70, 32, 17), -128, -28, -262, 0.25)
  const city = mergeGeometries(parts)!
  city.computeBoundingSphere()
  return city
}

const s = GATE.scale
/** The outline of the logo, around its own middle. */
const outline = [[511, 213], [744, 614], [558, 614], [514, 537], [606, 537], [511, 373], [323, 695], [467, 695], [511, 775], [184, 775]].map(([x, y]) => new Vector2((x - 464) * s, (494 - y) * s))
export const EDGE = outline.map((p) => new Vector2(p.x + GATE.x, p.y + GATE.y))

/** The logo as a mountain of stone. */
export function makeGate() {
  const g = new ExtrudeGeometry(new Shape(outline), { depth: GATE.deep, bevelEnabled: true, bevelSize: 1.1, bevelThickness: 1.6, bevelSegments: 2 })
  return g.translate(GATE.x, GATE.y, GATE.z - GATE.deep / 2)
}

/** Height of the cliff. */
export function groundAt(x: number, z: number) {
  const wave = Math.sin(x * 0.7 + z * 0.3) * 0.12 + Math.sin(x * 1.9 - z * 1.3) * 0.05 + Math.sin(x * 0.23 + 1.3) * 0.35
  const rise = 2.55 - Math.max(z + 1.2, 0) ** 1.12 * 0.27
  const side = Math.max(Math.abs(x - 1.5) - 5, 0)
  const slope = x < 1.5 ? 0.13 : 0.2
  const edge = -3.4 - Math.sin(x * 0.9) * 0.5 - Math.sin(x * 2.3) * 0.25 + side * 0.24
  const fall = Math.max(edge - z, 0)
  return rise + wave - side * slope - Math.min(fall * 9, 70) - (fall > 0 ? Math.abs(Math.sin(x * 3.1)) * 1.2 : 0)
}

export function makeGround() {
  const [w, d] = [220, 110]
  const p: number[] = []
  const at = (i: number, j: number) => {
    const x = ((i / w) * 2 - 1) * 34
    const z = 17 - (j / d) * 27
    return [x, groundAt(x, z), z]
  }
  for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) p.push(...at(i, j), ...at(i + 1, j), ...at(i, j + 1), ...at(i + 1, j), ...at(i + 1, j + 1), ...at(i, j + 1))
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3))
  g.computeVertexNormals()
  return g
}

/** A boulder: a ball with flat breaks and small dents. */
function rock(r: number, detail = 3) {
  const g = new IcosahedronGeometry(1, detail)
  const p = g.attributes.position
  const cuts = Array.from({ length: 9 }, () => new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize())
  const deep = cuts.map(() => between(0.62, 0.9))
  const v = new Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    cuts.forEach((c, k) => {
      const over = v.dot(c) - deep[k]
      if (over > 0) v.addScaledVector(c, -over * 0.94)
    })
    v.multiplyScalar(1 + (Math.sin(v.x * 9 + v.y * 5) * Math.sin(v.y * 8 - v.z * 7)) * 0.035)
    p.setXYZ(i, v.x * r, v.y * r, v.z * r)
  }
  return g
}
/** A fluted column, broken off at the top. */
function shaft(r: number, h: number) {
  const g = new CylinderGeometry(r * 0.86, r, h, 80, 24, true).translate(0, h / 2, 0)
  const p = g.attributes.position
  const luck = random() * 6
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]
    const a = Math.atan2(z, x)
    const drum = Math.abs(((y / 1.6) % 1) - 0.5) > 0.46 ? 0.965 : 1
    const k = (1 - Math.abs(Math.sin(a * 8)) ** 0.6 * 0.09 + 0.05) * drum * (1 + Math.sin(a * 2 + y * 1.7 + luck) * 0.015)
    const t = y / h
    const chip = t > 0.9 ? (Math.sin(a * 2 + luck) * 0.5 + Math.sin(a * 5 + luck * 2) * 0.3 + Math.sin(a * 11) * 0.12) * r * 1.4 * ((t - 0.9) / 0.1) : 0
    p.setXYZ(i, x * k, y + chip, z * k)
  }
  return g
}

/** Fallen columns, blocks and an arch around the wanderer. */
export function makeRubble() {
  seed = 5
  const parts: BufferGeometry[] = []
  const add = (g: BufferGeometry) => parts.push(wall(g, 0))
  const column = (x: number, z: number, h: number, r: number, lean = 0) => {
    const y = groundAt(x, z) - 0.4
    add(shaft(r, h).rotateZ(lean).translate(x, y, z))
    add(new BoxGeometry(r * 2.7, 0.35, r * 2.7).translate(x, y + 0.4, z))
    for (let i = 0; i < 3; i++) add(rock(r * between(0.4, 0.7)).translate(x + between(-1.4, 1.4), y + 0.45, z + between(-0.9, 0.9)))
  }
  column(-7.4, -1.4, 6.6, 0.46)
  column(-10.4, -0.6, 9.4, 0.5)
  column(-13.6, 0.4, 4.2, 0.5, 0.05)
  column(11.2, -1.2, 7.4, 0.5, -0.05)
  column(14.4, -0.2, 3.4, 0.52)
  // What is left of an arch between the first two.
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * (0.02 + i * 0.085)
    add(new BoxGeometry(0.8, 0.98, 0.9).rotateZ(a).translate(-8.9 - Math.cos(a) * 1.7, groundAt(-9, -1) + 5.9 + Math.sin(a) * 2.3 , -1))
  }
  for (let i = 0; i < 46; i++) {
    const x = between(-17, 17), z = between(-2.6, 4)
    if (Math.abs(x - STAND[0]) < 1.6) continue
    const r = between(0.08, 0.42)
    add(rock(r).scale(1, 0.7, 1.2).rotateY(random() * 6).translate(x, groundAt(x, z) + r * 0.2, z))
  }
  return mergeGeometries(parts)!
}

/** Someone in a long cloak, seen from behind. \`aCloth\`: how loose it hangs, and the angle around the body. */
export function makeWanderer() {
  const p: number[] = []
  const cloth: number[] = []
  const [rings, sides] = [40, 56]
  const at = (i: number, j: number) => {
    const t = i / rings
    const a = (j / sides) * Math.PI * 2
    // From the neck over the shoulders down to a torn hem.
    const r = t < 0.14 ? 0.1 + (t / 0.14) ** 0.6 * 0.19 : 0.29 + (t - 0.14) * 0.3
    const fold = 1 + Math.sin(a * 9) * 0.07 * t + Math.sin(a * 5 + 1) * 0.06 * t
    const hem = t > 0.75 ? (Math.abs(Math.sin(a * 6.5)) * 0.16 + Math.abs(Math.sin(a * 15)) * 0.07) * ((t - 0.75) / 0.25) : 0
    return { v: [Math.cos(a) * r * fold * 1.12, 1.62 - t * 1.5 + hem - (t < 0.14 ? (t / 0.14) ** 2 * 0.0 : 0), Math.sin(a) * r * fold * 0.82], c: [Math.max(t - 0.16, 0) / 0.84, a] }
  }
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < sides; j++)
      for (const [a, b] of [[0, 0], [0, 1], [1, 0], [0, 1], [1, 1], [1, 0]]) {
        const { v, c } = at(i + a, j + b)
        p.push(...v)
        cloth.push(...c)
      }
  const solid = (g: BufferGeometry) => {
    const f = g.index ? g.toNonIndexed() : g
    p.push(...f.attributes.position.array)
    for (let i = 0; i < f.attributes.position.count; i++) cloth.push(0, 0)
  }
  solid(new SphereGeometry(0.155, 20, 16).scale(0.92, 1.2, 1.08).translate(0, 1.72, 0.01))
  solid(new ConeGeometry(0.1, 0.2, 14).rotateX(0.9).translate(0, 1.83, 0.12))
  solid(new CylinderGeometry(0.07, 0.09, 0.4, 8).translate(-0.12, 0.1, 0))
  solid(new CylinderGeometry(0.07, 0.09, 0.4, 8).translate(0.12, 0.1, 0))
  // The arm, and the weapon of a designer: a pen as long as a spear.
  solid(new CylinderGeometry(0.055, 0.075, 0.55, 8).rotateZ(1.05).translate(0.42, 1.3, 0))
  solid(new CylinderGeometry(0.022, 0.026, 2.5, 8).translate(0.66, 1.25, 0))
  solid(new CylinderGeometry(0.05, 0.03, 0.2, 10).translate(0.66, 2.5, 0))
  const nib = new Shape([new Vector2(-0.075, 0), new Vector2(0.075, 0), new Vector2(0.095, 0.16), new Vector2(0, 0.52), new Vector2(-0.095, 0.16)])
  const slit = new Path()
  slit.absellipse(0, 0.17, 0.024, 0.024, 0, 6.28, false, 0)
  nib.holes.push(slit)
  solid(new ExtrudeGeometry(nib, { depth: 0.03, bevelEnabled: false }).translate(0.66, 2.58, -0.015))
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3))
  g.setAttribute('aCloth', new BufferAttribute(new Float32Array(cloth), 2))
  g.computeVertexNormals()
  return g
}

/** Blades of grass, as instances: place and size. */
export function grassPlaces(count: number) {
  seed = 23
  const out = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    const x = between(-19, 19)
    const z = between(-3.2, 7.5)
    out.set([x, groundAt(x, z), z, between(0.45, 1.15)], i * 4)
  }
  return out
}

/** Pieces that broke off the monument and float around it. */
export function makeShards(count: number) {
  seed = 41
  const g = rock(1, 4).toNonIndexed()
  g.computeVertexNormals()
  const at = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    const a = random() * Math.PI * 2
    const r = between(62, 118)
    at.set([GATE.x + Math.cos(a) * r, GATE.y + Math.sin(a) * r * 0.72 + 8, GATE.z + between(-10, 40), between(0.5, 1) ** 3 * 5.4], i * 4)
  }
  return { g, at }
}
