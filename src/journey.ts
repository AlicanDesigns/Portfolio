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
/** When the city in the mirror turns out to be a picture on a phone, and the ride comes out of it. */
export const OUT = 1.3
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
  { id: 'pge', label: 'PGE', height: 300, rest: 0.3 },
  { id: 'shop-map', label: 'Shop Map', height: 300, rest: 0.48 },
  { id: 'spe', label: 'SP&E', height: 360, rest: 0.24 },
  { id: 'chat', label: 'AI booking', height: 260, rest: 0.5 },
  { id: 'apollo', label: 'Apollo', height: 220, rest: 0.38 },
  { id: 'voices', label: 'Voices', height: 200, rest: 0.42 },
  { id: 'clients', label: 'Clients', height: 200, rest: 0.45 },
  { id: 'contact', label: 'Contact', height: 260, rest: 0.95 },
]

/**
 * The moments where the ride comes to rest. One scroll plays everything from one
 * to the next, like a shot in a film: [moment, seconds it takes to get there].
 */
export const STATIONS: [number, number][] = [
  [0, 0], [LANDING, 5.2], [2.74, 2.6], [3.48, 4.6], [4.24, 3.6], [4.54, 1.7],
  [5.5, 3.3], [6.38, 2.1], [7.42, 3.6], [8.45, 2.5], [9.95, 4.2],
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

const HERO_AT: Point = [2.55, 0.62, -4]
const HERO_TURN = 0.22
const HERO_THICK = 0.3
/** The dot of light hangs just in front of the glass. */
const HERO_DOT = HERO_THICK / 2 + 0.03
/** Where on the door the line touches it, from its middle. */
const HERO_TOUCH = [-0.86, -1.0] as const
/** The hero, a mirror: its middle, how far it is turned, its size, where the line touches it, and where that comes from. */
export const HERO = {
  at: HERO_AT,
  turn: HERO_TURN,
  door: [4.75, 9.9] as [number, number],
  /** Its round corners. It has the shape of the phones in the first project, and that is no accident. */
  round: 0.8,
  thick: HERO_THICK,
  dot: HERO_DOT,
  touch: HERO_TOUCH,
  core: [HERO_AT[0] + HERO_TOUCH[0] * Math.cos(HERO_TURN) + HERO_DOT * Math.sin(HERO_TURN), HERO_AT[1] + HERO_TOUCH[1], HERO_AT[2] - HERO_TOUCH[0] * Math.sin(HERO_TURN) + HERO_DOT * Math.cos(HERO_TURN)] as Point,
  from: [-9, 2.75, -2.2] as Point,
}

/** Wooden power poles in the PGE scene, by the top of the pole. */
export const POLES: Point[] = [-26, -12, 2, 16, 30].map((x, i) => [x, -12.2, -119 - i * 3])

/** The railway in the SP&E scene. The line lies on it, as one of the rails. */
export const TRACK = { y: -27.3, z: -360 }

/** The tunnel from the shop map to the locomotive: its axis, and where it begins and ends. */
export const TUNNEL = { x: -7.8, y: -24, from: -303, to: -338.5, radius: 3.5 }

/** The sound hole of the guitar. The way to the quotes leads into it. */
export const SOUND_HOLE = { y: -24.9, z: -556, radius: 5.4 }

/** The quotes chapter. The line runs along here as a sound wave, below the words: middle, height, depth. */
export const QUOTE_LINE: Point = [0.6, -24.1, -590]
/** How far the view glides along the line from one quote to the next. */
export const QUOTE_GAP = 9
const QUOTE_ENDS: Point[] = [0, 1, 2, 3, 4, 5].map((i) => [QUOTE_LINE[0] + 12.6 + i * QUOTE_GAP, QUOTE_LINE[1], QUOTE_LINE[2]])

/** The clients chapter: the middle of the sculpture, and the ring the line draws below it. */
export const CLIENT_AT: Point = [0, -0.8, -660]
export const RING = { y: -6.6, radius: 4.2 }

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

// It comes from the dark on the left, over the water, and touches the door.
add([-46, 15, -22], [-24, 8.2, -10], HERO.from, [-3.4, 1.1, -1.9], [-0.4, 0.16, -2.4], HERO.core)
mark('core')
// From there it leads down into the valley.
add(
  [2.6, -0.5, -5.6], [3.4, -1.8, -9], [3.4, -4.4, -15], [2.4, -7.4, -23], [1, -13, -38], [-7, -17.5, -58], [-17, -15.5, -82],
)
mark('about')
POLES.forEach((pole, i) => {
  add(pole)
  mark('pole' + i)
  const next = POLES[i + 1]
  if (next) add([(pole[0] + next[0]) / 2, pole[1] - 1.7, (pole[2] + next[2]) / 2])
})
add([34, -20, -165], [18, -24.5, -187])
const rail = 0.12
addStraight(
  [onMap(40, 466, rail), onMap(576, 466, rail), onMap(718, 341, rail), onMap(935, 310.5, rail), onMap(1460, 310.5, rail), onMap(1577, 146, rail), onMap(1774, 146, rail)],
  0.7,
)
mark('mapEnd')
marks.mapStart = points.findIndex((p) => p.z === onMap(40, 466)[2])
// Through the tunnel, and round a bend onto the track of the next chapter.
add([TUNNEL.x, -25.86, -316], [TUNNEL.x, -25.84, -333], [TUNNEL.x - 0.4, -25.84, -339.6], [-13, -26.6, -345], [-24, -27.1, -350], [-29, TRACK.y + 0.02, -355.5], [-24, TRACK.y + 0.02, -359.5], [-14, TRACK.y + 0.02, -359.5])
mark('locoIn')
add([0, TRACK.y + 0.02, -359.5], [13, TRACK.y + 0.02, -359.5], [27, TRACK.y + 0.02, -359.5])
mark('locoOut')
add([35, -27.6, -365], [35, -29, -388], [25, -30.2, -418], [13, -30.4, -428])
mark('waveIn')
add([2, -30.4, -428], [-9, -30.4, -428], [-18, -29.6, -433])
mark('waveOut')
const stringX = STRINGS[LINE_STRING]
add([-14, -27.5, -441], [-4, -25, -445], [stringX, STRING_Y, -452], [stringX, STRING_Y, -459], [stringX, STRING_Y, -467])
mark('stringIn')
add([stringX, STRING_Y, -490], [stringX, STRING_Y, -515], [stringX, STRING_Y, -540])
mark('stringOut')
add([stringX, STRING_Y - 0.1, -549], [-0.4, -26.5, -555], [-0.8, -36, -558], [-16, -32, -574], [-11, QUOTE_LINE[1] - 0.05, QUOTE_LINE[2]], [-1, QUOTE_LINE[1], QUOTE_LINE[2]])
QUOTE_ENDS.forEach((end, i) => {
  add(end)
  mark('quote' + i)
})
// Straight on for a moment, below the last quote as well.
add([QUOTE_LINE[0] + 12.6 + 5.45 * QUOTE_GAP, QUOTE_LINE[1], QUOTE_LINE[2]])
add([66, -20, -603], [54, -13, -622], [34, -8.8, -644])
mark('clientsIn')
// It sweeps in from the front, runs round one and a half times, and leaves at the back.
add([15, -7.9, -654.4], [6, -6.6, CLIENT_AT[2] + RING.radius])
for (let i = 0; i <= 18; i++) {
  add([-Math.sin((i / 6) * Math.PI) * RING.radius, RING.y, CLIENT_AT[2] + Math.cos((i / 6) * Math.PI) * RING.radius])
  if (!i) mark('ring')
}
mark('clientsOut')
add([7, -5.8, -664.4], [20, -4, -667], [34, 1, -676], [34, 6, -690], [14, 10, -706], [-6, 12.4, -717])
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
export function smoothKeys(keys: number[][]) {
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
  // Up to the mirror, straight in front of it, and through the glass.
  [0, 0, 0, 11, 0, 0, 0],
  [0.26, 2.1, 0.45, 4.4, 2.5, 0.55, -8],
  [0.42, 2.5, 0.6, -3.2, 2.5, 0.6, -18],
  [0.5, 2.5, 0.6, -6, 2.5, 0.6, -20],
  // Now the flight over the city fills the picture: see city.ts. Meanwhile the camera goes to the phone
  // that this city is on. It starts with its glass in front of the eyes, and moves back.
  [0.8, 2.5, 0.6, -6, 2.5, 0.6, -20],
  [0.82, 5.3, -17.2, -104.2, 5.3, -17.2, -112],
  [OUT, 5.3, -17.2, -104.2, 5.3, -17.2, -112],
  [1.62, 4.2, -17.1, -98.5, 4.9, -17.3, -112],
  [1.95, -2.4, -16.6, -87.6, 2.6, -17.2, -112],
  // PGE
  [2.2, -5.6, -17.6, -87.6, 1.9, -17.4, -112],
  [2.3, -4.4, -17.9, -88.4, 1.8, -17.7, -112],
  [2.74, 0, -17.8, -90.5, 1.8, -17.8, -112],
  // After the current, up to the last tower. There the line covers a cut.
  [2.88, 14, -14.6, -106, 27, -12.6, -131],
  [2.97, 24.5, -11.6, -118, 30, -12.2, -131],
  [2.992, 26, -11.5, -120, 30, -12.2, -131],
  // Shop Map: high above the tracks that grow out of the line, then down into the yard
  [3.008, 2, 22, -242, 2, -26, -249],
  [3.08, 2.4, 14, -240, 2.6, -26, -250],
  [3.24, 4, -13, -229, 4, -25, -252],
  [3.38, 0.2, -20.9, -234.5, 4.6, -21.2, -262],
  [3.54, 0.8, -20.8, -235, 4.7, -21.1, -262],
  // After the locomotive, through the tunnel
  [3.8, -4.6, -22.4, -255, -6.4, -24, -290],
  [3.9, -7.6, -23.6, -282, -7.8, -24, -320],
  [4.0, -7.8, -23.7, -308, -7.8, -23.9, -345],
  [4.1, -7.9, -23.5, -330, -7.8, -23.7, -360],
  // SP&E
  // The camera travels past two large screens, with the train below.
  [4.2, -7.8, -23.4, -341.5, -7.3, -23.5, -360],
  [4.32, -7.2, -23.4, -341.5, -6.8, -23.5, -360],
  [4.5, 3.8, -23.4, -341.5, 3.8, -23.5, -360],
  [4.58, 4.4, -23.4, -341.5, 4.4, -23.5, -360],
  // Without a stop round the front of the locomotive, straight into its headlight
  [4.9, 38, -23.6, -347, 27, -24.4, -360],
  [4.97, 43, -23.9, -357.5, 34, -24, -360],
  [4.992, 41, -23.95, -359, 34, -24, -360],
  // AI booking: the light has become the moon
  [5.008, -6, -22, -404, -30, -9, -470],
  [5.06, -6, -23, -404.5, -24, -14, -455],
  [5.22, -2.6, -28.6, -408, 2, -27.6, -432],
  [5.52, -0.8, -28.4, -409.4, 2.3, -27.5, -432],
  // Under water, along the voice
  [5.86, -2.4, -30.2, -419, -6, -30.6, -436],
  [5.96, -4, -34, -424, -9, -34, -440],
  [5.992, -5, -35, -426, -10, -35, -440],
  // Apollo: up out of it again, along the strings
  [6.008, -1.4, -27, -452, -0.6, -25, -480],
  [6.1, -1.2, -22.6, -460, -0.2, -23.6, -490],
  [6.3, -3.2, -20.6, -474.5, 1.6, -21.8, -497],
  [6.6, -2.4, -20.7, -476, 1.8, -21.8, -497.6],
  // Down the neck and into the sound hole
  [6.8, -0.6, -17.4, -512, 0, -23.4, -546],
  [6.91, 0, -15.6, -542, 0, -25, -556],
  [6.97, 0, -20, -552, 0, -34, -557],
  // In the dark inside, it turns with the line and follows it out to the quotes. No cut.
  [7.0, 1.6, -27.5, -554.5, -1.6, -36, -558.6],
  [7.02, 2.6, -31.2, -555.8, -5.5, -36, -563],
  [7.04, 1.6, -32, -558.5, -11, -34, -569],
  [7.06, -1.5, -30.5, -562, -13.5, -30.5, -577],
  // Voices
  [7.08, -2, -27, -565, -10.5, -26.5, -585],
  [7.1, -1, -23.5, -567.5, -5, -23.3, -590],
  [7.18, 0.6, -19.8, -571.4, 0.6, -19.8, -590],
  [7.76, 0.6, -19.8, -571.2, 0.6, -19.8, -590],
  // Clients: up through the ceiling of sound, which becomes a sea, and down to what rises from it
  [7.88, 0.4, -12, -590, 0, -9, -640],
  [8.02, 0, 1.5, -620, 0, -5.5, -660],
  [8.38, 0, -1.2, -643.4, 0, -1.9, -660],
  [8.78, 0, -1.2, -643.6, 0, -1.9, -660],
  [8.98, 1.6, 9.5, -664, 1, 13.6, -720],
  // Contact
  [9.2, 0, 15.4, -696, 1.2, 15.4, -720],
  [10, 0.4, 16, -699, 1.4, 15.6, -720],
])

