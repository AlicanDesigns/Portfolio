// Carves the stone head of the hero: `node tools/carve-head.mjs` writes public/hero/head.bin.
// The head is described with soft, blended shapes (see head()), turned into a shell of stone,
// and broken into plates that fit together exactly. Only needed again when the sculpture changes.
import { writeFileSync } from 'node:fs'
import { MeshoptSimplifier as simplifier } from 'three/addons/libs/meshopt_simplifier.module.js'

const { abs, exp, hypot, max, min, sqrt, cos } = Math
const clamp = (x, a = 0, b = 1) => min(max(x, a), b)
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
/** Size of the head in the scene, and how thick the stone is. */
const SCALE = 2.75
const THICK = 0.2
const PLATES = 34
/** Add `draft` for a quick, coarse look. */
const STEP = process.argv[2] === 'draft' ? 0.024 : 0.0155

// ---- The sculpture. The face looks along z, y is up.
let [x, y, z] = [0, 0, 0]
const el = (cx, cy, cz, rx, ry, rz) => {
  const [a, b, c] = [x - cx, y - cy, z - cz]
  const k = hypot(a / rx, b / ry, c / rz)
  return (k * (k - 1)) / max(hypot(a / (rx * rx), b / (ry * ry), c / (rz * rz)), 1e-4)
}
const cap = (ax, ay, az, bx, by, bz, r1, r2) => {
  const [ex, ey, ez, px, py, pz] = [bx - ax, by - ay, bz - az, x - ax, y - ay, z - az]
  const h = clamp((px * ex + py * ey + pz * ez) / (ex * ex + ey * ey + ez * ez))
  return hypot(px - ex * h, py - ey * h, pz - ez * h) - (r1 + (r2 - r1) * h)
}
const add = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25 }
const cut = (a, b, k) => -add(-a, b, k)
function head(qx, qy, qz) {
  ;[x, y, z] = [sqrt(qx * qx + 0.0009) - 0.012, qy, qz]
  // Skull, jaw, cheeks.
  let d = el(0, 0.36, -0.14, 0.77, 0.8, 0.97)
  d = add(d, el(0, -0.2, 0.2, 0.6, 0.86, 0.66), 0.25)
  d = add(d, cap(0.47, -0.5, 0, 0.13, -0.98, 0.56, 0.15, 0.15), 0.22)
  d = add(d, el(0, -1, 0.62, 0.2, 0.15, 0.17), 0.16)
  d = add(d, el(0.4, -0.16, 0.5, 0.24, 0.17, 0.22), 0.3)
  d = add(d, el(0.3, -0.45, 0.42, 0.24, 0.3, 0.24), 0.25)
  d = add(d, el(0, -0.6, 0.62, 0.32, 0.26, 0.27), 0.2)
  // Brows, eye sockets and closed eyes.
  d = add(d, cap(0.12, 0.15, 0.77, 0.44, 0.2, 0.56, 0.08, 0.05), 0.26)
  d = cut(d, el(0.29, 0, 0.9, 0.2, 0.115, 0.2), 0.14)
  d = add(d, el(0.285, -0.015, 0.625, 0.185, 0.13, 0.17), 0.04)
  const lid = y + 0.055 - 0.8 * (x - 0.285) ** 2
  d += 0.014 * exp(-lid * lid * 2500) * smooth(0.2, 0.12, abs(x - 0.285)) * smooth(0.6, 0.72, z)
  const fold = y - 0.085 + 0.9 * (x - 0.29) ** 2
  d += 0.008 * exp(-fold * fold * 2800) * smooth(0.19, 0.1, abs(x - 0.29)) * smooth(0.55, 0.68, z)
  // Nose.
  let n = cap(0, 0.16, 0.74, 0, -0.3, 1.02, 0.05, 0.07)
  n = add(n, el(0, -0.33, 1, 0.085, 0.075, 0.09), 0.06)
  n = add(n, el(0.1, -0.36, 0.92, 0.075, 0.065, 0.1), 0.05)
  d = add(d, n, 0.13)
  d = cut(d, el(0.055, -0.42, 0.97, 0.03, 0.03, 0.05), 0.03)
  // Lips.
  d = add(d, el(0.05, -0.572, 0.84, 0.17, 0.058, 0.1), 0.07)
  d = add(d, el(0, -0.682, 0.84, 0.15, 0.066, 0.105), 0.07)
  d = cut(d, el(0, -0.79, 0.88, 0.13, 0.035, 0.06), 0.09)
  d += 0.03 * exp(-(((y + 0.626 - 0.25 * x * x) * 34) ** 2)) * smooth(0.27, 0.12, x) * smooth(0.6, 0.75, z)
  d += 0.012 * exp(-(((x - 0.215) / 0.035) ** 2) - ((y + 0.625) / 0.035) ** 2) * smooth(0.55, 0.65, z)
  d = cut(d, cap(0, -0.44, 0.95, 0, -0.52, 0.94, 0.018, 0.025), 0.04)
  // Ears, close to the head.
  const [px, py, pz] = [x, y, z]
  const [ex, ey, ez] = [x - 0.725, y + 0.08, z + 0.12]
  const [tx, tz] = [0.9 * ex - 0.43 * ez, 0.43 * ex + 0.9 * ez]
  ;[x, y, z] = [tx, 0.97 * ey - 0.24 * tz, 0.24 * ey + 0.97 * tz]
  const ear = cut(el(0, 0, 0, 0.055, 0.215, 0.13), el(0.055, 0.02, 0.02, 0.04, 0.14, 0.075), 0.04)
  ;[x, y, z] = [px, py, pz]
  d = add(d, ear, 0.07)
  // Neck.
  d = add(d, cap(0, -0.7, -0.3, 0, -1.9, -0.42, 0.42, 0.5), 0.2)
  return add(d, cap(0.42, -0.45, -0.25, 0.1, -1.75, 0.02, 0.09, 0.1), 0.18)
}

