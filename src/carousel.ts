// What the carousel of the hero shares between the page and the 3D scene.
// The scene spins it. The page shows the name of the project in front, and the arrows.

export type Item = {
  project: string
  name: string
  client: string
  /** One wide screen, or two phones: the one in front first. */
  pictures: string[]
  /** Width divided by height. */
  shape: number
}

export const ITEMS: Item[] = [
  { project: 'pge', name: 'PGE mobile app', client: 'Portland General Electric', pictures: ['hero-home', 'hero-energy'], shape: 440 / 956 },
  { project: 'shop-map', name: 'Live shop map', client: 'Norfolk Southern', pictures: ['shop-main'], shape: 2048 / 1152 },
  { project: 'spe', name: 'Locomotive app', client: 'Norfolk Southern', pictures: ['spe-verify'], shape: 2048 / 1130 },
  { project: 'chat', name: 'AI booking assistant', client: 'HCLTech, proof of concept', pictures: ['chat-start'], shape: 1600 / 890 },
  { project: 'apollo', name: 'Music store app', client: 'Apollo Music Store', pictures: ['apollo-guitar', 'apollo-list'], shape: 720 / 1560 },
]

export const carousel = {
  /** How far the cosmos has been turned, in radians: the disk, the stars and the projects together. */
  spin: 0,
  /** How far it is tipped by hand. */
  tip: 0,
  /** A finger or the mouse is on it, and it isn't clear yet if it wants to spin or to scroll. */
  undecided: false,
  /** It is being spun by hand. */
  held: false,
  /** The last press was meant for the carousel, so nothing else should react to its click. */
  used: false,
  /** Someone has spun it at least once. */
  touched: false,
  onFront: (_index: number) => {},
  /** Brings the next project (1) to the front, or the one before (-1). */
  step: (_by: number) => {},
  /** A push from the side, as on a trackpad. */
  push: (_by: number) => {},
}

/** How the disk, the galaxy and the orbit of the projects lie: tipped towards the visitor, and leaning. */
export const TILT = { x: 0.25, z: -0.2 }

export const frontOf = (at: number) => ((Math.round(at) % ITEMS.length) + ITEMS.length) % ITEMS.length
