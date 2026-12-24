import { MathUtils, Vector2, Vector4 } from 'three'

// The skeleton of the hand below the surface. It lies in the plane of the surface:
// - every bone is a rounded cone, given by its two ends: across, down, height, thickness
// - the tip of the index finger goes where it is told, and the arm follows from outside the picture
// - a pose says how far each finger is bent

type Finger = [number, number, number]
export type Pose = { fingers: [Finger, Finger, Finger, Finger]; thumb: Finger; spread: number }

export const POSES = {
  /** Reaching for something, relaxed. */
  reach: { fingers: [[0, 0.12, 0.1], [0.2, 0.32, 0.22], [0.3, 0.42, 0.3], [0.24, 0.36, 0.26]], thumb: [0.7, 0.1, 0.15], spread: 1.5 },
  point: { fingers: [[-0.02, 0.05, 0.04], [1.15, 1.35, 0.7], [1.25, 1.4, 0.7], [1.2, 1.35, 0.7]], thumb: [0.2, 0.5, 0.5], spread: 0.3 },
  open: { fingers: [[-0.08, 0.05, 0.05], [-0.06, 0.05, 0.05], [-0.04, 0.06, 0.06], [-0.02, 0.08, 0.06]], thumb: [0.95, 0, 0.05], spread: 1.7 },
  pinch: { fingers: [[0.5, 0.75, 0.4], [0.3, 0.4, 0.25], [0.2, 0.3, 0.2], [0.1, 0.25, 0.2]], thumb: [0.12, -0.25, 0], spread: 1.1 },
  swipe: { fingers: [[0.02, 0.1, 0.08], [0.02, 0.1, 0.08], [1.1, 1.35, 0.7], [1.15, 1.35, 0.7]], thumb: [0.25, 0.45, 0.45], spread: 0.15 },
  fist: { fingers: [[1.25, 1.5, 0.8], [1.3, 1.5, 0.8], [1.3, 1.5, 0.8], [1.25, 1.5, 0.8]], thumb: [0.15, 0.6, 0.6], spread: 0 },
} satisfies Record<string, Pose>

/** From the thumb side: where the knuckle is, how it leans, the length of the three bones, how thick it is. */
const FINGERS = [
  { at: [22, 6.9], lean: 0.1, bones: [12.4, 8.2, 6.2], thick: 2.6 },
  { at: [23.2, 2.1], lean: 0.02, bones: [13.8, 9.4, 6.6], thick: 2.65 },
  { at: [22, -2.7], lean: -0.06, bones: [12.8, 8.8, 6.3], thick: 2.5 },
  { at: [19.4, -7], lean: -0.15, bones: [10, 6.3, 5.4], thick: 2.15 },
] as const

export const BONES = 22

export function makeHand() {
  const a = Array.from({ length: BONES }, () => new Vector4())
  const b = Array.from({ length: BONES }, () => new Vector4())
  const now: Pose = JSON.parse(JSON.stringify(POSES.reach))
  const tip = new Vector2()
  let n = 0
  const bone = (x0: number, y0: number, h0: number, r0: number, x1: number, y1: number, h1: number, r1: number) => {
    a[n].set(x0, y0, h0, r0)
    b[n++].set(x1, y1, h1, r1)
  }
  /** One finger, bent step by step. Returns where its tip is. */
  const finger = (x: number, y: number, h: number, lean: number, bend: Finger, bones: readonly number[], thick: number) => {
    let fold = -0.1
    let r = thick
    bones.forEach((length, i) => {
      fold += bend[i]
      const go = Math.cos(fold) * length
      const nx = x + Math.cos(lean) * go
      const ny = y + Math.sin(lean) * go
      const nh = h - Math.sin(fold) * length
      const nr = r * (i === 0 ? 0.9 : i === 1 ? 0.92 : 0.84)
      bone(x, y, h, r, nx, ny, nh, nr)
      x = nx
      y = ny
      h = nh
      r = nr
    })
    return [x, y]
  }

  return {
    a,
    b,
    /** Moves towards a pose, `share` of the way. */
    bend(to: Pose, share: number) {
      now.fingers.forEach((finger, i) => finger.forEach((_, j) => (finger[j] = MathUtils.lerp(finger[j], to.fingers[i][j], share))))
      now.thumb.forEach((_, j) => (now.thumb[j] = MathUtils.lerp(now.thumb[j], to.thumb[j], share)))
      now.spread = MathUtils.lerp(now.spread, to.spread, share)
    },
    /** Places the hand: the index finger at (x, z), the arm coming from (fromX, fromZ), all of it `lift` high. */
    place(x: number, z: number, fromX: number, fromZ: number, lift: number, press: number, time: number, size: number) {
      n = 0
      const idle = (i: number) => Math.sin(time * 1.1 + i * 0.9) * 0.045 + Math.sin(time * 0.43 + i * 1.7) * 0.04
      let last = [0, 0]
      FINGERS.forEach(({ at, lean, bones, thick }, i) => {
        const [c0, c1, c2] = now.fingers[i]
        const end = finger(at[0], at[1], 0.4, lean * now.spread, [c0 + idle(i) + (i ? 0 : press * 0.3), c1 + idle(i) * 0.8, c2], bones, thick)
        if (i === 0) last = end
        // The back of the hand: one bone from the wrist to each knuckle.
        bone(1.5, at[1] * 0.45, -1.1, 4, at[0] - 0.6, at[1], -0.35, 3.15)
      })
      const [t0, t1, t2] = now.thumb
      const turn = 0.45 + t0 * 0.62
      const bx = 5 + Math.cos(turn) * 10.5
      const by = 4.6 + Math.sin(turn) * 10.5
      bone(4, 3.4, -1.6, 4.6, bx, by, -1, 3.3)
      const t = turn - 0.3 - t1 * 0.5
      const mx = bx + Math.cos(t) * 7.6
      const my = by + Math.sin(t) * 7.6
      bone(bx, by, -1, 3.2, mx, my, -1.2 - t1 * 1.4, 2.75)
      bone(mx, my, -1.2 - t1 * 1.4, 2.75, mx + Math.cos(t - 0.12 - t2 * 0.6) * 5.6, my + Math.sin(t - 0.12 - t2 * 0.6) * 5.6, -1.4 - t2 * 2, 2.35)
      // The arm.
      bone(4, 0, -1.6, 5.2, -14, 0, -2, 5.6)
      bone(-14, 0, -2, 5.6, -90, 0, -1.6, 9)

      // From the hand's own space into the surface: the fingertip ends up at (x, z).
      const angle = Math.atan2(z - fromZ, x - fromX) + Math.sin(time * 0.5) * 0.03
      const c = Math.cos(angle) * size
      const s = Math.sin(angle) * size
      const ox = x - (last[0] * c + last[1] * s)
      const oz = z - (last[0] * s - last[1] * c)
      for (let i = 0; i < BONES; i++)
        for (const p of [a[i], b[i]]) {
          if (i >= n) p.set(0, 0, -99, 0.01)
          else p.set(ox + p.x * c + p.y * s, oz + p.x * s - p.y * c, p.z * size + lift - press * 1.2, p.w * size)
        }
      tip.set(x, z)
    },
  }
}
