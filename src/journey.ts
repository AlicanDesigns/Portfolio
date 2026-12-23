import { CatmullRomCurve3, Curve, MathUtils, Vector3 } from 'three'

// Everything that shapes the ride lives here: where the line goes, where the
// camera goes, and when. Time is counted in chapters: 2.5 is halfway through
// the third chapter (they start at 0).

export const INTRO = 0
/** The dive from the intro to the first project. It has no page of its own: the intro's scrolling covers it. */
export const FLIGHT = 1
export const PGE = 2
/** Where the dive ends. One scroll plays all of it: see App. */
export const LANDING = 2.3
export const SHOP = 3
export const SPE = 4
export const CHAT = 5
export const APOLLO = 6
export const VOICES = 7
export const CLIENTS = 8
export const CONTACT = 9

export const CHAPTERS = [
  { id: 'intro', label: 'Intro', height: 60, rest: 0 },
  { id: 'flight', label: '', height: 0, rest: 0 },
  { id: 'pge', label: 'PGE', height: 480, rest: 0.62 },
  { id: 'shop-map', label: 'Shop Map', height: 580, rest: 0.74 },
  { id: 'spe', label: 'SP&E', height: 460, rest: 0.55 },
  { id: 'chat', label: 'AI booking', height: 460, rest: 0.62 },
  { id: 'apollo', label: 'Apollo', height: 440, rest: 0.55 },
  { id: 'voices', label: 'Voices', height: 240, rest: 0.4 },
  { id: 'clients', label: 'Clients', height: 200, rest: 0.55 },
  { id: 'contact', label: 'Contact', height: 260, rest: 0.95 },
]

// --- The line -------------------------------------------------------------

type Point = [number, number, number]

/** The Shop Map scene: the real Chattanooga map, laid on the ground. */
export const MAP = { y: -26, near: -195, scale: 0.06, width: 2000, height: 552 }
/** From a pixel on the map picture (2000 wide) to a place in the world. */
export const onMap = (px: number, py: number, lift = 0): Point => [
  (py - MAP.height / 2) * MAP.scale,
  MAP.y + lift,
  MAP.near - px * MAP.scale,
]

/** Alican's logo, traced from the 256 px picture, in the order the line draws it. */
const LOGO_CORNERS = [
  [184, 775], [511, 775], [467, 695], [323, 695], [511, 373], [606, 537], [514, 537], [558, 614], [744, 614], [511, 213], [184, 775],
]
export const LOGO: Point[] = LOGO_CORNERS.map(([x, y]) => [5.4 + (x - 464) * 0.0155, 17.6 - (y - 494) * 0.0155, -720])

/** Wooden power poles in the PGE scene, by the top of the pole. */
export const POLES: Point[] = [-26, -12, 2, 16, 30].map((x, i) => [x, -12.2, -119 - i * 3])

/** The railway in the SP&E scene. The line lies on it, as one of the rails. */
export const TRACK = { y: -27.3, z: -360 }

/** The quotes chapter. The line runs along here as a sound wave, below the words: middle, height, depth. */
export const QUOTE_LINE: Point = [0.6, -24.1, -590]
/** How far the view glides along the line from one quote to the next. */
export const QUOTE_GAP = 9
const QUOTE_ENDS: Point[] = [0, 1, 2, 3, 4, 5].map((i) => [QUOTE_LINE[0] + 12.6 + i * QUOTE_GAP, QUOTE_LINE[1], QUOTE_LINE[2]])

/** The clients chapter. The line runs from left to right through the middle of the picture, between the logos. */
export const CLIENT_LINE: Point = [0, -2, -660]

/** Six guitar strings run into the distance. The line is the third one. */
export const STRINGS = [0, 1, 2, 3, 4, 5].map((i) => (i - 2.5) * 1.3)
export const STRING_Y = -24
export const LINE_STRING = 2

const points: Vector3[] = []
const marks: Record<string, number> = {}
function add(...list: Point[]) {
  for (const p of list) points.push(new Vector3(...p))
}
function mark(name: string) {
  marks[name] = points.length - 1
}
/** Straight pieces with tight corners, for tracks and for the logo. */
function addStraight(list: Point[], corner: number) {
  list.forEach((point, i) => {
    const here = new Vector3(...point)
    const near = (other: Point, amount: number) => {
      const to = new Vector3(...other)
      return here.clone().lerp(to, Math.min(amount / here.distanceTo(to), 0.45))
    }
    if (i > 0) points.push(near(list[i - 1], corner))
    points.push(here)
    if (i < list.length - 1) points.push(near(list[i + 1], corner))
  })
}