// ---- Noise for the breaks.
const fract = (v) => v - Math.floor(v)
const hash = (i, j, k) => fract(Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453)
function noise(a, b, c) {
  const [i, j, k] = [Math.floor(a), Math.floor(b), Math.floor(c)]
  const [u, v, w] = [a - i, b - j, c - k].map((t) => t * t * (3 - 2 * t))
  let sum = 0
  for (let n = 0; n < 8; n++) sum += hash(i + (n & 1), j + ((n >> 1) & 1), k + (n >> 2)) * (n & 1 ? u : 1 - u) * (n & 2 ? v : 1 - v) * (n & 4 ? w : 1 - w)
  return sum * 2 - 1
}
const jag = (a, b, c, o) => noise(a * 2.4 + o, b * 2.4, c * 2.4) * 0.085 + noise(a * 7 + o, b * 7, c * 7) * 0.026 + noise(a * 19, b * 19 + o, c * 19) * 0.009
const warp = (a, b, c) => [a + jag(a, b, c, 11), b + jag(a, b, c, 37), c + jag(a, b, c, 71)]

let seed = 9
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const between = (a, b) => a + (b - a) * random()
/** Where the plates are: evenly spread over the head. The face gets a few large ones. */
const seeds = [[-0.06, -0.24, 0.86], [0.2, 0.5, 0.66], [0.36, -0.86, 0.36]]
while (seeds.length < PLATES) {
  let [best, far] = [null, -1]
  for (let n = 0; n < 400; n++) {
    const p = [between(-0.85, 0.85), between(-1.8, 1.2), between(-1.2, 1)]
    if (abs(head(...p) + THICK / 2) > 0.04) continue
    const wide = p[2] > 0.2 && p[1] < 0.6 && p[1] > -1.1 ? 0.56 : p[1] > 0.45 ? 1.25 : 1
    const d = min(...seeds.map((s) => hypot(s[0] - p[0], s[1] - p[1], s[2] - p[2]))) * wide
    if (d > far) [best, far] = [p, d]
  }
  seeds.push(best)
}
/** How far a spot is from the nearest break, inside plate s. Below zero it belongs to another plate. */
function breaks(s, p, [a, b, c] = warp(...p)) {
  let [near, way] = [9, null]
  for (const o of seeds) {
    if (o === s) continue
    const n = [o[0] - s[0], o[1] - s[1], o[2] - s[2]]
    const l = hypot(...n)
    const d = l / 2 - ((a - s[0]) * n[0] + (b - s[1]) * n[1] + (c - s[2]) * n[2]) / l
    if (d < near) [near, way] = [d, [-n[0] / l, -n[1] / l, -n[2] / l]]
  }
  // The neck ends in a break too.
  const low = b + 1.62 + 0.1 * a
  return low < near ? [low, [0, 1, 0]] : [near, way]
}

