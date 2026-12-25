import { BufferAttribute, BufferGeometry, IcosahedronGeometry, Vector3 } from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { HERO } from '../journey'
import { noise } from './fragments'

// The stone moon of the hero: a thick shell around the light, broken into plates that fit
// together exactly. Every plate is worked out from its neighbours: a point on its surface is
// where a ray from its middle first meets a break, the outside or the hollow inside.

export const MOON = { radius: 3.55, hollow: 2.45 }
const PLATES = 38

let seed = 11
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const between = (a: number, b: number) => a + (b - a) * random()

export type Plate = {
  geometry: BufferGeometry
  /** The same plate with fewer points, for the shadows. */
  rough: BufferGeometry
  home: Vector3
  away: Vector3
  axis: Vector3
  turn: number
}

/** All directions from a point, evenly spread, and how they are joined. */
function ball(detail: number) {
  const g = new IcosahedronGeometry(1, detail)
  g.deleteAttribute('uv')
  g.deleteAttribute('normal')
  return mergeVertices(g, 1e-5)
}

/** Where the light breaks out: towards the viewer, a little to the right. */
export const MOUTH = new Vector3(0.42, -0.12, 0.9).normalize()

export function makeShell(detail: number): Plate[] {
  seed = 11
  const seeds = Array.from({ length: PLATES }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / PLATES
    const a = i * 2.39996
    const r = Math.sqrt(1 - y * y)
    return new Vector3(Math.cos(a) * r + between(-0.24, 0.24), y + between(-0.24, 0.24), Math.sin(a) * r + between(-0.24, 0.24)).normalize()
  })
  const [fine, coarse] = [ball(detail), ball(Math.min(detail, 9))]
  // Where the line comes in from behind.
  const entry = new Vector3(1.0, -0.05, -6.7).sub(new Vector3(...HERO.at)).normalize()

  return seeds.map((s) => {
    const middle = s.clone().multiplyScalar((MOON.radius + MOON.hollow) / 2)
    const walls = seeds
      .filter((o) => o !== s)
      .sort((a, b) => b.dot(s) - a.dot(s))
      .slice(0, 13)
      .map((o) => o.clone().sub(s))
    const shape = (rays: BufferGeometry) => {
      const from = rays.attributes.position
      const out = new Float32Array(from.count * 3)
      // How far every point is from the nearest break: the lava glows there.
      const edge = new Float32Array(from.count)
      // And which way leads from it, blended where two breaks meet, so nothing shows the triangles.
      const way = new Float32Array(from.count * 3)
      const w = new Vector3()
      const d = new Vector3()
      const p = new Vector3()
      for (let i = 0; i < from.count; i++) {
        d.fromBufferAttribute(from, i)
        // A soft minimum of all distances, so edges are worn and not razor-sharp.
        let sum = 0
        const meet = (t: number) => (sum += t ** -18)
        for (const wall of walls) {
          const k = wall.dot(d)
          if (k > 1e-4) meet(-wall.dot(middle) / k)
        }
        const b = middle.dot(d)
        const c = middle.lengthSq()
        meet(-b + Math.sqrt(b * b - c + MOON.radius ** 2))
        const inside = b * b - c + MOON.hollow ** 2
        if (inside > 0 && b < 0) meet(-b - Math.sqrt(inside))
        p.copy(middle).addScaledVector(d, sum ** (-1 / 18))
        const near = walls.map((wall) => -wall.dot(p) / wall.length())
        const nearest = Math.min(...near)
        edge[i] = Math.max(nearest, 0)
        w.set(0, 0, 0)
        walls.forEach((wall, k) => w.addScaledVector(wall, -Math.exp((nearest - near[k]) * 14) / wall.length()))
        w.normalize().toArray(way, i * 3)
        // Neighbours share the same noise, so the broken faces still match.
        const [x, y, z] = [p.x, p.y, p.z]
        const push = (o: number) => noise(x * 0.9 + o, y * 0.9, z * 0.9) * 0.17 + noise(x * 2.6, y * 2.6 + o, z * 2.6) * 0.075 + noise(x * 7, y * 7, z * 7 + o) * 0.024
        out.set([x + push(11) - middle.x, y + push(37) - middle.y, z + push(71) - middle.z], i * 3)
      }
      const g = new BufferGeometry()
      g.setAttribute('position', new BufferAttribute(out, 3))
      g.setAttribute('aEdge', new BufferAttribute(edge, 1))
      g.setAttribute('aWay', new BufferAttribute(way, 3))
      g.setIndex(rays.index)
      g.computeVertexNormals()
      return g
    }
    // Close to the opening, and where the line comes in, plates have flown far. At the back the moon still holds.
    const open = Math.max(s.dot(MOUTH), 0) ** 3
    const pierced = Math.max(s.dot(entry), 0) ** 10
    const far = 0.16 + between(0, 0.34) + open * between(2.6, 4.6) + pierced * 1.6
    const away = s.clone().multiplyScalar(far)
    if (open > 0.15) {
      // Out of the way of the view, to the sides.
      const aside = s.clone().addScaledVector(MOUTH, -s.dot(MOUTH)).normalize()
      away.addScaledVector(aside, open * between(3.2, 5)).z *= 0.55
      // The words are at the bottom.
      if (away.y < 0) {
        away.y *= 0.1
        away.x -= open * 0.9
      }
    }
    return {
      geometry: shape(fine),
      rough: shape(coarse),
      home: middle,
      away,
      axis: new Vector3(between(-1, 1), between(-1, 1), between(-1, 1)).normalize(),
      turn: (0.1 + open * 1.5 + pierced * 0.6) * (random() < 0.5 ? -1 : 1),
    }
  })
}
