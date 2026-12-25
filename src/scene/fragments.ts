import { BufferGeometry, ExtrudeGeometry, IcosahedronGeometry, Shape, Vector2, Vector3 } from 'three'
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { HERO } from '../journey'

// The shapes of the hero: Alican's logo as one heavy band, broken into nine pieces that
// fit together exactly, and the splinters around it.

let seed = 7
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const between = (a: number, b: number) => a + (b - a) * random()

const at = ([x, y]: number[]) => new Vector2((x - 464) * HERO.scale, (494 - y) * HERO.scale)
// The band of the logo from one end to the other: its outer and its inner side.
const OUTER = [[511, 775], [184, 775], [511, 213], [744, 614], [558, 614]].map(at)
const INNER = [[467, 695], [323, 695], [511, 373], [606, 537], [514, 537]].map(at)
/** Where it is broken: which side of the logo, how far along outside, and how far inside. */
const BREAKS: [number, number, number][] = [[0, 0.4, 0.5], [1, 0.2, 0.3], [1, 0.5, 0.42], [1, 0.8, 0.86], [2, 0.24, 0.12], [2, 0.52, 0.66], [2, 0.8, 0.68], [3, 0.5, 0.36]]

const hash = (x: number, y: number, z: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453
  return n - Math.floor(n)
}
/** Smooth noise from -1 to 1. */
export function noise(x: number, y: number, z: number) {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)]
  const s = (t: number) => t * t * (3 - 2 * t)
  const [u, v, w] = [s(x - i), s(y - j), s(z - k)]
  const row = (b: number, c: number) => hash(i, j + b, k + c) * (1 - u) + hash(i + 1, j + b, k + c) * u
  return ((row(0, 0) * (1 - v) + row(1, 0) * v) * (1 - w) + (row(0, 1) * (1 - v) + row(1, 1) * v) * w) * 2 - 1
}

/** Turns a clean block into broken stone: chipped edges, uneven sides, a calmer front. */
function weather(block: BufferGeometry, home: Vector3, half: number, fine: number) {
  const g = new TessellateModifier(fine, 7).modify(block)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i) + home.x, p.getY(i) + home.y, p.getZ(i)]
    // 0 on the front and the back, 1 on the sides.
    const side = Math.min(Math.max((half - Math.abs(z)) / 0.22, 0), 1)
    const much = 0.028 + side * 0.075
    const push = (o: number) => noise(x * 1.9 + o, y * 1.9, z * 1.9) * 0.9 + noise(x * 5.3, y * 5.3 + o, z * 5.3) * 0.65 + noise(x * 12, y * 12, z * 12 + o) * 0.25
    p.setXYZ(i, p.getX(i) + push(11) * much, p.getY(i) + push(37) * much, z + push(71) * 0.03)
  }
  g.deleteAttribute('uv')
  return toCreasedNormals(g, 0.5)
}

export type Piece = { geometry: BufferGeometry; home: Vector3; away: Vector3; axis: Vector3; turn: number }

/** A rough edge between two points. Both neighbours use the same one. */
function tear(a: Vector2, b: Vector2) {
  const side = b.clone().sub(a)
  const normal = new Vector2(-side.y, side.x).normalize()
  const steps = 9
  const out = [a]
  for (let i = 1; i < steps; i++) out.push(a.clone().addScaledVector(side, (i + between(-0.25, 0.25)) / steps).addScaledVector(normal, between(-0.13, 0.13) + Math.sin(i * 1.4) * 0.07))
  return [...out, b]
}

export function makePieces(fine: number): Piece[] {
  seed = 7
  const cuts = [
    { k: 0, edge: [OUTER[0], INNER[0]] },
    ...BREAKS.map(([k, o, i]) => ({ k, edge: tear(OUTER[k].clone().lerp(OUTER[k + 1], o), INNER[k].clone().lerp(INNER[k + 1], i)) })),
    { k: 3, edge: [OUTER[4], INNER[4]] },
  ]
  return cuts.slice(0, -1).map((cut, n) => {
    const next = cuts[n + 1]
    // A piece may reach around a corner of the logo.
    const corner = next.k > cut.k ? next.k : 0
    const outline = [
      ...[...cut.edge].reverse(),
      ...(corner ? [OUTER[corner]] : []),
      ...next.edge,
      ...(corner ? [INNER[corner]] : []),
    ]
    const middle = outline.reduce((sum, p) => sum.add(p), new Vector2()).divideScalar(outline.length)
    const depth = HERO.deep * between(0.86, 1.1)
    const home = new Vector3(middle.x, middle.y, 0)
    const block = new ExtrudeGeometry(new Shape(outline.map((p) => p.clone().sub(middle))), { depth, bevelEnabled: true, bevelSize: 0.05, bevelOffset: -0.05, bevelThickness: 0.06, bevelSegments: 2 }).translate(0, 0, -depth / 2)
    const geometry = weather(block, home, depth / 2 + 0.06, fine)
    const out = new Vector2(middle.x - 0.3, middle.y + 1.3).normalize()
    return {
      geometry,
      home,
      away: new Vector3(out.x * between(0.75, 1.1), out.y * between(0.7, 1), between(-1.1, 1.1)),
      axis: new Vector3(between(-1, 1), between(-1, 1), between(-0.5, 0.5)).normalize(),
      turn: between(0.16, 0.34) * (random() < 0.5 ? -1 : 1),
    }
  })
}

/** Splinters: one broken stone, and where its copies end up after the moon breaks (place, size). */
export function makeSplinters(count: number, small = false) {
  seed = small ? 23 : 19
  const g = new IcosahedronGeometry(1, small ? 2 : 5)
  const p = g.attributes.position
  const v = new Vector3()
  const cuts = Array.from({ length: 11 }, () => ({ n: new Vector3(between(-1, 1), between(-1, 1), between(-1, 1)).normalize(), d: between(0.42, 0.82) }))
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    for (const { n, d } of cuts) {
      const over = v.dot(n) - d
      if (over > 0) v.addScaledVector(n, -over)
    }
    p.setXYZ(i, v.x * 0.8, v.y * 1.25, v.z)
  }
  const places = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    const a = random() * Math.PI * 2
    // Most of it is close to where it broke off, and small.
    const r = 4.4 + between(0, 1) ** 1.7 * 11
    const z = between(-11, 5)
    places.set([HERO.at[0] + Math.cos(a) * r, HERO.at[1] + Math.sin(a) * r * 0.62, HERO.at[2] + z, small ? 0.036 + between(0, 1) ** 3 * 0.1 : 0.025 + between(0, 1) ** 6 * 0.5], i * 4)
  }
  if (small) return { geometry: toCreasedNormals(g, 0.3) as BufferGeometry, places }
  // Mountains far away in the haze, and one stone right in front of the lens.
  const large = [[-21, 9, -30, 3], [23, -6, -33, 4.4], [-3.4, 4.75, 3.4, 0.62]]
  large.forEach((place, i) => places.set(place, i * 4))
  return { geometry: toCreasedNormals(g, 0.3) as BufferGeometry, places }
}