// ---- One plate: the points where its surface passes through a grid, and the skin between them.
const LOW = [-0.92, -1.9, -1.24]
const N = [Math.ceil(1.84 / STEP), Math.ceil(3.15 / STEP), Math.ceil(2.42 / STEP)]
const at = (i, j, k) => i + N[0] * (j + N[1] * k)
const spot = (i, j, k) => [LOW[0] + i * STEP, LOW[1] + j * STEP, LOW[2] + k * STEP]
const field = new Float32Array(N[0] * N[1] * N[2])
for (let k = 0; k < N[2]; k++) for (let j = 0; j < N[1]; j++) for (let i = 0; i < N[0]; i++) field[at(i, j, k)] = head(...spot(i, j, k))
const shell = (h) => max(h, -h - THICK)
// The jagged breaks are the same for all plates, so they are worked out once.
const bent = new Float32Array(field.length * 3)
for (let id = 0; id < field.length; id++) if (shell(field[id]) < STEP * 3) bent.set(warp(...spot(id % N[0], Math.floor(id / N[0]) % N[1], Math.floor(id / (N[0] * N[1])))), id * 3)

const slope = (f, p, e = 0.004) => {
  const g = [0, 1, 2].map((a) => { const [q, r] = [[...p], [...p]]; q[a] += e; r[a] -= e; return f(q) - f(r) })
  const l = hypot(...g) || 1
  return g.map((v) => v / l)
}
/** Where the moon stands, seen from the head, and how much of it a spot on the face can see. */
const MOON = [-0.5, 0.52, 0.69]
function moonlight(p, n) {
  let light = 1
  for (let t = 0.03; t < 0.9; t += max(0.012, t * 0.09)) light = min(light, (9 * head(p[0] + n[0] * 0.012 + MOON[0] * t, p[1] + n[1] * 0.012 + MOON[1] * t, p[2] + n[2] * 0.012 + MOON[2] * t)) / t)
  return smooth(0, 1, light)
}
/** How open a spot is: folds and corners are darker. */
function openness(p, n) {
  let shut = 0
  for (const t of [0.02, 0.05, 0.1, 0.18, 0.3]) shut += (max(t - head(p[0] + n[0] * t, p[1] + n[1] * t, p[2] + n[2] * t), 0) / t) * 0.32
  return clamp(1 - shut)
}
await simplifier.ready
const plates = []
for (const s of seeds) {
  const inside = new Float32Array(field.length).fill(NaN)
  const value = (i, j, k) => {
    const id = at(i, j, k)
    let v = inside[id]
    if (v !== v) {
      const h = shell(field[id])
      v = h > STEP * 3 ? h : max(h, -breaks(s, null, bent.subarray(id * 3, id * 3 + 3))[0])
      inside[id] = v
    }
    return v
  }
  const reach = Math.ceil(0.95 / STEP)
  const mid = s.map((v, a) => Math.round((v - LOW[a]) / STEP))
  const [lo, hi] = [mid.map((v) => max(v - reach, 0)), mid.map((v, a) => min(v + reach, N[a] - 2))]
  const [points, ids, tris] = [[], new Map(), []]
  for (let k = lo[2]; k < hi[2]; k++) for (let j = lo[1]; j < hi[1]; j++) for (let i = lo[0]; i < hi[0]; i++) {
    if (abs(shell(field[at(i, j, k)])) > THICK) continue
    const c = []
    for (let n = 0; n < 8; n++) c.push(value(i + (n & 1), j + ((n >> 1) & 1), k + (n >> 2)))
    if (c.every((v) => v < 0) || c.every((v) => v >= 0)) continue
    const sum = [0, 0, 0]
    let many = 0
    for (let n = 0; n < 8; n++) for (const b of [1, 2, 4]) {
      if (n & b || c[n] < 0 === c[n | b] < 0) continue
      const t = c[n] / (c[n] - c[n | b])
      sum[0] += (n & 1) + (b === 1 ? t : 0); sum[1] += ((n >> 1) & 1) + (b === 2 ? t : 0); sum[2] += (n >> 2) + (b === 4 ? t : 0)
      many++
    }
    ids.set(at(i, j, k), points.length)
    points.push([LOW[0] + (i + sum[0] / many) * STEP, LOW[1] + (j + sum[1] / many) * STEP, LOW[2] + (k + sum[2] / many) * STEP])
  }
  for (const id of ids.keys()) {
    const [i, j, k] = [id % N[0], Math.floor(id / N[0]) % N[1], Math.floor(id / (N[0] * N[1]))]
    const v = value(i, j, k) < 0
    for (const [a, b, c] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]]]) {
      if (v === value(i + a[0], j + a[1], k + a[2]) < 0) continue
      const q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([m, n]) => ids.get(at(i - b[0] * m - c[0] * n, j - b[1] * m - c[1] * n, k - b[2] * m - c[2] * n)))
      if (q.some((w) => w === undefined)) continue
      tris.push(...(v ? [q[0], q[1], q[2], q[0], q[2], q[3]] : [q[0], q[2], q[1], q[0], q[3], q[2]]))
    }
  }
  // Exact places and directions on the outside, where the face is.
  const normals = [], info = [], ways = [], shades = [], looks = []
  for (const p of points) {
    const h = head(...p)
    const [near, way] = breaks(s, p)
    const parts = [[h, () => slope((q) => head(...q), p)], [-h - THICK, () => slope((q) => -head(...q), p)], [-near, () => slope((q) => -breaks(s, q)[0], p)]]
    const top = max(...parts.map((v) => v[0]))
    const n = [0, 0, 0]
    for (const [v, f] of parts) {
      const w = exp((v - top) / 0.004)
      if (w > 0.01) f().forEach((c, a) => (n[a] += c * w))
    }
    if (top === h) { const g = slope((q) => head(...q), p); for (let a = 0; a < 3; a++) p[a] -= g[a] * h }
    const l = hypot(...n) || 1
    const m = n.map((c) => c / l)
    normals.push(...m)
    const shade = top === h ? [moonlight(p, m), openness(p, m)] : [0, 0.5]
    shades.push(...shade)
    looks.push(...m, ...shade)
    info.push(max(near, 0) * SCALE, max(-h, 0) * SCALE)
    ways.push(...way)
  }
  const flat = new Float32Array(points.flat())
  const index = new Uint32Array(tris)
  const nets = [[0.0022, 0.02], [0.012, 0.002]].map(([error, goal]) => simplifier.simplifyWithAttributes(index, flat, 3, new Float32Array(looks), 5, goal === 0.02 ? [0.02, 0.02, 0.02, 0.012, 0.012] : [0, 0, 0, 0, 0], null, Math.ceil((index.length * goal) / 3) * 3, error, ['ErrorAbsolute'])[0])
  // Only the points that are still in use.
  const used = new Map()
  const [fine, rough] = nets.map((net) => [...net].map((i) => (used.has(i) ? used.get(i) : (used.set(i, used.size), used.size - 1))))
  plates.push({ s, used: [...used.keys()], points, normals, info, ways, shades, fine, rough })
}