// On upright phones the main object sits above the text, so the camera shifts
// sideways and aims lower: [time, shift x, aim lower].
const phoneKeys = smoothKeys([
  [0, 1.4, 0], [0.25, 1.1, 0], [0.6, 0, 0], [2, 0, 0],
  [2.2, 3.2, 1.6], [2.76, 3.2, 1.6], [2.9, 0, 0], [3.2, 0, 0], [3.38, 6.4, 3], [3.54, 6.4, 3], [3.8, 0, 0],
  [4.1, 0, 0], [4.2, 2.8, 2.6], [4.58, 2.8, 2.6], [4.8, 0, 0], [5.08, 0, 0], [5.22, 4, 2.6], [5.52, 4, 2.6], [5.84, 0, 0], [6.1, 0, 0], [6.3, 3.6, 1.8], [6.6, 3.6, 1.8], [6.8, 0, 0],
  [7.02, 0, 0], [7.18, 0, -3.4], [7.76, 0, -3.4], [8, 0, 0], [8.38, 0, 3.8], [8.78, 0, 3.8], [9.2, 4.1, 3.4], [10, 4.1, 3.4],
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

const tipAt = smoothKeys([
    [0, along('core')], [0.6, along('core')], [1.2, along('about') - 6], [1.6, along('pole0') + 2], [2.2, along('pole1') - 3], [2.3, along('pole1') - 1],
    [2.74, along('pole3') + 3], [2.88, along('pole4') - 1], [2.99, along('pole4')],
    [3.02, along('mapStart') + 30], [3.38, along('mapStart') + 72], [3.54, along('mapStart') + 75], [3.84, along('mapEnd') - 10], [4.04, along('mapEnd') + 34],
    [4.2, along('locoIn') + 1], [4.58, along('locoOut') - 9], [4.8, along('locoOut')], [5.0, along('waveIn') - 4], [5.24, along('waveIn') + 24], [5.8, along('waveOut')],
    [6.0, along('stringIn')], [6.6, along('stringOut') - 20], [6.9, along('stringOut') + 8], [6.99, along('stringOut') + 22], [7.18, along('quote0')], [7.76, along('quote0')],
    [8.0, along('clientsIn')], [8.36, along('clientsOut') - 1], [8.78, along('clientsOut')],
    [9.02, along('logoIn')], [9.75, along('logoOut')],
  ])
const tip: number[] = []
export function tipDistance(u: number, quote: number) {
  const distance = tipAt(u, tip)[0]
  // Among the quotes, the line moves along with the one that is chosen.
  const low = Math.floor(quote)
  const reached = MathUtils.lerp(along('quote' + low), along('quote' + Math.min(low + 1, 5)), quote - low)
  return distance + (reached - along('quote0')) * quoteWeight(u)
}

/** 1 while the quotes are on screen, so the camera and the line follow the carousel. */
export const quoteWeight = (u: number) => MathUtils.smoothstep(u, VOICES - 0.02, VOICES + 0.12) * (1 - MathUtils.smoothstep(u, VOICES + 0.76, VOICES + 0.98))

/**
 * The sculpture of the clients: 0 not there yet, 1 complete.
 * The second number is the same for the way out.
 */
export const gallery = (u: number): [number, number] => [
  MathUtils.clamp((u - CLIENTS + 0.18) / 0.6, 0, 1), MathUtils.clamp((u - CLIENTS - 0.76) / 0.2, 0, 1),
]

// --- Mood and transitions -------------------------------------------------

/** 0 in the hero's colours, 1 in those of the valley. */
export const moodAt = (u: number) => MathUtils.smoothstep(u, 0.5, 0.85)

/** Chapter number for colours, blending from one to the next around each border. */
export function colourAt(u: number) {
  if (u < 1.5) return moodAt(u)
  const border = Math.round(u)
  return border - 1 + MathUtils.smoothstep(u, border - 0.14, border + 0.1)
}

// Every place is entered through something that belongs to the one before it:
// - the line lights a city in the mirror of the hero. The ride goes in, rises until the city is a map, and comes out of the phone that shows it, at PGE
// - the city goes dark until only the line is left, which swings round and becomes the first rail of the Shop Map
// - a railway tunnel leads to the locomotive
// - the headlight of the locomotive becomes the moon over the AI booking sea
// - under water, the voice becomes a guitar string
// - the sound hole of the guitar opens onto the quotes
// - the ceiling of sound over the quotes becomes a sea, and out of it rises the sculpture of the clients
// - the sculpture sinks back into the line, and the line goes on to draw the logo

/** Strength of that ripple. */
export function liquidAt(u: number) {
  if (u < 1.4) return 0.35 * MathUtils.smoothstep(u, 0.36, 0.44) * (1 - MathUtils.smoothstep(u, 0.44, 0.62))
  return 0
}
/**
 * A cut from the power line to the railway: all falls dark but the line, it swings
 * round, and where it comes to rest it is a rail.
 */
export function threadAt(u: number) {
  const t = u - SHOP
  if (Math.abs(t) > 0.2) return null
  return {
    /** How much of the line is drawn over the picture. */
    on: MathUtils.smoothstep(t, -0.1, -0.06) * (1 - MathUtils.smoothstep(t, 0.07, 0.15)),
    dark: MathUtils.smoothstep(t, -0.12, -0.03) * (1 - MathUtils.smoothstep(t, 0.022, 0.17)),
    /** 0 on the towers, 1 on the ground. */
    swing: MathUtils.smootherstep(t, -0.04, 0.034),
  }
}
/** The two shapes it takes: the last stretch of the wire, and the main track from the near end to the far one. */
export const THREAD = 32
export const threadShapes = (() => {
  const shape = (from: number, to: number) => Array.from({ length: THREAD }, (_, i) => pointAlong(MathUtils.lerp(from, to, i / (THREAD - 1)), new Vector3()))
  return [shape(along('pole3'), along('pole4')), shape(along('mapStart') + 12, along('mapStart') + 88)]
})()
/** The camera on either side of the cut. */
export const threadSides = (u: number): [number, number] => [Math.min(u, SHOP - 0.008), Math.max(u, SHOP + 0.008)]
/**
 * A cut from one round light to another: all falls dark around the headlight of
 * the locomotive, until only its disc is left, and that disc is the moon.
 */
export function lampAt(u: number) {
  const t = u - CHAT
  if (Math.abs(t) > 0.16) return null
  return {
    before: t < 0,
    /** How much of the disc is drawn over the picture. */
    on: MathUtils.smoothstep(t, -0.13, -0.07) * (1 - MathUtils.smoothstep(t, 0.05, 0.1)),
    dark: MathUtils.smoothstep(t, -0.115, -0.02) * (1 - MathUtils.smoothstep(t, 0.012, 0.1)),
    /** 1 when the disc is in the middle of the picture, as large as it gets. */
    middle: t < 0 ? MathUtils.smootherstep(t, -0.1, -0.008) : 1 - MathUtils.smootherstep(t, 0.004, 0.055),
  }
}
/** How high the water stands in the picture, from 0 to 1, on the way to the guitar. */
export function waterAt(u: number) {
  return MathUtils.smoothstep(u, 5.85, 5.965) * (1 - MathUtils.smoothstep(u, 6.03, 6.15))
}
/** The darkness inside the guitar. */
export function darkAt(u: number) {
  return MathUtils.smoothstep(u, 6.945, 6.99) * (1 - MathUtils.smoothstep(u, 7.03, 7.13))
}

/** How far a chapter's text has come in and how much of it is left, from 0 to 1. */
export function copyParts(chapter: number, u: number): [number, number] {
  const t = u - chapter
  const [in0, in1, out0, out1] =
    chapter === INTRO ? [-2, -1, 0.02, 0.1] : chapter === VOICES ? [0.06, 0.16, 0.76, 0.86] : chapter === CLIENTS ? [-0.16, 0.1, 0.8, 1.1] : chapter === SHOP ? [0.24, 0.36, 0.56, 0.68] : chapter === SPE ? [0.12, 0.24, 0.6, 0.72] : chapter === CHAT ? [0.12, 0.24, 0.58, 0.72] : [0.12, 0.24, 0.77, 0.86]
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

/** Reduced motion: one calm view per chapter instead of a ride. */
export function restAt(u: number) {
  const chapter = pageAt(u + 0.001)
  return chapter + CHAPTERS[chapter].rest
}

/** Scroll position shared between the page and the 3D scene. */
export const scroll = {
  u: 0,
  /** Which quote is chosen, from 0. */
  quote: 0,
  /** How agitated the quotes are, from 0 to 1. The line and the dots around them follow. */
  energy: 0,
  /** New rings for the dots around the quotes: a spot on screen from -1 to 1, and a strength. */
  waves: [] as { x: number; y: number; power: number }[],
}
