import { CatmullRomCurve3, MathUtils, Vector3 } from 'three'

// The shape of the hero: one enormous wave, made of thousands of threads that all run the same way.
// Near the visitor it lies flat like a sea. Further on it rises on the right, curls over and becomes a
// tunnel. The ride goes through that tunnel, along the one thread that is the line of light.

/** The middle of the tunnel, from behind the visitor to high over the valley of the first project. */
const way = new CatmullRomCurve3([
  [15, -1.6, 27], [11.5, -1.2, 12], [7.6, -0.4, -3], [3.6, 1, -18], [-5, 5, -34], [-20, 11, -49], [-36, 15.6, -61], [-45, 15.4, -74], [-45, 9, -90], [-43, 2, -102],
].map(([x, y, z]) => new Vector3(x, y, z)))
way.arcLengthDivisions = 800
const WAVE_LENGTH = way.getLength()
export const wayAt = (d: number, target = new Vector3()) => way.getPointAt(MathUtils.clamp(d / WAVE_LENGTH, 0, 1), target)

/** The width of the part that curls, and how far the flat part reaches. */
export const CURL = 31
const FULL = 5.1
const STEPS = 8
const POWER = 1.22
const key = (d: number, list: number[][]) => {
  let i = 0
  while (i < list.length - 2 && d > list[i + 1][0]) i++
  return MathUtils.lerp(list[i][1], list[i + 1][1], MathUtils.smootherstep(d, list[i][0], list[i + 1][0]))
}
/** How far it is rolled up, in radians. */
export const rollAt = (d: number) => key(d, [[8, 0.12], [47, FULL], [104, FULL - 0.3], [128, 2.4]])
export const seaAt = (d: number) => key(d, [[20, 62], [62, 15], [100, 9]])

/** A place on the section, `a` along it: negative on the flat part, positive on the part that curls. */
function section(a: number, roll: number): [number, number] {
  if (a <= 0) return [a, 0]
  let x = 0, y = 0
  for (let i = 0; i < STEPS; i++) {
    const turn = roll * (((i + 0.5) / STEPS) * (a / CURL)) ** POWER
    x += Math.cos(turn)
    y += Math.sin(turn)
  }
  return [(x * a) / STEPS, (y * a) / STEPS]
}
/** The middle of the tunnel on that section. */
const MIDDLE = (() => {
  let [x, y] = [0, 0]
  for (let i = 0; i < 40; i++) {
    const p = section((i / 39) * CURL, FULL)
    x += p[0] / 40
    y += p[1] / 40
  }
  return [x, y]
})()

const ahead = new Vector3()
/** To the right of the way, level. */
export const sideAt = (d: number, target = new Vector3()) => {
  way.getTangentAt(MathUtils.clamp(d / WAVE_LENGTH, 0, 1), ahead)
  return target.set(-ahead.z, 0, ahead.x).normalize()
}
/** Where a place on the calm wave is in space: `a` along the section, `d` along the way. */
export function placeAt(a: number, d: number, target = new Vector3()) {
  const [x, y] = section(a, rollAt(d)), side = sideAt(d)
  wayAt(d, target).addScaledVector(side, x - MIDDLE[0])
  target.y += y - MIDDLE[1]
  return target
}
/** Where the thread that is the line of light runs. */
export const LINE_AT = 3.4
export function lineAt(d: number): [number, number, number] {
  const roll = rollAt(d), [x, y] = section(LINE_AT, roll)
  const turn = roll * (LINE_AT / CURL) ** POWER, lift = 0.5
  const p = wayAt(d), side = sideAt(d)
  p.addScaledVector(side, x - MIDDLE[0] - Math.sin(turn) * lift)
  p.y += y - MIDDLE[1] + Math.cos(turn) * lift
  // Deep in the tunnel it leaves the others and flies ahead, just below the middle.
  const free = MathUtils.smootherstep(d, 44, 72)
  if (free > 0) p.lerp(wayAt(d, ahead).setY(ahead.y - 1.5), free)
  return [p.x, p.y, p.z]
}

/** The same in a shader. */
export const waveCode = /* glsl */ `
  const float CURL = ${CURL.toFixed(1)};
  vec2 section(float a, float roll) {
    if (a <= 0.0) return vec2(a - ${MIDDLE[0].toFixed(3)}, ${(-MIDDLE[1]).toFixed(3)});
    vec2 p = vec2(0.0);
    float share = roll * pow(a / CURL, ${POWER});
    for (int i = 0; i < ${STEPS}; i++) {
      float turn = share * pow((float(i) + 0.5) / ${STEPS}.0, ${POWER});
      p += vec2(cos(turn), sin(turn));
    }
    return p * a / ${STEPS}.0 - vec2(${MIDDLE[0].toFixed(3)}, ${MIDDLE[1].toFixed(3)});
  }
`