add(
  [0, 14, 0], [0.2, 7, 0], [-1.5, 2.4, 0], [1.3, -2.2, 0], [0, -8, 0], [0.4, -10.5, -7], [2.2, -9.4, -20], [1, -13, -38], [-7, -17.5, -58], [-17, -15.5, -82],
)
mark('about')
POLES.forEach((pole, i) => {
  add(pole)
  mark('pole' + i)
  const next = POLES[i + 1]
  if (next) add([(pole[0] + next[0]) / 2, pole[1] - 1.7, (pole[2] + next[2]) / 2])
})
add([33, -20, -165], [18, -24.5, -187])
const rail = 0.12
addStraight(
  [onMap(40, 466, rail), onMap(576, 466, rail), onMap(718, 341, rail), onMap(935, 310.5, rail), onMap(1460, 310.5, rail), onMap(1577, 146, rail), onMap(1774, 146, rail)],
  0.7,
)
mark('mapEnd')
marks.mapStart = points.findIndex((p) => p.z === onMap(40, 466)[2])
add([-15, -25, -322], [-30, -27, -346], [-23, TRACK.y + 0.02, -359.5], [-14, TRACK.y + 0.02, -359.5])
mark('locoIn')
add([0, TRACK.y + 0.02, -359.5], [13, TRACK.y + 0.02, -359.5], [27, TRACK.y + 0.02, -359.5])
mark('locoOut')
add([35, -27.6, -365], [35, -29, -388], [25, -30.2, -418], [13, -30.4, -428])
mark('waveIn')
add([2, -30.4, -428], [-9, -30.4, -428], [-18, -29.6, -433])
mark('waveOut')
const stringX = STRINGS[LINE_STRING]
add([-15, -25, -448], [-4, -23.9, -459], [stringX, STRING_Y, -467])
mark('stringIn')
add([stringX, STRING_Y, -490], [stringX, STRING_Y, -515], [stringX, STRING_Y, -540])
mark('stringOut')
add([-6, -24.4, -556], [-19, -22, -577], [-11, QUOTE_LINE[1] - 0.05, QUOTE_LINE[2]], [-1, QUOTE_LINE[1], QUOTE_LINE[2]])
QUOTE_ENDS.forEach((end, i) => {
  add(end)
  mark('quote' + i)
})
// Straight on for a moment, below the last quote as well.
add([QUOTE_LINE[0] + 12.6 + 5.45 * QUOTE_GAP, QUOTE_LINE[1], QUOTE_LINE[2]])
add([68, -17, -601], [50, -11, -622], [8, -7, -640], [-26, -5, -647], [-35, -2.6, -655], [-24, CLIENT_LINE[1], CLIENT_LINE[2]])
mark('clientsIn')
add([-12, CLIENT_LINE[1], CLIENT_LINE[2]], CLIENT_LINE, [12, CLIENT_LINE[1], CLIENT_LINE[2]], [24, CLIENT_LINE[1], CLIENT_LINE[2]])
mark('clientsOut')
add([36, -0.5, -666], [36, 5, -684], [14, 10, -706], [-6, 12.4, -717])
addStraight(LOGO, 0.12)
mark('logoOut')
marks.logoIn = points.findIndex((p) => p.x === LOGO[0][0] && p.y === LOGO[0][1])

export const line = new CatmullRomCurve3(points)
const DIVISIONS = 6000
line.arcLengthDivisions = DIVISIONS
const lengths = line.getLengths(DIVISIONS)
export const LINE_LENGTH = lengths[DIVISIONS]

/** Distance along the line, in world units, of a named place or a point number. */
export function along(place: string | number) {
  const index = typeof place === 'string' ? marks[place] : place
  return lengths[Math.round((index / (points.length - 1)) * DIVISIONS)]
}

export const pointAlong = (distance: number, target: Vector3) =>
  line.getPointAt(MathUtils.clamp(distance / LINE_LENGTH, 0, 1), target)

/** One stretch of the line, so far away stretches don't have to be drawn. */
export class Stretch extends Curve<Vector3> {
  readonly from: number
  readonly to: number
  private readonly t0: number
  private readonly t1: number
  constructor(from: string | number, to: string | number) {
    super()
    const index = (place: string | number) => (typeof place === 'string' ? marks[place] : place) / (points.length - 1)
    this.arcLengthDivisions = 2000
    this.t0 = index(from)
    this.t1 = index(to)
    this.from = along(from)
    this.to = along(to)
  }
  getPoint(t: number, target = new Vector3()) {
    return line.getPoint(MathUtils.lerp(this.t0, this.t1, t), target)
  }
}

