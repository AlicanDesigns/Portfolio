import { CatmullRomCurve3, MathUtils, Vector3 } from 'three'

// Everything that shapes the ride lives here: where the line goes, where the
// camera goes, and how far along each one is at a given scroll position (0 to 1).

const points = (list: number[][]) => list.map(([x, y, z]) => new Vector3(x, y, z))

export const line = new CatmullRomCurve3(
  points([
    [0, 14, 0],
    [0.2, 7, 0],
    [-1.5, 2.4, 0],
    [1.3, -2.2, 0],
    [0, -8, 0],
    [0.9, -15, -1],
    [-0.6, -23.5, -4],
    [-4.5, -20, -10],
    [-4.5, -17, -18],
    [-6.5, -21, -27],
    [-5.5, -23.7, -34],
    [0, -23.9, -35.5],
    [5, -23.3, -38],
    [8.7, -19.5, -43],
    [11.5, -9, -48],
  ]),
)

const cameraPath = new CatmullRomCurve3(
  points([
    [0, 0, 11],
    [0.4, -6, 9.5],
    [1.4, -18.5, 6.5],
    [-1, -18, -5],
    [-2, -19.5, -16],
    [-1.5, -21.8, -22],
  ]),
)

const lookPath = new CatmullRomCurve3(
  points([
    [0, 0, 0],
    [0.2, -10, 0],
    [-0.5, -22, -4],
    [-4.5, -18.5, -19],
    [-3.5, -23, -34],
    [-1.5, -23.9, -46],
  ]),
)

// Which line point the bright tip has reached at each fifth of the scroll.
const tipKeys = [4, 5.1, 6.7, 8.6, 10.6, 14]
// On phones the line waits above the headline, which fills the width there.
const narrowTipKeys = [3.3, ...tipKeys.slice(1)]

const DIVISIONS = 1400
const lengths = line.getLengths(DIVISIONS)

/** Converts "line point number" to distance along the line, 0 to 1. */
export function lineDistance(pointIndex: number) {
  const t = pointIndex / (line.points.length - 1)
  return lengths[Math.round(t * DIVISIONS)] / lengths[DIVISIONS]
}

export function tipDistance(p: number, narrow: boolean) {
  const keys = narrow ? narrowTipKeys : tipKeys
  const x = MathUtils.clamp(p, 0, 1) * (keys.length - 1)
  const i = Math.min(Math.floor(x), keys.length - 2)
  return lineDistance(MathUtils.lerp(keys[i], keys[i + 1], x - i))
}

/** Slows the camera slightly as it leaves the first section and reaches the second. */
function ease(p: number) {
  return MathUtils.lerp(p, MathUtils.smootherstep(p, 0, 1), 0.45)
}

export function cameraAt(p: number, position: Vector3, look: Vector3, narrow: boolean) {
  const t = ease(p)
  cameraPath.getPoint(t, position)
  lookPath.getPoint(t, look)
  if (narrow) {
    // Phones have no room beside the interface, so the camera ends centred on it.
    const shift = 3.3 * MathUtils.smoothstep(p, 0.6, 1)
    position.x += shift
    look.x += shift
  }
}

/** 0 in the first section's colours, 1 in the second's. */
export const moodAt = (p: number) => MathUtils.smoothstep(p, 0.38, 0.72)

/** Strength of the liquid distortion: only between the sections. */
export const liquidAt = (p: number) =>
  MathUtils.smoothstep(p, 0.36, 0.52) * (1 - MathUtils.smoothstep(p, 0.54, 0.7))

/** Scroll position shared between the page and the 3D scene. */
export const scroll = { progress: 0 }
