import { BufferGeometry, IcosahedronGeometry, Vector3 } from 'three'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { HERO } from '../journey'

// The splinters around the rocks of the hero.

let seed = 7
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const between = (a: number, b: number) => a + (b - a) * random()

// Random numbers, made once: half a million points ask for them.
const TABLE = Float32Array.from({ length: 4096 }, (_, i) => {
  const n = Math.sin(i * 127.1 + 311.7) * 43758.5453
  return n - Math.floor(n)
})
/** Smooth noise from -1 to 1. */
export function noise(x: number, y: number, z: number) {
  const i = Math.floor(x)
  const j = Math.floor(y)
  const k = Math.floor(z)
  let u = x - i
  let v = y - j
  let w = z - k
  u *= u * (3 - 2 * u)
  v *= v * (3 - 2 * v)
  w *= w * (3 - 2 * w)
  const at = Math.imul(i, 1619) + Math.imul(j, 3137) + Math.imul(k, 6971)
  const a = TABLE[at & 4095]
  const b = TABLE[(at + 3137) & 4095]
  const c = TABLE[(at + 6971) & 4095]
  const d = TABLE[(at + 10108) & 4095]
  const low = (a + (TABLE[(at + 1619) & 4095] - a) * u) * (1 - v) + (b + (TABLE[(at + 4756) & 4095] - b) * u) * v
  const high = (c + (TABLE[(at + 8590) & 4095] - c) * u) * (1 - v) + (d + (TABLE[(at + 11727) & 4095] - d) * u) * v
  return (low * (1 - w) + high * w) * 2 - 1
}

/** Splinters: one broken stone, and where its copies end up after the block breaks (place, size). */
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
