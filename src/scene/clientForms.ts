import { MathUtils, type Vector3 } from 'three'

// What the 6,000 beads of the clients' sculpture become, one form for each company.
// tools/client-shapes.ts makes the forms. Every form also has its own way to live.

export const COUNT = 6000
/** Time for one change of form, in seconds. */
export const FLIGHT = 1.5

type Form = {
  palette: string[]
  /** Size of a bead, turn at rest, and how far it sways (0 = it keeps turning). */
  bead: number
  turn: number
  sway: number
  /** Moves bead `p` at time `t`. It may also return a size or a brightness. */
  live?: (p: Vector3, t: number, c: number) => { size?: number; light?: number } | void
}

const answer: { size?: number; light?: number } = {}

export const FORMS: Form[] = [
  // HCLTech: a slow swell runs along an endless loop. Short, bright signals looked like flickering.
  {
    palette: ['#5b1fe0', '#7a3cff', '#2f6bff', '#18b7f5', '#2f6bff', '#7a3cff', '#5b1fe0'],
    bead: 0.0315, turn: 0.4, sway: 0,
    live: (_p, t, c) => {
      const wave = (0.5 + 0.5 * Math.cos((c * 2 - t * 0.16) * Math.PI * 2)) ** 2
      answer.size = 0.9 + wave * 0.3
      answer.light = 1 + wave * 0.18
      return answer
    },
  },
  // Gap: a pair of jeans, taking a walk.
  {
    palette: ['#24407f', '#ff8a2b', '#1a2f63', '#8fb0e6'],
    bead: 0.0205, turn: 0.2, sway: 0.42,
    live: (p, t) => {
      const down = MathUtils.clamp((0.55 - p.y) / 0.9, 0, 1)
      const a = Math.sin(t * 2.4) * 0.3 * down * Math.sign(p.x || 1)
      const y = p.y - 0.6
      p.z += Math.sin(a) * -y
      p.y = 0.6 + y * Math.cos(a) + Math.abs(Math.cos(t * 2.4)) * 0.05
    },
  },
  // Portland General Electric: the current rises through a bulb.
  {
    palette: ['#ffc526', '#8d99a8', '#3a4350'],
    bead: 0.0245, turn: 0, sway: 0,
    live: (p, t, c) => {
      if (c > 0.5) return
      const wave = (0.5 + 0.5 * Math.cos(p.y * 2.6 - t * 1.7)) ** 2
      const swell = 1 + wave * 0.045
      p.x *= swell
      p.z *= swell
      answer.size = 0.92 + wave * 0.25
      answer.light = 1 + wave * 0.25
      return answer
    },
  },
  // Norfolk Southern: a locomotive on its way. Rails that rush by looked like flickering.
  {
    palette: ['#15171c', '#2a2e36', '#8c929c', '#f4f4f1', '#4d6fa8', '#fff3c4', '#8a6a4c'],
    bead: 0.0232, turn: -0.62, sway: 0.28,
    live: (p, t) => {
      if (p.y < -0.445) p.x = MathUtils.euclideanModulo(p.x - t * 0.6 + 2.6, 5.2) - 2.6
      else p.y += Math.sin(t * 5 + p.x * 2) * 0.004
      answer.size = p.y < -0.445 ? MathUtils.clamp((2.6 - Math.abs(p.x)) * 2.5, 0, 1) : 1
      // Low over the ring of light.
      p.y -= 0.55
      answer.light = 1
      return answer
    },
  },
  // apoBank: a heart that beats.
  {
    palette: ['#b3123e', '#ff5a52'],
    bead: 0.0222, turn: 0.25, sway: 0.5,
    live: (p, t) => {
      const beat = (t * 1.05) % 1
      const pulse = Math.exp(-(((beat - 0.12) / 0.06) ** 2)) + 0.6 * Math.exp(-(((beat - 0.34) / 0.07) ** 2))
      p.multiplyScalar(1 + pulse * 0.085)
      answer.size = 1 + pulse * 0.08
      answer.light = 1 + pulse * 0.1
      return answer
    },
  },
  // George Brown College, research and innovation: an atom. Its electrons circle.
  {
    palette: ['#2b62f0', '#3f86ff', '#5b4df0', '#ffab1f'],
    bead: 0.029, turn: 0.25, sway: 0.45,
    live: (p, t, c) => {
      const ring = Math.floor(c + 0.0005)
      if (ring === 3) {
        p.multiplyScalar(1 + Math.sin(t * 2.2) * 0.04)
        answer.size = 1
        answer.light = 2 + Math.sin(t * 2.2) * 0.4
        return answer
      }
      // Two on every ring, with a tail.
      const behind = MathUtils.euclideanModulo(t * (0.2 + ring * 0.035) + ring * 0.37 - ((c - ring) / 0.49) * 1, 0.5)
      const near = Math.min(behind, 0.5 - behind)
      const head = Math.exp(-((near / 0.017) ** 2))
      answer.size = 0.78 + head * 1.5
      answer.light = 0.7 + head * 2.4 + Math.exp(-behind * 14) * 1.1
      return answer
    },
  },
]
