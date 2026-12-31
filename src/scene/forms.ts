import { BufferAttribute, BufferGeometry, IcosahedronGeometry, Vector3 } from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { HERO } from '../journey'
import { noise } from './fragments'

// What the rocks of the hero build. The same forty rocks make every form:
// - RAW: a jagged block, as it comes flying in.
// - POINTER: a giant mouse pointer. Interfaces.
// - EYE: an eye, with the light as its pupil. The people who use them.
// Every form is one solid, broken into forty pieces that fit together exactly. All pieces are
// made of the same points in the same directions, so any piece can change into any other.

export const ROCKS = 40
/** The light, seen from the middle of the hero. */
const HEART = new Vector3(...HERO.core).sub(new Vector3(...HERO.at))

let seed = 5
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const between = (a: number, b: number) => a + (b - a) * random()

type Flat = [number, number]
type Side = [number, number, number, number]
/** The surface of one piece in one form. */
export type Skin = {
  position: BufferAttribute
  normal: BufferAttribute
  /** How far every point is from the nearest break, and how deep below the outside. */
  info: BufferAttribute
  /** Which way leads away from the nearest break. */
  way: BufferAttribute
}
export type Part = {
  home: Vector3
  /** How far it floats from its place when the form is loose. */
  away: Vector3
  axis: Vector3
  turn: number
  /** In the eye: 0 the lids, 1 the iris, 2 the white. */
  group: number
  fine: Skin
  /** The same with fewer points, for the shadows. */
  rough: Skin
}
export type Form = Part[]

/** All directions from a point, evenly spread, and how they are joined. */
export function ball(detail: number) {
  const g = new IcosahedronGeometry(1, detail)
  g.deleteAttribute('uv')
  g.deleteAttribute('normal')
  return mergeVertices(g, 1e-5)
}

const closed = (points: Flat[]): Side[] => points.map(([x, y], i) => [x, y, ...points[(i + 1) % points.length]])
/** How far it is along a ray to the first side it meets. */
function hit(sides: Side[], x: number, y: number, dx: number, dy: number) {
  let best = Infinity
  for (let i = 0; i < sides.length; i++) {
    const side = sides[i]
    const ax = side[0]
    const ay = side[1]
    const ex = side[2] - ax
    const ey = side[3] - ay
    const cross = dx * ey - dy * ex
    if (Math.abs(cross) < 1e-9) continue
    const t = ((ax - x) * ey - (ay - y) * ex) / cross
    const s = ((ax - x) * dy - (ay - y) * dx) / cross
    if (t > 1e-6 && t < best && s >= -1e-6 && s <= 1 + 1e-6) best = t
  }
  return best
}
function gap(sides: Side[], x: number, y: number) {
  let best = Infinity
  for (let i = 0; i < sides.length; i++) {
    const side = sides[i]
    const ax = side[0]
    const ay = side[1]
    const ex = side[2] - ax
    const ey = side[3] - ay
    const s = Math.min(Math.max(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey), 0), 1)
    const dx = ax + ex * s - x
    const dy = ay + ey * s - y
    best = Math.min(best, dx * dx + dy * dy)
  }
  return Math.sqrt(best)
}
const within = (sides: Side[], x: number, y: number) => {
  let odd = false
  for (const [ax, ay, bx, by] of sides) if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd
  return odd
}

/** Of a long outline, only the part around the piece that is being made. */
function around(sides: Side[]) {
  let [last, list]: [Vector3 | null, Side[]] = [null, sides]
  return (c?: Vector3) => {
    if (c && c !== last) [last, list] = [c, sides.filter((side) => gap([side], c.x, c.y) < 3)]
    return list
  }
}

type Solid = {
  /** How far it is from a point inside to the outside. More than one answer: the nearest counts, and edges between them get worn. */
  exits: (from: Vector3, way: Vector3) => number[]
  depth: (p: Vector3) => number
  bend?: (p: Vector3) => void
  rough: number
}

