// What the working phones of the PGE chapter share between the page and the 3D scene.
// The scene decides where each phone is. The page draws what is on its screen.

export const PHONES = [
  { id: 'energy', name: 'Energy use' },
  { id: 'outage', name: 'Outages' },
  { id: 'plan', name: 'Payment plan' },
] as const

/** The size of a screen in the design, in pixels. */
export const SCREEN = { width: 440, height: 956 }

export const phones = {
  /** The phone in the visitor's hand, or -1. */
  held: -1,
  /** The elements that the scene lays over the 3D phones. */
  slots: [] as (HTMLElement | null)[],
  /** From light mode (0) to dark mode (1) as the ride goes on. */
  night: [0, 0, 0],
  /** What the visitor chose instead: 0, 1, or null for no choice. */
  chosen: null as number | null,
  /** Whether the phones are on screen at all. */
  awake: false,
  onAwake: (_awake: boolean) => {},
  /** Puts the phone down. */
  drop: () => {},
}
