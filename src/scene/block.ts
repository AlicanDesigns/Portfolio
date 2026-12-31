import { BufferAttribute, BufferGeometry, IcosahedronGeometry, Vector3 } from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { noise } from './fragments'
import type { Part } from './rock'

// The raw block of the hero, as it comes flying in: long, jagged, and broken into forty pieces
// that fit together exactly. The head is inside it.

const PIECES = 40

let seed = 5
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const between = (a: number, b: number) => a + (b - a) * random()

/** All directions from a point, evenly spread, and how they are joined. */
function ball(detail: number) {
  const g = new IcosahedronGeometry(1, detail)
  g.deleteAttribute('uv')
  g.deleteAttribute('normal')
  return mergeVertices(g, 1e-5)
}

type Solid = {
  /** How far it is from a point inside to the outside. More than one answer: the nearest counts, and edges between them get worn. */
  exits: (from: Vector3, way: Vector3) => number[]
  depth: (p: Vector3) => number
  rough: number
}

/** Breaks a solid into one piece around every seed. */
function shatter(seeds: Vector3[], solid: Solid, balls: BufferGeometry[]): Part[] {
  return seeds.map((s) => {
    const walls = seeds
      .filter((o) => o !== s)
      .map((o) => o.clone().sub(s))
      .sort((a, b) => a.lengthSq() - b.lengthSq())
      .slice(0, 16)
      .map((n) => ({ half: n.length() / 2, n: n.normalize() }))
    const home = s.clone()
    const [fine, rough] = balls.map((rays) => {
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
        p.sub(home).toArray(out, i * 3)
      }
      const g = new BufferGeometry()
      g.setAttribute('position', new BufferAttribute(out, 3))
      g.setIndex(rays.index)
      g.computeVertexNormals()
      g.setAttribute('aInfo', new BufferAttribute(info, 2))
      g.setAttribute('aWay', new BufferAttribute(way, 3))
      return g
    })
    return { home, fine, rough }
  })
}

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

/** The block: cut by many flat breaks. */
export function makeBlock(detail: number) {
  seed = 31
  const balls = [ball(detail), ball(Math.min(detail, 9))]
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
  const seeds = scatter(PIECES, () => {
    const p = new Vector3(between(-2.1, 2.1), between(-4, 4), between(-1.9, 1.9))
    return solid.depth(p) > 0.35 ? p : null
  })
  return shatter(seeds, solid, balls)
}