// --- Smooth movement between key moments ----------------------------------

/** Passes smoothly through every key without overshooting. Each key is [time, ...values]. */
function smoothKeys(keys: number[][]) {
  const count = keys[0].length - 1
  const slopes = keys.map((_, i) =>
    Array.from({ length: count }, (_, c) => {
      if (i === 0 || i === keys.length - 1) return 0
      const h0 = keys[i][0] - keys[i - 1][0]
      const h1 = keys[i + 1][0] - keys[i][0]
      const d0 = (keys[i][c + 1] - keys[i - 1][c + 1]) / h0
      const d1 = (keys[i + 1][c + 1] - keys[i][c + 1]) / h1
      if (d0 * d1 <= 0) return 0
      const w0 = 2 * h1 + h0
      const w1 = h1 + 2 * h0
      return (w0 + w1) / (w0 / d0 + w1 / d1)
    }),
  )
  return (time: number, out: number[]) => {
    const t = MathUtils.clamp(time, keys[0][0], keys[keys.length - 1][0])
    let i = 0
    while (i < keys.length - 2 && t > keys[i + 1][0]) i++
    const h = keys[i + 1][0] - keys[i][0]
    const x = (t - keys[i][0]) / h
    const x2 = x * x
    const x3 = x2 * x
    for (let c = 0; c < count; c++) {
      out[c] =
        (2 * x3 - 3 * x2 + 1) * keys[i][c + 1] +
        (x3 - 2 * x2 + x) * h * slopes[i][c] +
        (3 * x2 - 2 * x3) * keys[i + 1][c + 1] +
        (x3 - x2) * h * slopes[i + 1][c]
    }
    return out
  }
}

// --- The camera -----------------------------------------------------------

// [time, camera x y z, looking at x y z]
const cameraKeys = smoothKeys([
  // One dive: at the canvas, through it, and down into the valley behind it.
  [0, 0, 0, 11, 0, 0, 0],
  [0.35, 0.1, -0.5, 4, 0.1, -1.4, -14],
  [0.75, 0.2, -2.8, -13, 0, -5.5, -40],
  [1.15, -0.8, -9, -42, 0.4, -13, -80],
  [1.6, -4.2, -15.6, -72, 1.6, -17, -108],
  [2.0, -6.3, -17.3, -85.6, 2, -17.3, -112],
  // PGE
  [2.2, -5.6, -17.6, -87.6, 1.9, -17.4, -112],
  [2.45, -3, -18.2, -89, 1.6, -18.1, -112],
  [2.78, 0, -18, -90.5, 1.6, -18, -112],
  [2.93, -3, -4, -120, -3, -11, -158],
  [3.03, -4, -1.5, -164, 1, -17, -204],
  // Shop Map
  [3.15, 0.6, -19.6, -180, 3.8, -20.6, -200],
  [3.27, 3.4, -20.4, -188, 6, -21.2, -202],
  [3.42, 8.6, -21.6, -211, 7, -25.2, -231],
  [3.58, 5, -20.6, -239, 2.6, -24.6, -260],
  [3.72, -3.4, -17.8, -253, 3.4, -20.6, -280],
  [3.86, -2.6, -17.4, -255.5, 3.6, -20.4, -280],
  [4.0, -15, -13, -298, -6, -23, -340],
  // SP&E
  // The camera travels past three large screens, with the train below.
  [4.18, -8, -23.4, -341.5, -7.6, -23.5, -360],
  [4.36, -7.4, -23.4, -341.5, -7, -23.5, -360],
  [4.5, 3.8, -23.4, -341.5, 3.8, -23.5, -360],
  [4.6, 4.6, -23.4, -341.5, 4.6, -23.5, -360],
  [4.74, 15.2, -23.4, -341.5, 14.8, -23.5, -360],
  [4.84, 15.8, -23.3, -342, 15, -23.5, -360],
  [4.96, 25, -19.5, -358, 16, -26, -396],
  [5.06, 12, -25, -388, 4, -28, -432],
  // AI booking
  [5.2, -2.6, -28.8, -408, 2, -27.6, -432],
  [5.78, 1, -28.3, -411, 2.6, -27.4, -432],
  [5.94, -7, -25.5, -438, -4, -24, -475],
  // Apollo
  [6.1, -1.4, -20.6, -466, 0, -23.2, -490],
  [6.3, -3.4, -20.6, -474.5, 1.6, -21.8, -497],
  [6.78, -2, -20.8, -477.5, 2, -21.8, -498],
  [6.95, -4, -17.5, -530, 0, -18, -575],
  // Voices
  [7.14, 0.6, -19.8, -571.4, 0.6, -19.8, -590],
  [7.76, 0.6, -19.8, -571.2, 0.6, -19.8, -590],
  // Clients: straight at the line, so it crosses the exact middle of the screen
  [7.97, -4, -6, -628, -4, -3, -660],
  [8.14, 0, -2, -641, 0, -2, -660],
  [8.76, 0, -2, -641.4, 0, -2, -660],
  // Contact
  [8.97, -5, 12.5, -680, 0, 15, -720],
  [9.2, 0, 15.4, -696, 1.2, 15.4, -720],
  [10, 0.4, 16, -699, 1.4, 15.6, -720],
])