/** Breaks a solid into one piece around every seed. */
function shatter(seeds: Vector3[], solid: Solid, balls: BufferGeometry[]) {
  return seeds.map((s) => {
    const walls = seeds
      .filter((o) => o !== s)
      .map((o) => o.clone().sub(s))
      .sort((a, b) => a.lengthSq() - b.lengthSq())
      .slice(0, 16)
      .map((n) => ({ half: n.length() / 2, n: n.normalize() }))
    const home = s.clone()
    solid.bend?.(home)
    const [fine, rough] = balls.map((rays): Skin => {
      const from = rays.attributes.position
      const out = new Float32Array(from.count * 3)
      const info = new Float32Array(from.count * 2)
      const way = new Float32Array(from.count * 3)
      const [d, p, w] = [new Vector3(), new Vector3(), new Vector3()]
      const near = new Float32Array(walls.length)
      for (let i = 0; i < from.count; i++) {
        d.fromBufferAttribute(from, i)
        // A soft minimum of all distances, so edges are worn and not razor-sharp.
        // No piece reaches further than this, even where nothing stops it.
        let sum = 2.8 ** -20
        for (const { n, half } of walls) {
          const k = n.dot(d)
          if (k > 1e-4) sum += (half / k) ** -20
        }
        for (const t of solid.exits(s, d)) sum += Math.max(t, 1e-3) ** -20
        p.copy(s).addScaledVector(d, sum ** (-1 / 20))
        w.copy(p).sub(s)
        let nearest = Infinity
        for (let k = 0; k < walls.length; k++) {
          near[k] = walls[k].half - walls[k].n.dot(w)
          if (near[k] < nearest) nearest = near[k]
        }
        info[i * 2] = Math.max(nearest, 0)
        info[i * 2 + 1] = Math.max(solid.depth(p), 0)
        w.set(0, 0, 0)
        for (let k = 0; k < walls.length; k++) if (near[k] - nearest < 0.5) w.addScaledVector(walls[k].n, -Math.exp((nearest - near[k]) * 14))
        w.normalize().toArray(way, i * 3)
        // Neighbours share the same noise, so the broken faces still match.
        const [x, y, z] = [p.x, p.y, p.z]
        const push = (o: number) => (noise(x * 0.9 + o, y * 0.9, z * 0.9) * 0.17 + noise(x * 2.6, y * 2.6 + o, z * 2.6) * 0.085 + noise(x * 7, y * 7, z * 7 + o) * 0.026) * solid.rough
        p.set(x + push(11), y + push(37), z + push(71))
        solid.bend?.(p)
        p.sub(home).toArray(out, i * 3)
      }
      const g = new BufferGeometry()
      g.setAttribute('position', new BufferAttribute(out, 3))
      g.setIndex(rays.index)
      g.computeVertexNormals()
      return { position: g.attributes.position as BufferAttribute, normal: g.attributes.normal as BufferAttribute, info: new BufferAttribute(info, 2), way: new BufferAttribute(way, 3) }
    })
    return { home, fine, rough }
  })
}
const spin = () => new Vector3(between(-1, 1), between(-1, 1), between(-1, 1)).normalize()

/** Spots that keep as far from each other as they can. */
function scatter(count: number, pick: () => Vector3 | null) {
  const spots: Vector3[] = []
  while (spots.length < count) {
    let [best, far] = [new Vector3(), -1]
    for (let n = 0; n < 60; n++) {
      const p = pick()
      if (!p) continue
      const d = Math.min(9, ...spots.map((s) => s.distanceTo(p)))
      if (d > far) [best, far] = [p, d]
    }
    spots.push(best)
  }
  return spots
}

// ---- The raw block: long, and cut by many flat breaks.
function raw(balls: BufferGeometry[]): Form {
  seed = 31
  const cuts = Array.from({ length: 26 }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / 26
    const r = Math.sqrt(1 - y * y)
    const n = new Vector3(Math.cos(i * 2.39996) * r + between(-0.3, 0.3), y + between(-0.3, 0.3), Math.sin(i * 2.39996) * r + between(-0.3, 0.3)).normalize()
    return { n, d: Math.hypot(n.x * 2.15, n.y * 4.1, n.z * 1.9) * between(0.78, 1) }
  })
  const solid: Solid = {
    exits: (c, d) => cuts.map(({ n, d: r }) => (n.dot(d) > 1e-4 ? (r - n.dot(c)) / n.dot(d) : 1e3)),
    depth: (p) => Math.min(...cuts.map(({ n, d }) => d - n.dot(p))),
    rough: 1.25,
  }
  const seeds = scatter(ROCKS, () => {
    const p = new Vector3(between(-2.1, 2.1), between(-4, 4), between(-1.9, 1.9))
    return solid.depth(p) > 0.35 ? p : null
  })
  return shatter(seeds, solid, balls).map((part) => ({ ...part, away: part.home.clone().multiplyScalar(0.02), axis: spin(), turn: 0, group: 0 }))
}

// ---- The pointer.
const SIZE = 0.42
const DEEP = 1.15
/** The outline everybody knows, from its tip, with y down. */
const OUTLINE: Flat[] = [[0, 0], [0, 17.2], [3.95, 13.5], [6.5, 19.6], [9.5, 18.35], [6.95, 12.35], [12.3, 12.35]]
const onPointer = ([x, y]: Flat): Flat => [(x - 4.9) * SIZE + HEART.x, (11.9 - y) * SIZE + HEART.y]
export const POINTER_TIP = new Vector3(...onPointer([0, 0]), 0)

