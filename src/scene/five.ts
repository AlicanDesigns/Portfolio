// A cube in five dimensions. It has 32 corners and 80 edges.
// It turns in directions we do not have, and what hangs in the air is its shadow in our three.
// That is why it seems to pass through itself: the inside comes out, and the outside goes in.

export const CORNERS = 32
/** Every edge joins two corners that differ in one direction. */
export const EDGES: [number, number, number][] = []
for (let a = 0; a < CORNERS; a++) for (let axis = 0; axis < 5; axis++) if (!(a & (1 << axis))) EDGES.push([a, a | (1 << axis), axis])

/** The planes it turns in, and how fast. The last two directions are the ones outside our space. */
const TURNS: [number, number, number][] = [[0, 3, 0.31], [1, 4, 0.23], [2, 3, -0.19], [0, 4, 0.17], [1, 2, 0.13], [3, 4, 0.11]]
const EYE = 2.1
const corner = new Float32Array(5)

/** Writes the corners at this turn: x, y, z, and how near each one is in the hidden directions, 0 to 1. */
export function shadow(turn: number, luck: number, out: Float32Array) {
  for (let i = 0; i < CORNERS; i++) {
    for (let k = 0; k < 5; k++) corner[k] = (i & (1 << k) ? 1 : -1) / Math.sqrt(5)
    TURNS.forEach(([a, b, speed], k) => {
      const angle = turn * speed + luck * (k + 1) * 2.4, c = Math.cos(angle), s = Math.sin(angle)
      const x = corner[a], y = corner[b]
      corner[a] = x * c - y * s
      corner[b] = x * s + y * c
    })
    const five = EYE / (EYE - corner[4])
    const four = EYE / (EYE - corner[3] * five)
    const size = five * four * 0.72
    out[i * 4] = corner[0] * size
    out[i * 4 + 1] = corner[1] * size
    out[i * 4 + 2] = corner[2] * size
    out[i * 4 + 3] = Math.min(Math.max((five * four - 0.45) / 1.9, 0), 1)
  }
}