// On upright phones the main object sits above the text, so the camera shifts
// sideways and aims lower: [time, shift x, aim lower].
const phoneKeys = smoothKeys([
  [0, 0, 0], [2, 0, 0],
  [2.2, 3.2, 1.6], [2.8, 3.2, 1.6], [3, 0, 0], [3.15, 2.4, 2], [3.3, 0.5, 1.5], [3.45, 0, 1], [3.6, 1, 1.5], [3.72, 4.6, 2.4], [3.86, 4.6, 2.4],
  [4, 0, 0], [4.2, 2.8, 2.6], [4.8, 2.8, 2.6], [5, 0, 0], [5.2, 4, 2.6], [5.8, 4, 2.6], [6, 0, 0], [6.3, 3.6, 1.8], [6.8, 3.6, 1.8], [7, 0, 0],
  [7.14, 0, -3.4], [7.76, 0, -3.4], [8, 0, 0], [8.14, 0, 6.2], [8.76, 0, 6.2], [9, 0, 0], [9.2, 4.1, 3.4], [10, 4.1, 3.4],
])

const cam: number[] = []
const shift: number[] = []
export function cameraAt(u: number, position: Vector3, look: Vector3, narrow: boolean) {
  cameraKeys(u, cam)
  position.set(cam[0], cam[1], cam[2])
  look.set(cam[3], cam[4], cam[5])
  if (narrow) {
    phoneKeys(u, shift)
    position.x += shift[0]
    look.x += shift[0]
    look.y -= shift[1]
  }
}

// --- The bright tip of the line -------------------------------------------

const tipKeys = (first: number) =>
  smoothKeys([
    [0, along(first)], [0.35, along(5.2)], [0.75, along(7)], [1.15, along('about') - 6], [1.6, along('pole0') + 2], [2.2, along('pole1')], [2.66, along('pole4')],
    [3.0, along('mapStart') - 8], [3.2, along('mapStart') + 4], [3.42, along('mapStart') + 36], [3.72, along('mapEnd') - 22],
    [3.9, along('mapEnd')], [4.2, along('locoIn') + 1], [4.62, along('locoOut') - 3], [4.76, along('locoOut')], [5.02, along('waveIn')], [5.6, along('waveOut')],
    [5.98, along('stringIn')], [6.6, along('stringOut')], [7.12, along('quote0')], [7.76, along('quote0')],
    [8.1, along('clientsIn') + 6], [8.42, along('clientsOut') - 6], [8.76, along('clientsOut')],
    [9.02, along('logoIn')], [9.75, along('logoOut')],
  ])
const tipWide = tipKeys(4)
// On phones the line waits above the headline, which fills the width there.
const tipNarrow = tipKeys(3.3)
const tip: number[] = []
export function tipDistance(u: number, narrow: boolean, quote: number) {
  const distance = (narrow ? tipNarrow : tipWide)(u, tip)[0]
  // Among the quotes, the line moves along with the one that is chosen.
  const low = Math.floor(quote)
  const reached = MathUtils.lerp(along('quote' + low), along('quote' + Math.min(low + 1, 5)), quote - low)
  return distance + (reached - along('quote0')) * quoteWeight(u)
}

/** 1 while the quotes are on screen, so the camera and the line follow the carousel. */
export const quoteWeight = (u: number) => MathUtils.smoothstep(u, VOICES - 0.02, VOICES + 0.12) * (1 - MathUtils.smoothstep(u, VOICES + 0.76, VOICES + 0.98))

