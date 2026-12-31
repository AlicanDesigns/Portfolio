import { BoxGeometry, BufferAttribute, BufferGeometry, MathUtils, Quaternion, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// The steel towers of the power line. They stand in the first project, and in the mirror of the hero.

export const TOWER = 15.4
/** Half the width of a tower at a height. It narrows quickly, then hardly at all. */
const half = (y: number) => MathUtils.lerp(1.75, 0.42, Math.min(y / 9.2, 1)) - Math.max(0, y - 9.2) * 0.022
/** The arms: height, and how far they reach to both sides. */
export const ARMS: [number, number][] = [[10.2, 3.1], [12, 3.9], [13.8, 2.7]]

/** One tower of steel struts. aUp says how high each point is, for the light that climbs it. */
export const tower = (() => {
  let made: BufferGeometry | null = null
  return () => {
    if (made) return made
    const parts: BufferGeometry[] = []
    const a = new Vector3()
    const b = new Vector3()
    const strut = (from: number[], to: number[], thick: number) => {
      a.fromArray(from)
      b.fromArray(to)
      const bar = new BoxGeometry(thick, a.distanceTo(b) + thick * 0.5, thick)
      const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize())
      parts.push(bar.applyQuaternion(turn).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2))
    }
    const levels = [0, 2.6, 4.9, 6.9, 8.6, 10.2, 11.1, 12, 12.9, 13.8, TOWER]
    for (let i = 0; i < levels.length - 1; i++) {
      const [y0, y1] = [levels[i], levels[i + 1]]
      const [w0, w1] = [half(y0), i === levels.length - 2 ? 0.05 : half(y1)]
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
        strut([sx * w0, y0, sz * w0], [sx * w1, y1, sz * w1], 0.11)
        // Each side of the tower: a cross, and a bar on top.
        const [tx, tz] = [-sz, sx]
        strut([sx * w0, y0, sz * w0], [tx * w1, y1, tz * w1], 0.055)
        strut([tx * w0, y0, tz * w0], [sx * w1, y1, sz * w1], 0.055)
        strut([sx * w1, y1, sz * w1], [tx * w1, y1, tz * w1], 0.055)
      }
    }
    for (const [y, reach] of ARMS)
      for (const side of [-1, 1]) {
        const w = half(y)
        const end = [0, y + 0.12, side * reach]
        for (const sx of [-1, 1]) {
          strut([sx * w, y, side * w], end, 0.07)
          strut([sx * w, y + 0.85, side * w], end, 0.06)
          for (const k of [0.3, 0.6]) {
            const low = [sx * w * (1 - k), MathUtils.lerp(y, end[1], k), side * MathUtils.lerp(w, reach, k)]
            strut(low, [low[0], MathUtils.lerp(y + 0.85, end[1], k), low[2]], 0.045)
          }
        }
      }
    made = mergeGeometries(parts)!
    const p = made.attributes.position
    made.setAttribute('aUp', new BufferAttribute(Float32Array.from({ length: p.count }, (_, i) => p.getY(i) / TOWER), 1))
    return made
  }
})()