// ---- The file: a short list of the plates, then all points, then how they are joined.
const list = plates.map(({ s, used, fine, rough }) => ({ home: s.map((v) => +(v * SCALE).toFixed(4)), points: used.length, fine: fine.length, rough: rough.length }))
const text = Buffer.from(JSON.stringify(list))
const pad = (n) => (4 - (n % 4)) % 4
const count = plates.reduce((n, p) => n + p.used.length, 0)
const joined = plates.reduce((n, p) => n + p.fine.length + p.rough.length, 0)
const start = 4 + text.length + pad(text.length)
const out = Buffer.alloc(start + count * 20 + joined * 2)
out.writeUInt32LE(text.length, 0)
text.copy(out, 4)
let o = start
const byte = (v) => { out.writeInt8(Math.round(clamp(v, -1, 1) * 127), o); o++ }
for (const { s, used, points, normals, info, ways, shades } of plates) for (const i of used) {
  for (let a = 0; a < 3; a++) { out.writeInt16LE(Math.round((points[i][a] - s[a]) * SCALE * 8000), o); o += 2 }
  for (let a = 0; a < 2; a++) out.writeUInt8(Math.round(shades[i * 2 + a] * 255), o++)
  for (let a = 0; a < 2; a++) { out.writeUInt16LE(Math.round(min(info[i * 2 + a], 6) * 10000), o); o += 2 }
  for (let a = 0; a < 3; a++) byte(normals[i * 3 + a])
  o++
  for (let a = 0; a < 3; a++) byte(ways[i * 3 + a])
  o++
}
for (const { fine, rough } of plates) for (const i of [...fine, ...rough]) { out.writeUInt16LE(i, o); o += 2 }
writeFileSync('public/hero/head.bin', out)
console.log(`${plates.length} plates, ${count} points, ${joined / 3} triangles, ${(out.length / 1024).toFixed(0)} KB`, max(...plates.map((p) => p.used.length)))