/** 1 while the clients are on screen. */
export const clientWeight = (u: number) => MathUtils.smoothstep(u, CLIENTS + 0.02, CLIENTS + 0.14) * (1 - MathUtils.smoothstep(u, CLIENTS + 0.8, CLIENTS + 0.95))
/** How far the line has switched the logos on, from left to right. */
export const clientSweep = (u: number) => MathUtils.clamp((u - CLIENTS - 0.12) / 0.32, 0, 1)

// --- Mood and transitions -------------------------------------------------

/** 0 in the hero's colours, 1 in those behind the canvas. */
export const moodAt = (u: number) => MathUtils.smoothstep(u, 0.5, 0.85)
/** The ring that runs through the dotted canvas as the camera breaks through it, from 0 to 1. */
export const pierceAt = (u: number) => MathUtils.clamp((u - 0.3) / 0.6, 0, 1)

/** Chapter number for colours, blending from one to the next around each border. */
export function colourAt(u: number) {
  if (u < 1.5) return moodAt(u)
  const border = Math.round(u)
  return border - 1 + MathUtils.smoothstep(u, border - 0.14, border + 0.1)
}

// Between projects, in three beats: the picture melts, everything but the line
// goes dark, and the next place rushes in. The way from the intro to the first
// project is one dive, with a ripple where the camera breaks through the canvas.

/** Strength of that ripple. */
export function liquidAt(u: number) {
  if (u < 1.4) return MathUtils.smoothstep(u, 0.45, 0.72) * (1 - MathUtils.smoothstep(u, 0.76, 1.05))
  return 0
}
/** Time from the nearest border between chapters, or null when there is none. */
function fromBorder(u: number) {
  const border = Math.round(u)
  return border < SHOP || border > CONTACT ? null : u - border
}
/** The picture folds like marbled ink. */
export function foldAt(u: number) {
  const t = fromBorder(u)
  return t === null ? 0 : MathUtils.smootherstep(t, -0.15, -0.03) * (1 - MathUtils.smoothstep(t, -0.02, 0.07))
}
/** Everything except the line goes dark. */
export function darkAt(u: number) {
  const t = fromBorder(u)
  return t === null ? 0 : MathUtils.smoothstep(t, -0.09, -0.02) * (1 - MathUtils.smoothstep(t, 0.02, 0.12))
}
/** The next chapter rushes in. */
export function rushAt(u: number) {
  const t = fromBorder(u)
  return t === null ? 0 : MathUtils.smoothstep(t, -0.03, 0.03) * (1 - MathUtils.smoothstep(t, 0.05, 0.15))
}
/** How much the camera looks at the tip of the line, so it leads the way across. */
export function leadAt(u: number) {
  const t = fromBorder(u)
  return t === null ? 0 : 1 - MathUtils.smootherstep(Math.abs(t), 0.02, 0.16)
}

/** How far a chapter's text has come in and how much of it is left, from 0 to 1. */
export function copyParts(chapter: number, u: number): [number, number] {
  const t = u - chapter
  const [in0, in1, out0, out1] =
    chapter === INTRO ? [-2, -1, 0.02, 0.1] : chapter === VOICES ? [0.06, 0.16, 0.76, 0.88] : [0.07, 0.19, 0.8, 0.91]
  const out = chapter === CONTACT ? 1 : 1 - MathUtils.smoothstep(t, out0, out1)
  return [MathUtils.smoothstep(t, in0, in1), out]
}
/** How visible a chapter's text is. */
export function copyAt(chapter: number, u: number) {
  const [come, left] = copyParts(chapter, u)
  return come * left
}

/** The chapter whose page is on screen. */
export const pageAt = (u: number) => (u < PGE ? INTRO : Math.min(Math.floor(u), CONTACT))

/** From how far the intro page is scrolled (0 to 1) to time. */
export const introTime = (k: number) => k * PGE
/** The other way around: where on the page a moment of the dive is, for an intro and a PGE page of these heights. */
export const diveScroll = (u: number, intro: number, pge: number) => (u < PGE ? (u / PGE) * intro : intro + (u - PGE) * pge)

/** Reduced motion: one calm view per chapter instead of a ride. */
export function restAt(u: number) {
  const chapter = pageAt(u + 0.001)
  return chapter + CHAPTERS[chapter].rest
}

/** Scroll position shared between the page and the 3D scene. */
export const scroll = {
  u: 0,
  /** Which quote is chosen, 0 to 5. */
  quote: 0,
  /** How agitated the quotes are, from 0 to 1. The line and the dots around them follow. */
  energy: 0,
  /** New rings for the dots around the quotes: a spot on screen from -1 to 1, and a strength. */
  waves: [] as { x: number; y: number; power: number }[],
}
