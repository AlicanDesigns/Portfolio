// Makes public/work/clients/shapes.bin: the six forms of the sculpture on the clients page.
// Run it with: node tools/client-shapes.ts
// Every form has the same number of beads, evenly spread over its surface. Each bead is
// four numbers: x, y, z and its place in the palette of that form.
import { writeFileSync } from 'node:fs'
import { BoxGeometry, BufferGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, LatheGeometry, Shape, SphereGeometry, TorusKnotGeometry, TubeGeometry, CatmullRomCurve3, Vector2, Vector3 } from 'three'
import { AXLES, WHEEL, locomotive } from '../src/scene/locomotiveModel.ts'

const COUNT = 6000
type Colour = number | ((x: number, y: number, z: number, u: number) => number)
type Piece = [BufferGeometry, Colour]

let seed = 7
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

/** Random points on the surface, the same number for every bit of area. */
function scatter(pieces: Piece[], count: number) {
  const triangles: { p: number[]; u: number[]; area: number; colour: Colour }[] = []
  for (const [shape, colour] of pieces) {
    const g = shape.index ? shape.toNonIndexed() : shape
    const p = g.attributes.position.array, uv = g.attributes.uv?.array
    for (let i = 0; i < p.length; i += 9) {
      const t = Array.from(p.slice(i, i + 9))
      const a = new Vector3(t[3] - t[0], t[4] - t[1], t[5] - t[2]).cross(new Vector3(t[6] - t[0], t[7] - t[1], t[8] - t[2])).length() / 2
      const j = (i / 3) * 2
      if (a > 0) triangles.push({ p: t, u: uv ? [uv[j], uv[j + 2], uv[j + 4]] : [0, 0, 0], area: a, colour })
    }
  }
  const sums: number[] = []
  let total = 0
  for (const t of triangles) sums.push((total += t.area))
  return Array.from({ length: count }, () => {
    const goal = random() * total
    let [low, high] = [0, sums.length - 1]
    while (low < high) {
      const middle = (low + high) >> 1
      if (sums[middle] < goal) low = middle + 1
      else high = middle
    }
    const { p, u, colour } = triangles[low]
    let [a, b] = [random(), random()]
    if (a + b > 1) [a, b] = [1 - a, 1 - b]
    const at = (k: number) => p[k] + (p[k + 3] - p[k]) * a + (p[k + 6] - p[k]) * b
    const [x, y, z] = [at(0), at(1), at(2)]
    return [x, y, z, typeof colour === 'number' ? colour : colour(x, y, z, u[0] + (u[1] - u[0]) * a + (u[2] - u[0]) * b)]
  })
}

/** Keeps points that are at least `gap` apart. */
function thin(points: number[][], gap: number) {
  const cells = new Map<string, number[][]>()
  const kept: number[][] = []
  next: for (const p of points) {
    const [i, j, k] = [0, 1, 2].map((n) => Math.floor(p[n] / gap))
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++)
      for (const q of cells.get(`${i + a},${j + b},${k + c}`) ?? []) if ((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 < gap * gap) continue next
    const key = `${i},${j},${k}`
    cells.set(key, [...(cells.get(key) ?? []), p])
    kept.push(p)
  }
  return kept
}

/** Evens the beads out: each moves to the middle of the surface around it, a few times over. */
function settle(points: number[][], sites: number[][], gap: number) {
  const size = gap * 1.6
  const name = (p: number[]) => [0, 1, 2].map((n) => Math.floor(p[n] / size))
  for (let round = 0; round < 14; round++) {
    const cells = new Map<string, number[]>()
    sites.forEach((s, i) => {
      const key = name(s).join()
      cells.set(key, [...(cells.get(key) ?? []), i])
    })
    const sums = sites.map(() => [0, 0, 0, 0])
    const owner = points.map((p) => {
      const [i, j, k] = name(p)
      let [best, near] = [-1, Infinity]
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++)
        for (const s of cells.get([i + a, j + b, k + c].join()) ?? []) {
          const d = (p[0] - sites[s][0]) ** 2 + (p[1] - sites[s][1]) ** 2 + (p[2] - sites[s][2]) ** 2
          if (d < near) [best, near] = [s, d]
        }
      if (best >= 0) [p[0], p[1], p[2], 1].forEach((n, q) => (sums[best][q] += n))
      return best
    })
    // The point of the surface closest to that middle, so beads never leave the surface.
    const closest = sites.map(() => Infinity)
    const next = [...sites]
    points.forEach((p, n) => {
      const s = owner[n]
      if (s < 0) return
      const d = [0, 1, 2].reduce((sum, q) => sum + (p[q] - sums[s][q] / sums[s][3]) ** 2, 0)
      if (d < closest[s]) [closest[s], next[s]] = [d, p]
    })
    sites = next
  }
  return sites
}

