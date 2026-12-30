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
  /** Dark mode (1) or light mode (0). It starts dark, and turns light as the ride goes on. */
  night: [1, 1, 1],
  /** What the visitor chose instead: 0, 1, or null for no choice. */
  chosen: null as number | null,
  /** Whether the phones are on screen at all. */
  awake: false,
  onAwake: (_awake: boolean) => {},
  /** The page on the phone in the hand, which can be scrolled. */
  page: () => {
    const slot = phones.held < 0 ? null : phones.slots[phones.held]
    return slot?.querySelector<HTMLElement>('.ph-screen:not([inert]) .ph-scroll') ?? null
  },
  /** Whether that page can still move down (or up). */
  room: (page: HTMLElement, by: number) => (by > 0 ? page.scrollTop < page.scrollHeight - page.clientHeight - 2 : page.scrollTop > 2),
  /** Puts the phone down. */
  drop: () => {},
}