function pointer(balls: BufferGeometry[]): Form {
  seed = 12
  const sides = closed(OUTLINE.map(onPointer))
  const part = around(sides)
  const solid: Solid = {
    exits: (c, d) => [hit(part(c), c.x, c.y, d.x, d.y), Math.abs(d.z) > 1e-4 ? (Math.sign(d.z) * DEEP - c.z) / d.z : 1e3],
    depth: (p) => Math.min(gap(part(), p.x, p.y), DEEP - Math.abs(p.z)),
    rough: 0.85,
  }
  const [low, high] = [onPointer([0, 19.6]), onPointer([12.3, 0])]
  const layer = (z: number) => () => {
    const p = new Vector3(between(low[0], high[0]), between(low[1], high[1]), z + between(-0.16, 0.16))
    return within(sides, p.x, p.y) && gap(sides, p.x, p.y) > 0.3 ? p : null
  }
  const seeds = [...scatter(ROCKS / 2, layer(0.55)), ...scatter(ROCKS / 2, layer(-0.55))]
  return shatter(seeds, solid, balls).map((part) => {
    const out = part.home.clone().sub(HEART).setZ(0)
    const far = out.length()
    const front = part.home.z > 0 ? 1 : -1
    out.normalize()
    // Around the light there has to be room: the rocks there have flown out of the way.
    const open = part.home.z > 0 ? Math.max(1 - far / 1.0, 0) : 0
    const away = out.multiplyScalar(0.05 + far * 0.05 + between(0, 0.07) + open * 0.9)
    away.z = front * (0.14 + between(0, 0.16) + open * between(2.4, 3.2))
    return { ...part, away, axis: spin(), turn: (0.05 + between(0, 0.07) + open * 0.9) * (random() < 0.5 ? -1 : 1), group: 0 }
  })
}

// ---- The eye. Its middle is the light.
const almond = (wide: number, tall: number): Flat[] =>
  Array.from({ length: 56 }, (_, i) => {
    const a = (i / 56) * Math.PI * 2
    const x = Math.cos(a)
    return [x * wide, Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 1.45 * tall + x * 0.22]
  })
const circle = (r: number, n: number): Flat[] => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r])
const LIDS = 22
const IRIS = 14

function eye(balls: BufferGeometry[]): Form {
  seed = 44
  const flat = (sides: Side[], half: number, rough: number, bend: (p: Vector3) => void, part = around(sides)): Solid => ({
    exits: (c, d) => [hit(part(c), c.x, c.y, d.x, d.y), Math.abs(d.z) > 1e-4 ? (Math.sign(d.z) * half - c.z) / d.z : 1e3],
    depth: (p) => Math.min(gap(part(), p.x, p.y), half - Math.abs(p.z)),
    rough,
    bend,
  })
  const [outer, inner, middle] = [almond(5.5, 3.25), almond(3.95, 2.0), almond(4.7, 2.62)]
  const along = (k: number): Vector3 => {
    const at = k * 56
    const [a, b] = [middle[Math.floor(at) % 56], middle[(Math.floor(at) + 1) % 56]]
    return new Vector3(a[0] + (b[0] - a[0]) * (at % 1), a[1] + (b[1] - a[1]) * (at % 1), 0)
  }
  const lids = shatter(
    Array.from({ length: LIDS }, (_, i) => along((i + 0.5 + between(-0.34, 0.34)) / LIDS).multiplyScalar(between(0.95, 1.05))),
    flat([...closed(outer), ...closed(inner)], 0.75, 1.5, (p) => (p.z += 0.5 - p.x * p.x * 0.05)),
    balls,
  )
  // The iris is a bowl: its shards lean towards the light.
  const iris = shatter(
    Array.from({ length: IRIS }, (_, i) => {
      const a = ((i + between(-0.2, 0.2)) / IRIS) * Math.PI * 2
      return new Vector3(Math.cos(a) * 1.3, Math.sin(a) * 1.3, 0)
    }),
    flat([...closed(circle(1.92, 44)), ...closed(circle(0.66, 28))], 0.26, 0.42, (p) => (p.z += Math.hypot(p.x, p.y) * 0.7 - 1.3)),
    balls,
  )
  const white = [1, -1].flatMap((side) =>
    shatter(
      [new Vector3(side * 2.5, side * 0.1 + 0.42, 0), new Vector3(side * 2.62, side * 0.1 - 0.42, 0)],
      flat([...closed(almond(3.75, 1.85)), ...closed(circle(1.25, 36))], 0.24, 0.5, (p) => (p.z -= 1.05 - Math.hypot(p.x, p.y) * 0.12)),
      balls,
    ),
  )
  return [...lids, ...iris, ...white].map((part, i) => {
    const group = i < LIDS ? 0 : i < LIDS + IRIS ? 1 : 2
    return { ...part, away: new Vector3(part.home.x, part.home.y, 0).multiplyScalar(0.03), axis: spin(), turn: group ? 0.03 : between(-0.13, 0.13), group }
  })
}

/** Every rock takes the nearest free place in the next form. */
function follow(before: Form, after: Form): Form {
  const free = [...after]
  return before.map(({ home }) => {
    let best = 0
    free.forEach((part, i) => {
      if (part.home.distanceToSquared(home) < free[best].home.distanceToSquared(home)) best = i
    })
    return free.splice(best, 1)[0]
  })
}

export function makeForms(detail: number) {
  const balls = [ball(detail), ball(Math.min(detail, 9))]
  const built = pointer(balls)
  return { balls, pointer: built, raw: follow(built, raw(balls)), eye: follow(built, eye(balls)) }
}