function beads(pieces: Piece[], count = COUNT) {
  const points = scatter(pieces, count * 16)
  let [low, high] = [0, 1]
  for (let i = 0; i < 14; i++) {
    const middle = (low + high) / 2
    if (thin(points, middle).length >= count) low = middle
    else high = middle
  }
  return { gap: low, points: settle(points, thin(points, low).slice(0, count), low) }
}

// --- The forms ------------------------------------------------------------

/** HCLTech: an endless loop. The place along the loop is its colour. */
const loop = (): Piece[] => [[new TorusKnotGeometry(1.0, 0.3, 420, 36, 2, 3).rotateX(-1.05), (_x, _y, _z, u) => u]]

/** Gap: a pair of jeans, with orange seams, a waistband and turned-up cuffs. */
function jeans(): Piece[] {
  const tube = (rings: number[][]) => {
    const p: number[] = []
    const side = 64
    const at = ([x, y, a, b, h = 0]: number[], i: number) => [x + Math.sign(Math.round(Math.cos(((i + 0.01) / side) * 2 * Math.PI) * 1e6)) * h + Math.cos((i / side) * 2 * Math.PI) * a, y, Math.sin((i / side) * 2 * Math.PI) * b]
    for (let r = 0; r < rings.length - 1; r++)
      for (let i = 0; i < side; i++) {
        const [a, b, c, d] = [at(rings[r], i), at(rings[r], i + 1), at(rings[r + 1], i), at(rings[r + 1], i + 1)]
        p.push(...a, ...b, ...c, ...b, ...d, ...c)
      }
    return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(p, 3))
  }
  const seam = (x: number, y: number, z: number) => {
    if (y > 1.17) return Math.hypot(x, y - 1.27) < 0.07 && z > 0 ? 1 : 2
    if (y < -1.2) return 3
    // The outer seams, the fly and the front pockets.
    if (Math.abs(z) < 0.035 && Math.abs(x) > 0.4) return 1
    if (z > 0 && y > 0.45 && Math.abs(x - 0.09 * Math.min(1, (y - 0.45) * 5)) < 0.025) return 1
    if (z > 0 && y > 0.72 && Math.abs(Math.hypot(Math.abs(x) - 0.62, y - 1.17) - 0.36) < 0.028) return 1
    return 0
  }
  const legs = [-1, 1].map((s): Piece => [tube([[s * 0.335, 0.42, 0.345, 0.37], [s * 0.36, 0.1, 0.31, 0.335], [s * 0.4, -0.5, 0.265, 0.28], [s * 0.43, -1.18, 0.255, 0.26], [s * 0.43, -1.2, 0.29, 0.3], [s * 0.43, -1.42, 0.29, 0.3]]), seam])
  return [[tube([[0, 1.37, 0.33, 0.31, 0.2], [0, 1.17, 0.34, 0.33, 0.21], [0, 0.8, 0.355, 0.375, 0.28], [0, 0.42, 0.345, 0.37, 0.335]]), seam], ...legs]
}

/** Portland General Electric: a light bulb. */
const bulb = (): Piece[] => {
  const profile = [[0.001, 1.5], [0.35, 1.45], [0.66, 1.28], [0.87, 1.0], [0.95, 0.66], [0.9, 0.32], [0.74, 0.0], [0.56, -0.26], [0.44, -0.5], [0.4, -0.7]]
  const smooth = new CatmullRomCurve3(profile.map(([x, y]) => new Vector3(x, y, 0))).getPoints(60).map((p) => new Vector2(Math.max(p.x, 0.001), p.y)).reverse()
  const screw = Array.from({ length: 49 }, (_, i) => new Vector2(0.4 + 0.045 * Math.sin((i / 48) * Math.PI * 8), -1.24 + (i / 48) * 0.52))
  return [[new LatheGeometry(smooth, 72), 0], [new LatheGeometry(screw, 72), 1], [new CylinderGeometry(0.4, 0.2, 0.18, 40).translate(0, -1.34, 0), 2]]
}

