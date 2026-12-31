import { Vector2, Vector3 } from 'three'

// What the 3D scene shares between its parts each frame.
export const ride = {
  /** The eased scroll position, in chapters. */
  u: 0,
  /** The spot on screen the camera is flying to, from -1 to 1. */
  heading: new Vector2(),
  /** How fast the camera is travelling. */
  speed: 0,
  /** Coming from the Classic version: the hero skips its slow entrance. */
  hurry: false,
  /** Goes up by one when the logo at the top is clicked: everything starts again, without a ride back. */
  again: 0,
  /** True on upright screens such as phones. */
  narrow: false,
  /** How far along the line its bright end is, in world units. */
  drawn: 0,
  /** Where the bright end of the line is. */
  tip: new Vector3(),
  /** What the camera looks at, and so what is in focus. */
  look: new Vector3(),
  /** What is sharpest: the screens, when there are any. */
  focus: new Vector3(),
  /** 1 while there are designs on screen, so the air in front of them stays clear. */
  calm: 0,
  /** Where the headlight of the locomotive is. */
  headlight: new Vector3(26, -24, -360),
  /** The chosen quote, eased, so the camera glides from person to person. */
  quote: 0,
  /** How strongly the line vibrates while it is a guitar string. */
  pluck: 0,
  /** What happens to the letters of a quote: a gust and a hold from 0 to 1, how many letters rise under the mouse, bursts and new quotes so far. */
  letters: { gust: 0, hold: 0, lens: 0, bursts: 0, power: 0, changes: 0 },
  /** The clients' sculpture: how much the mouse pushes its beads aside, and how often it has started to change. */
  beads: { pushed: 0, changes: 0 },
}