/** Norfolk Southern: a locomotive, from the model that the case studies use. */
function train(): Piece[] {
  const s = 0.166
  const { merged, axle } = locomotive()
  const put = (g: BufferGeometry) => g.clone().scale(s, s, s).translate(0, -0.42, 0)
  const colours = { paint: 0, door: 0, black: 1, steel: 2, grille: 1, gold: 3, glass: 4, lamp: 5 } as const
  return [
    ...Object.entries(colours).map(([part, c]): Piece => [put(merged[part as keyof typeof colours]), part === 'paint' || part === 'door' ? (_x, y) => (y > -0.06 && y < 0.02 ? 3 : 0) : c]),
    ...AXLES.map((x): Piece => [put(axle.clone().translate(x, WHEEL, 0)), 2]),
  ]
}
const track = (): Piece[] => [
  ...[-1, 1].map((s): Piece => [new BoxGeometry(5.2, 0.035, 0.03).translate(0, -0.46, s * 0.13), 2]),
  ...Array.from({ length: 26 }, (_, i): Piece => [new BoxGeometry(0.07, 0.03, 0.46).translate(-2.5 + i * 0.2, -0.5, 0), 6]),
]

/** apoBank, the bank for doctors and pharmacists: a heart. */
const heart = (): Piece[] => {
  const p: number[] = []
  const at = (a: number, b: number) => {
    // A heart outline, blown up into a full, round body.
    const [s, c] = [Math.sin(b), Math.cos(b)]
    const x = 16 * Math.sin(a) ** 3, y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)
    return [(x * s * 1.32) / 16, ((y + 2) * s * 1.32) / 16 - 0.05, c * 0.62 * (1 - 0.25 * Math.max(0, -Math.cos(a)))]
  }
  const [m, n] = [160, 60]
  for (let i = 0; i < m; i++)
    for (let j = 0; j < n; j++) {
      const [a, b, a2, b2] = [(i / m) * 2 * Math.PI, (j / n) * Math.PI, ((i + 1) / m) * 2 * Math.PI, ((j + 1) / n) * Math.PI]
      p.push(...at(a, b), ...at(a2, b), ...at(a, b2), ...at(a2, b), ...at(a2, b2), ...at(a, b2))
    }
  return [[new BufferGeometry().setAttribute('position', new Float32BufferAttribute(p, 3)), (x, y) => Math.min(Math.max(0.5 + y * 0.35 + x * 0.12, 0), 1)]]
}

/** George Brown College: a graduation cap with its tassel. */
const cap = (): Piece[] => {
  const cord = new CatmullRomCurve3([[0, 0.66, 0], [0.45, 0.67, 0.45], [0.86, 0.66, 0.86], [0.95, 0.5, 0.95], [0.95, 0.1, 0.95]].map((q) => new Vector3(...(q as [number, number, number]))))
  const board = new ExtrudeGeometry(new Shape([[-1.22, -1.22], [1.22, -1.22], [1.22, 1.22], [-1.22, 1.22]].map(([x, y]) => new Vector2(x, y))), { depth: 0.05, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 })
  return [
    [board.rotateX(-Math.PI / 2).translate(0, 0.52, 0), 0],
    [new LatheGeometry([[0.86, -0.62], [0.84, -0.3], [0.78, 0.1], [0.72, 0.5]].map(([x, y]) => new Vector2(x, y)), 72), (_x, y) => (y < -0.48 ? 1 : 2)],
    [new SphereGeometry(0.1, 20, 12).scale(1, 0.6, 1).translate(0, 0.65, 0), 1],
    [new TubeGeometry(cord, 60, 0.035, 10), 1],
    [new CylinderGeometry(0.07, 0.13, 0.55, 20).translate(0.95, -0.2, 0.95), 1],
  ]
}


/** The same order everywhere: in layers from the top down, and around in each layer. So beads travel short, calm ways. */
const order = (points: number[][]) => {
  const byHeight = [...points].sort((a, b) => b[1] - a[1])
  const layer = 140
  return Array.from({ length: Math.ceil(points.length / layer) }, (_, i) => byHeight.slice(i * layer, (i + 1) * layer).sort((a, b) => Math.atan2(a[2], a[0]) - Math.atan2(b[2], b[0]))).flat()
}

const forms = [beads(loop()), beads(jeans()), beads(bulb()), null, beads(heart()), beads(cap())]
const rails = beads(track(), 760)
const engine = beads(train(), COUNT - 760)
forms[3] = { gap: engine.gap, points: [...engine.points, ...rails.points] }

const out = new Int16Array(forms.length * COUNT * 4)
forms.forEach((form, f) => {
  console.log(f, form!.points.length, form!.gap.toFixed(4))
  order(form!.points).forEach((p, i) => out.set([p[0] * 8000, p[1] * 8000, p[2] * 8000, p[3] * 1000].map(Math.round), (f * COUNT + i) * 4))
})
writeFileSync('public/work/clients/shapes.bin', new Uint8Array(out.buffer))
